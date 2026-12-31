// Tests for invites, accounts and deactivating people (db/03-accounts.sql). Run from this folder with:  npm test
const { makeDatabase, runAs, signUp, test, runTests } = require("./helpers.js");
const assert = require("node:assert");

// A cafe with a signed-in owner. Each test gets its own, so they can't affect each other.
async function makeCafe() {
  const db = await makeDatabase();
  const { rows } = await db.query("select private.create_owner('Olive', 'olive@example.com') as token");
  const owner = await signUp(db, "olive@example.com", rows[0].token);
  // Calls a function as someone. args is SQL, like "'Amy', 'amy@example.com', '{kitchen}'".
  const call = async (who, name, args = "") => (await runAs(db, who, `select public.${name}(${args}) as result`))[0].result;
  const invite = (name, roles = "{kitchen}") => call(owner, "create_invite", `'${name}', '${name.toLowerCase()}@example.com', '${roles}'`);
  const join = async (name, roles) => {
    const { employee_id, token } = await invite(name, roles);
    return { employeeId: employee_id, login: await signUp(db, `${name.toLowerCase()}@example.com`, token) };
  };
  const one = async (sql) => (await db.query(sql)).rows[0];
  return { db, owner, call, invite, join, one };
}

const loginCount = async (cafe) => Number((await cafe.one("select count(*) as n from auth.users")).n);

// ===== The owner =====

test("the owner's link makes them the active manager", async () => {
  const cafe = await makeCafe();
  const person = await cafe.one("select status, is_manager from employees where name = 'Olive'");
  assert.deepStrictEqual(person, { status: "active", is_manager: true });
});

test("there can't be a second owner", async () => {
  const cafe = await makeCafe();
  await assert.rejects(cafe.db.query("select private.create_owner('Max', 'max@example.com')"), /already has an owner/);
});

test("an owner who hasn't joined yet can get a new link, and the old one stops working", async () => {
  const db = await makeDatabase();
  const make = async () => (await db.query("select private.create_owner('Olive', 'olive@example.com') as token")).rows[0].token;
  const first = await make();
  const second = await make();
  await assert.rejects(signUp(db, "olive@example.com", first), /invite/);
  await signUp(db, "olive@example.com", second);
});

test("nobody can make themselves the owner through the website", async () => {
  const cafe = await makeCafe();
  const { login } = await cafe.join("Amy");
  for (const who of [cafe.owner, login, null]) {
    await assert.rejects(runAs(cafe.db, who, "select private.create_owner('Eve', 'eve@example.com')"), /permission denied/);
  }
});

// ===== Signing up =====

test("a good link makes the account, links it and is used up", async () => {
  const cafe = await makeCafe();
  const { token } = await cafe.invite("Amy");
  assert.deepStrictEqual(await cafe.call(null, "check_invite", `'${token}'`), { status: "valid", name: "Amy", email: "amy@example.com" });
  const login = await signUp(cafe.db, "AMY@example.com", token); // capitals don't matter
  assert.strictEqual((await cafe.one("select status from employees where name = 'Amy'")).status, "active");
  assert.strictEqual((await cafe.one("select user_id from employee_accounts where email = 'amy@example.com'")).user_id, login);
  assert.strictEqual((await runAs(cafe.db, login, "select * from employees")).length, 2); // Amy can now see the team
  assert.deepStrictEqual(await cafe.call(null, "check_invite", `'${token}'`), { status: "used" });
});

test("no sign-up without a link, or with a made-up one, and no login is left behind", async () => {
  const cafe = await makeCafe();
  await cafe.invite("Amy");
  const before = await loginCount(cafe);
  await assert.rejects(signUp(cafe.db, "amy@example.com"), /invite/);
  await assert.rejects(signUp(cafe.db, "amy@example.com", ""), /invite/);
  await assert.rejects(signUp(cafe.db, "amy@example.com", "made-up"), /invite/);
  assert.strictEqual(await loginCount(cafe), before);
  assert.deepStrictEqual(await cafe.call(null, "check_invite", "'made-up'"), { status: "unknown" });
});

test("a link works once", async () => {
  const cafe = await makeCafe();
  const { token } = await cafe.invite("Amy");
  await signUp(cafe.db, "amy@example.com", token);
  await assert.rejects(signUp(cafe.db, "second@example.com", token), /invite/);
});

test("a link stops working after 7 days", async () => {
  const cafe = await makeCafe();
  const { token } = await cafe.invite("Amy");
  const { days } = await cafe.one(`select extract(epoch from i.expires_at - now()) / 86400 as days
    from invites i join employees e on e.id = i.employee_id where e.name = 'Amy'`);
  assert.ok(Math.abs(Number(days) - 7) < 0.01);
  await cafe.db.exec("update invites set expires_at = now() where used_at is null"); // 7 days later
  await assert.rejects(signUp(cafe.db, "amy@example.com", token), /invite/);
  assert.deepStrictEqual(await cafe.call(null, "check_invite", `'${token}'`), { status: "expired" });
});

test("a link only works for the email it was made for", async () => {
  const cafe = await makeCafe();
  const { token } = await cafe.invite("Amy");
  await assert.rejects(signUp(cafe.db, "eve@example.com", token), /invite/);
  await signUp(cafe.db, "amy@example.com", token); // the failed try didn't use it up
});

test("the link's code isn't stored", async () => {
  const cafe = await makeCafe();
  const { token } = await cafe.invite("Amy");
  assert.ok(token.length >= 32);
  const { all } = await cafe.one("select string_agg(i::text, ' ') as all from invites i");
  assert.ok(!all.includes(token));
});

// ===== Adding people =====

test("adding someone refuses bad details, in the app's words", async () => {
  const cafe = await makeCafe();
  await cafe.invite("Amy");
  const add = (args) => cafe.call(cafe.owner, "create_invite", args);
  await assert.rejects(add("' ', 'x@example.com', '{kitchen}'"), /Enter a name/);
  await assert.rejects(add("'manager', 'x@example.com', '{kitchen}'"), /can't use the name Manager/);
  await assert.rejects(add("'Bo', 'nope', '{kitchen}'"), /Enter a valid email address/);
  await assert.rejects(add("'Bo', 'bo@example.com', '{}'"), /Pick at least one role/);
  await assert.rejects(add("'Bo', 'bo@example.com', '{pilot}'"), /Pick roles from the list/);
  await assert.rejects(add("'AMY', 'bo@example.com', '{kitchen}'"), /That name is already used/);
  await assert.rejects(add("'Bo', 'Amy@example.com', '{kitchen}'"), /That email is already used/);
});

test("a new link replaces the old one and can fix the email", async () => {
  const cafe = await makeCafe();
  const first = await cafe.invite("Amy");
  const second = await cafe.call(cafe.owner, "new_invite", `'${first.employee_id}', 'amy.real@example.com'`);
  assert.deepStrictEqual(await cafe.call(null, "check_invite", `'${first.token}'`), { status: "unknown" });
  await signUp(cafe.db, "amy.real@example.com", second.token);
  await assert.rejects(cafe.call(cafe.owner, "new_invite", `'${first.employee_id}', 'amy.real@example.com'`), /already has an account/);
});

test("only the manager can add, invite, deactivate or reactivate", async () => {
  const cafe = await makeCafe();
  const { login, employeeId } = await cafe.join("Amy");
  const calls = [["create_invite", "'Eve', 'eve@example.com', '{kitchen}'"], ["new_invite", `'${employeeId}', 'a@example.com'`],
    ["deactivate_employee", `'${employeeId}'`], ["reactivate_employee", `'${employeeId}', '{kitchen}'`]];
  for (const [name, args] of calls) {
    await assert.rejects(cafe.call(login, name, args), /Only the manager can do this/, name);
    await assert.rejects(cafe.call(null, name, args), /permission denied/, name);
  }
});

// ===== Deactivating =====

test("deactivating frees their upcoming shifts, claims and template spots, and keeps the past", async () => {
  const cafe = await makeCafe();
  const amy = await cafe.join("Amy");
  const ben = await cafe.join("Ben");
  const [A, B] = [`'${amy.employeeId}'`, `'${ben.employeeId}'`];
  await cafe.db.exec(`
    insert into shifts (id, date, start_time, end_time, role, assigned_to, status, claimed_by) values
      (1, current_date - 5, '10:00', '15:00', 'kitchen', ${A}, 'scheduled', null),
      (2, current_date + 5, '10:00', '15:00', 'kitchen', ${A}, 'scheduled', null),
      (3, current_date + 6, '10:00', '15:00', 'kitchen', ${A}, 'offered', null),
      (4, current_date + 7, '10:00', '15:00', 'kitchen', ${A}, 'pending', ${B}),
      (5, current_date + 8, '10:00', '15:00', 'kitchen', ${B}, 'pending', ${A}),
      (6, current_date + 9, '10:00', '15:00', 'kitchen', null, 'pending', ${A}),
      (7, current_date + 9, '10:00', '15:00', 'kitchen', ${B}, 'scheduled', null);
    insert into shift_drops (shift_id, dropped_by, reason) values (3, ${A}, 'Moving'), (5, ${B}, 'Travel');
    insert into templates (weekdays, start_time, end_time, role, usual_people)
      values ('{1}', '10:00', '15:00', 'kitchen', array[${A}, ${B}]::uuid[]);
  `);
  await cafe.call(cafe.owner, "deactivate_employee", A);

  const { rows } = await cafe.db.query("select id, assigned_to, status, claimed_by from shifts order by id");
  const id = (text) => text.replaceAll("'", "");
  assert.deepStrictEqual(rows.map((r) => [Number(r.id), r.assigned_to, r.status, r.claimed_by]), [
    [1, id(A), "scheduled", null],
    [2, null, "open", null],
    [3, null, "open", null],
    [4, null, "pending", id(B)], // Ben's claim still stands
    [5, id(B), "offered", null],
    [6, null, "open", null],
    [7, id(B), "scheduled", null],
  ]);
  assert.deepStrictEqual((await cafe.db.query("select shift_id from shift_drops")).rows.map((r) => Number(r.shift_id)), [5]);
  assert.deepStrictEqual((await cafe.one("select usual_people from templates")).usual_people, [null, id(B)]);
  assert.deepStrictEqual(await cafe.one(`select status, roles from employees where id = ${A}`), { status: "inactive", roles: [] });
  assert.deepStrictEqual(await runAs(cafe.db, amy.login, "select * from employees"), []); // locked out at once
});

test("reactivating lets them back in with the roles picked", async () => {
  const cafe = await makeCafe();
  const amy = await cafe.join("Amy");
  await cafe.call(cafe.owner, "deactivate_employee", `'${amy.employeeId}'`);
  await assert.rejects(cafe.call(cafe.owner, "reactivate_employee", `'${amy.employeeId}', '{}'`), /Pick at least one role/);
  await cafe.call(cafe.owner, "reactivate_employee", `'${amy.employeeId}', '{cashier}'`);
  assert.deepStrictEqual(await cafe.one("select status, roles from employees where name = 'Amy'"), { status: "active", roles: ["cashier"] });
  assert.strictEqual((await runAs(cafe.db, amy.login, "select * from employees")).length, 2);
});

test("deactivating someone who never joined cancels their link", async () => {
  const cafe = await makeCafe();
  const { employee_id, token } = await cafe.invite("Amy");
  await cafe.call(cafe.owner, "deactivate_employee", `'${employee_id}'`);
  await assert.rejects(signUp(cafe.db, "amy@example.com", token), /invite/);
  await cafe.call(cafe.owner, "reactivate_employee", `'${employee_id}', '{kitchen}'`);
  assert.strictEqual((await cafe.one("select status from employees where name = 'Amy'")).status, "invited");
});

test("the manager can't be deactivated", async () => {
  const cafe = await makeCafe();
  const { id } = await cafe.one("select id from employees where is_manager");
  await assert.rejects(cafe.call(cafe.owner, "deactivate_employee", `'${id}'`), /manager can't be deactivated/);
});

// ===== Keep awake =====

test("keep_alive works signed out and really changes something", async () => {
  const cafe = await makeCafe();
  await cafe.db.exec("update private.heartbeat set last_seen = '2020-01-01'");
  await cafe.call(null, "keep_alive");
  assert.ok((await cafe.one("select last_seen > now() - interval '1 minute' as fresh from private.heartbeat")).fresh);
});

runTests();
