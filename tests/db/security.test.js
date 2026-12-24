// Tests for who can read and change what (db/01-tables.sql and db/02-security.sql).
// Run from this folder with:  npm test
const { makeDatabase, runAs, test, runTests } = require("./helpers.js");
const assert = require("node:assert");

// Made-up ids that are easy to recognize. The first half of each pair is the login, the second the employee.
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const LOGIN = { boss: id(1), amy: id(2), ben: id(3), gone: id(4), stranger: id(9) };
const STAFF = { boss: id(11), amy: id(12), ben: id(13), gone: id(14) };

const TABLES = ["employees", "employee_accounts", "invites", "settings", "periods", "templates", "shifts",
  "shift_drops", "availability", "confirmations"];

async function fill(db) {
  // "replica" switches triggers off for a moment, so these logins don't need invites.
  await db.exec(`
    set session_replication_role = replica;
    insert into auth.users (id, email) values
      ('${LOGIN.boss}', 'boss@example.com'), ('${LOGIN.amy}', 'amy@example.com'),
      ('${LOGIN.ben}', 'ben@example.com'), ('${LOGIN.gone}', 'gone@example.com'), ('${LOGIN.stranger}', 'x@example.com');
    set session_replication_role = origin;
    insert into employees (id, name, roles, status, is_manager) values
      ('${STAFF.boss}', 'Olive', '{}', 'active', true),
      ('${STAFF.amy}', 'Amy', '{kitchen}', 'active', false),
      ('${STAFF.ben}', 'Ben', '{kitchen,cashier}', 'active', false),
      ('${STAFF.gone}', 'Gus', '{}', 'inactive', false);
    insert into employee_accounts (employee_id, email, user_id) values
      ('${STAFF.boss}', 'boss@example.com', '${LOGIN.boss}'), ('${STAFF.amy}', 'amy@example.com', '${LOGIN.amy}'),
      ('${STAFF.ben}', 'ben@example.com', '${LOGIN.ben}'), ('${STAFF.gone}', 'gone@example.com', '${LOGIN.gone}');
    insert into invites (employee_id, token_hash, expires_at) values ('${STAFF.amy}', 'abc', now());
    insert into periods (start_date, days, status, published_on) values
      ('2026-12-28', 14, 'published', '2026-12-20'), ('2027-01-11', 14, 'draft', null);
    insert into templates (weekdays, start_time, end_time, role, usual_people)
      values ('{1}', '10:30', '15:30', 'kitchen', array['${STAFF.amy}', null]::uuid[]);
    insert into shifts (id, date, start_time, end_time, role, assigned_to, status, removed_at) values
      (101, '2026-12-28', '10:30', '15:30', 'kitchen', '${STAFF.amy}', 'scheduled', null),
      (102, '2026-12-29', '10:30', '15:30', 'kitchen', null, 'open', null),
      (103, '2026-12-30', '10:30', '15:30', 'kitchen', '${STAFF.ben}', 'offered', null),
      (104, '2026-12-31', '10:30', '15:30', 'kitchen', '${STAFF.ben}', 'scheduled', now()),
      (105, '2027-01-12', '10:30', '15:30', 'kitchen', '${STAFF.ben}', 'scheduled', null);
    insert into shift_drops (shift_id, dropped_by, reason, was_emergency) values
      (102, '${STAFF.amy}', 'Flu', true), (103, '${STAFF.ben}', 'Travel', false);
    insert into availability (employee_id, kind, date, note) values
      ('${STAFF.amy}', 'unavailable', '2027-01-12', 'Dentist'), ('${STAFF.ben}', 'preferred', '2027-01-13', 'Free');
    insert into confirmations (employee_id, period_start, confirmed_on) values
      ('${STAFF.amy}', '2027-01-11', '2026-12-30'), ('${STAFF.ben}', '2027-01-11', '2026-12-30');
  `);
}

let db;
const as = (who, sql) => runAs(db, who && LOGIN[who], sql);
const count = async (who, table) => (await as(who, `select * from ${table}`)).length;

test("(set up the test database)", async () => {
  db = await makeDatabase();
  await fill(db);
});

test("every table has row level security on", async () => {
  const { rows } = await db.query(`select relname from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity`);
  const { rows: all } = await db.query("select tablename from pg_tables where schemaname = 'public'");
  assert.deepStrictEqual(rows.map((r) => r.relname).sort(), [...TABLES].sort());
  assert.strictEqual(all.length, TABLES.length); // a new table must be added to TABLES, and so to these tests
});

test("employees see names, roles and settings", async () => {
  assert.strictEqual(await count("ben", "employees"), 4);
  assert.strictEqual(await count("ben", "settings"), 1);
});

test("employees see only their own email", async () => {
  assert.deepStrictEqual((await as("ben", "select email from employee_accounts")).map((r) => r.email), ["ben@example.com"]);
});

test("employees see published periods, not drafts", async () => {
  assert.deepStrictEqual((await as("ben", "select status from periods")).map((r) => r.status), ["published"]);
});

test("employees see published shifts, not draft or removed ones, even their own", async () => {
  assert.deepStrictEqual((await as("ben", "select id from shifts order by id")).map((r) => Number(r.id)), [101, 102, 103]);
});

test("employees see only their own drop reasons", async () => {
  assert.deepStrictEqual((await as("ben", "select reason from shift_drops")).map((r) => r.reason), ["Travel"]);
  assert.deepStrictEqual(await as("ben", "select * from shift_drops where shift_id = 102"), []);
  assert.deepStrictEqual((await as("amy", "select reason from shift_drops")).map((r) => r.reason), ["Flu"]);
});

test("employees see only their own availability, notes and confirmations", async () => {
  assert.deepStrictEqual((await as("ben", "select note from availability")).map((r) => r.note), ["Free"]);
  assert.strictEqual(await count("ben", "confirmations"), 1);
});

test("employees see no templates", async () => {
  assert.strictEqual(await count("ben", "templates"), 0);
});

test("the manager sees everything except invites", async () => {
  const expected = { employees: 4, employee_accounts: 4, settings: 1, periods: 2, templates: 1, shifts: 5,
    shift_drops: 2, availability: 2, confirmations: 2 };
  for (const table of Object.keys(expected)) {
    assert.strictEqual(await count("boss", table), expected[table], table);
  }
});

test("nobody can read invites", async () => {
  for (const who of ["boss", "ben", null]) {
    await assert.rejects(as(who, "select * from invites"), /permission denied/);
  }
});

test("someone deactivated sees nothing, even still signed in", async () => {
  for (const table of TABLES.filter((t) => t !== "invites")) {
    assert.strictEqual(await count("gone", table), 0, table);
  }
});

test("a login with no employee sees nothing", async () => {
  for (const table of TABLES.filter((t) => t !== "invites")) {
    assert.strictEqual(await count("stranger", table), 0, table);
  }
});

test("signed out, every table is refused", async () => {
  for (const table of TABLES) {
    await assert.rejects(as(null, `select * from ${table}`), /permission denied/, table);
  }
});

test("nobody can write to a table directly", async () => {
  for (const who of ["ben", "boss", null]) {
    for (const table of TABLES) {
      await assert.rejects(as(who, `insert into ${table} default values`), /permission denied/, `insert ${table}`);
      await assert.rejects(as(who, `delete from ${table}`), /permission denied/, `delete ${table}`);
    }
    await assert.rejects(as(who, "update employees set roles = '{cashier}'"), /permission denied/);
    await assert.rejects(as(who, `update shifts set assigned_to = '${STAFF.ben}'`), /permission denied/);
    await assert.rejects(as(who, "truncate shifts cascade"), /permission denied/);
  }
});

test("the private tables are out of reach", async () => {
  for (const who of ["ben", "boss", null]) {
    await assert.rejects(as(who, "select * from private.save_requests"), /permission denied/);
    await assert.rejects(as(who, "select * from private.heartbeat"), /permission denied/);
  }
});

// ===== The tables refuse data that makes no sense =====

const refused = (sql) => assert.rejects(db.query(sql), /violates/, sql);
const newShift = (values) => `insert into shifts (date, start_time, end_time, role, assigned_to, status, claimed_by) values ${values}`;

test("shifts must make sense", async () => {
  await refused(newShift(`('2027-01-12', '15:30', '10:30', 'kitchen', null, 'open', null)`));               // ends first
  await refused(newShift(`('2027-01-12', '10:30', '15:30', 'kitchen', null, 'scheduled', null)`));          // nobody
  await refused(newShift(`('2027-01-12', '10:30', '15:30', 'kitchen', '${STAFF.amy}', 'open', null)`));     // open, with someone
  await refused(newShift(`('2027-01-12', '10:30', '15:30', 'kitchen', '${STAFF.amy}', 'pending', null)`));  // no claimer
  await refused(newShift(`('2027-01-12', '10:30', '15:30', 'kitchen', null, 'maybe', null)`));              // no such status
});

test("names and emails are unique whatever the capitals, and Manager is taken", async () => {
  await refused("insert into employees (name) values ('AMY')");
  await refused("insert into employees (name) values ('manager')");
  await refused("insert into employees (name) values ('  ')");
  await refused(`update employee_accounts set email = 'BEN@example.com' where employee_id = '${STAFF.amy}'`);
});

test("there can be only one manager and one settings row", async () => {
  await refused("insert into employees (name, is_manager) values ('Second', true)");
  await assert.rejects(db.query("insert into settings default values"), /violates/);
});

test("periods can't overlap", async () => {
  await refused("insert into periods (start_date, days) values ('2027-01-18', 14)");
});

test("a drop needs a reason", async () => {
  await refused(`insert into shift_drops (shift_id, dropped_by, reason) values (101, '${STAFF.amy}', '  ')`);
});

test("version goes up on every change", async () => {
  await db.query("update shifts set role = 'cashier' where id = 101");
  assert.strictEqual((await db.query("select version from shifts where id = 101")).rows[0].version, 2);
});

runTests({ shared: true });
