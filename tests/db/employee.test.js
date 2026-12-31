// Tests for what employees can do (db/04-employee.sql). Run from this folder with:  npm test
const { makeDatabase, runAs, test, runTests } = require("./helpers.js");
const assert = require("node:assert");

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const LOGIN = { boss: id(1), amy: id(2), ben: id(3), gone: id(4) };
const STAFF = { boss: id(11), amy: id(12), ben: id(13), gone: id(14) };

// Dates are counted from today at the cafe, so the tests work on any day:
//   published: today-7 to today+6.  draft: today+7 to today+20, with availability due today (on time).
async function makeCafe() {
  const db = await makeDatabase();
  const today = "private.cafe_today()";
  await db.exec(`
    set session_replication_role = replica;
    insert into auth.users (id, email) values ${Object.entries(LOGIN).map(([who, login]) => `('${login}', '${who}@example.com')`).join(", ")};
    set session_replication_role = origin;
    insert into employees (id, name, roles, status, is_manager) values
      ('${STAFF.boss}', 'Olive', '{}', 'active', true), ('${STAFF.amy}', 'Amy', '{kitchen}', 'active', false),
      ('${STAFF.ben}', 'Ben', '{kitchen,cashier}', 'active', false), ('${STAFF.gone}', 'Gus', '{}', 'inactive', false);
    insert into employee_accounts (employee_id, email, user_id) values
      ${Object.keys(LOGIN).map((who) => `('${STAFF[who]}', '${who}@example.com', '${LOGIN[who]}')`).join(", ")};
    insert into periods (start_date, days, status, published_on) values
      (${today} - 7, 14, 'published', ${today} - 12), (${today} + 7, 14, 'draft', null);
    insert into templates (weekdays, start_time, end_time, role, usual_people)
      values ('{1}', '10:30', '15:30', 'kitchen', array['${STAFF.amy}']::uuid[]);
    insert into shifts (id, date, start_time, end_time, role, assigned_to, status) values
      (1, ${today} + 1, '10:30', '15:30', 'kitchen', '${STAFF.amy}', 'scheduled'),
      (2, ${today} + 2, '10:30', '15:30', 'kitchen', null, 'open'),
      (3, ${today} + 2, '10:30', '15:30', 'cashier', null, 'open'),
      (4, ${today} - 1, '10:30', '15:30', 'kitchen', '${STAFF.amy}', 'scheduled'),
      (5, ${today} + 8, '10:30', '15:30', 'kitchen', '${STAFF.amy}', 'scheduled'),
      (6, ${today} + 3, '10:30', '15:30', 'kitchen', '${STAFF.ben}', 'scheduled');
  `);
  const call = async (who, name, args = "") =>
    (await runAs(db, LOGIN[who] || null, `select public.${name}(${args}) as result`))[0].result;
  const one = async (sql) => (await db.query(sql)).rows[0];
  const day = async (n) => (await one(`select (${today} + ${n})::text as d`)).d;
  const shift = (n) => one(`select assigned_to, status, claimed_by from shifts where id = ${n}`);
  // Saves availability from lists of entries, filling in whatever is left out.
  const entry = (date, changes) => ({ date, start_time: null, end_time: null, late: false, repeat_until: null, note: "", skip_dates: [], ...changes });
  const save = (who, off, preferred, version) =>
    call(who, "save_my_availability", `'${JSON.stringify(off)}', '${JSON.stringify(preferred)}', ${version}`);
  const saved = async (who) => (await db.query(`select kind, date::text, start_time::text, end_time::text, late, note
    from availability where employee_id = '${STAFF[who]}' order by date, start_time`)).rows;
  return { db, call, one, day, shift, entry, save, saved };
}

// ===== load_app =====

test("load_app gives an employee only what they may see", async () => {
  const cafe = await makeCafe();
  await cafe.call("amy", "drop_shift", "1, 'Flu', true");
  await cafe.save("amy", [cafe.entry(await cafe.day(9), { note: "Dentist" })], [], 1);
  const data = await cafe.call("ben", "load_app");
  assert.deepStrictEqual(data.me, { id: STAFF.ben, name: "Ben", is_manager: false });
  assert.deepStrictEqual(data.shifts.map((s) => s.id).sort(), [1, 2, 3, 4, 6]); // 5 is in the draft
  assert.strictEqual(data.shifts.find((s) => s.id === 1).drop, null);
  assert.deepStrictEqual(data.employees.filter((e) => e.email).map((e) => e.name), ["Ben"]);
  assert.deepStrictEqual([data.availability, data.templates], [[], []]);
  assert.ok(!JSON.stringify(data).includes("Flu") && !JSON.stringify(data).includes("Dentist"));
});

test("load_app gives the person who dropped a shift their own details", async () => {
  const cafe = await makeCafe();
  await cafe.call("amy", "drop_shift", "1, 'Flu', true");
  const { shifts } = await cafe.call("amy", "load_app");
  assert.deepStrictEqual(shifts.find((s) => s.id === 1).drop, { dropped_by: STAFF.amy, reason: "Flu", was_emergency: true });
});

test("load_app gives the manager everything", async () => {
  const cafe = await makeCafe();
  await cafe.call("amy", "drop_shift", "1, 'Flu', true");
  await cafe.save("amy", [cafe.entry(await cafe.day(9), { note: "Dentist" })], [], 1);
  const data = await cafe.call("boss", "load_app");
  assert.strictEqual(data.shifts.length, 6);
  assert.strictEqual(data.shifts.find((s) => s.id === 1).drop.reason, "Flu");
  assert.strictEqual(data.availability[0].note, "Dentist");
  assert.strictEqual(data.employees.filter((e) => e.email).length, 4);
  assert.strictEqual(data.templates.length, 1);
  assert.strictEqual(data.settings.period_days, 14);
});

test("employees get a draft's dates, and the same dates whether or not it's been started", async () => {
  const cafe = await makeCafe();
  const drafts = async () => (await cafe.call("ben", "load_app")).periods.filter((p) => p.status === "draft");
  const started = await drafts();
  assert.deepStrictEqual(Object.keys(started[0]).sort(), ["days", "start_date", "status"]);
  assert.strictEqual(started[0].start_date, await cafe.day(7));
  await cafe.db.exec("delete from periods where status = 'draft'");
  assert.deepStrictEqual(await drafts(), started);
});

test("load_app works in a brand-new cafe", async () => {
  const cafe = await makeCafe();
  await cafe.db.exec("delete from shifts; delete from periods; delete from templates");
  for (const who of ["boss", "ben"]) {
    const data = await cafe.call(who, "load_app");
    assert.deepStrictEqual([data.shifts, data.periods, data.templates], [[], [], []]);
  }
});

test("load_app leaves out shifts from over a year ago, but keeps the last period", async () => {
  const cafe = await makeCafe();
  await cafe.db.exec(`insert into shifts (id, date, start_time, end_time, role, status)
    values (90, private.cafe_today() - 400, '10:00', '12:00', 'kitchen', 'open')`);
  assert.ok(!(await cafe.call("boss", "load_app")).shifts.some((s) => s.id === 90));
  await cafe.db.exec(`delete from periods;
    insert into periods (start_date, days, status, published_on) values (private.cafe_today() - 405, 14, 'published', '2020-01-01')`);
  const data = await cafe.call("boss", "load_app");
  assert.strictEqual(data.periods.length, 1);
  assert.ok(data.shifts.some((s) => s.id === 90));
});

test("someone deactivated or signed out can't load or do anything", async () => {
  const cafe = await makeCafe();
  const calls = [["load_app", ""], ["drop_shift", "1, 'x', false"], ["cancel_drop", "1"], ["claim_shift", "2"],
    ["save_my_availability", "'[]', '[]', 1"], ["confirm_availability", "current_date"]];
  for (const [name, args] of calls) {
    await assert.rejects(cafe.call("gone", name, args), /account isn't active/, name);
    await assert.rejects(cafe.call(null, name, args), /permission denied/, name);
  }
});

// ===== Dropping =====

test("a normal drop keeps the person on the shift", async () => {
  const cafe = await makeCafe();
  await cafe.call("amy", "drop_shift", "1, ' Family event ', false");
  assert.deepStrictEqual(await cafe.shift(1), { assigned_to: STAFF.amy, status: "offered", claimed_by: null });
  assert.strictEqual((await cafe.one("select reason from shift_drops")).reason, "Family event");
});

test("an emergency drop opens the shift", async () => {
  const cafe = await makeCafe();
  await cafe.call("amy", "drop_shift", "1, 'Sick', true");
  assert.deepStrictEqual(await cafe.shift(1), { assigned_to: null, status: "open", claimed_by: null });
});

test("a drop is refused without a reason, for someone else's shift, twice, or once it's started", async () => {
  const cafe = await makeCafe();
  await assert.rejects(cafe.call("amy", "drop_shift", "1, '  ', false"), /A reason is required/);
  await assert.rejects(cafe.call("ben", "drop_shift", "1, 'x', false"), /isn't your shift/);
  await assert.rejects(cafe.call("amy", "drop_shift", "4, 'x', false"), /already started/);
  await assert.rejects(cafe.call("amy", "drop_shift", "5, 'x', false"), /Shift not found/); // a draft: she can't know
  await assert.rejects(cafe.call("amy", "drop_shift", "999, 'x', false"), /Shift not found/);
  await cafe.call("amy", "drop_shift", "1, 'x', false");
  await assert.rejects(cafe.call("amy", "drop_shift", "1, 'x', false"), /already dropped/);
});

test("cancelling a drop gives the shift back, until someone claims it", async () => {
  const cafe = await makeCafe();
  await cafe.call("amy", "drop_shift", "1, 'Sick', true");
  await assert.rejects(cafe.call("ben", "cancel_drop", "1"), /can't be cancelled/);
  await cafe.call("amy", "cancel_drop", "1");
  assert.deepStrictEqual(await cafe.shift(1), { assigned_to: STAFF.amy, status: "scheduled", claimed_by: null });
  assert.strictEqual(await cafe.one("select 1 from shift_drops"), undefined);

  await cafe.call("amy", "drop_shift", "1, 'Sick', true");
  await cafe.call("ben", "claim_shift", "1");
  await assert.rejects(cafe.call("amy", "cancel_drop", "1"), /can't be cancelled/);
});

// ===== Claiming =====

test("a claim waits for approval, and only the first one counts", async () => {
  const cafe = await makeCafe();
  await cafe.call("ben", "claim_shift", "2");
  assert.deepStrictEqual(await cafe.shift(2), { assigned_to: null, status: "pending", claimed_by: STAFF.ben });
  await assert.rejects(cafe.call("amy", "claim_shift", "2"), /This shift isn't available/);
});

test("with approval off, a claim is confirmed at once", async () => {
  const cafe = await makeCafe();
  await cafe.db.exec("update settings set claims_need_approval = false");
  await cafe.call("amy", "drop_shift", "1, 'Travel', false");
  await cafe.call("ben", "claim_shift", "1");
  assert.deepStrictEqual(await cafe.shift(1), { assigned_to: STAFF.ben, status: "scheduled", claimed_by: null });
  assert.strictEqual(await cafe.one("select 1 from shift_drops"), undefined);
});

test("a claim is refused for the wrong role, your own shift, or one that's taken, started or a draft", async () => {
  const cafe = await makeCafe();
  await assert.rejects(cafe.call("amy", "claim_shift", "3"), /Amy doesn't work cashier/);
  await assert.rejects(cafe.call("ben", "claim_shift", "1"), /This shift isn't available/);
  await cafe.call("amy", "drop_shift", "1, 'Travel', false");
  await assert.rejects(cafe.call("amy", "claim_shift", "1"), /You already have this shift/);
  await cafe.db.exec("update shifts set status = 'open', assigned_to = null where id in (4, 5)");
  await assert.rejects(cafe.call("ben", "claim_shift", "4"), /already started/);
  await assert.rejects(cafe.call("ben", "claim_shift", "5"), /Shift not found/);
});

test("a claim is refused when you marked the time Can't work", async () => {
  const cafe = await makeCafe();
  const day = await cafe.day(2);
  const mark = (changes, kind = "unavailable") => cafe.db.query(`delete from availability`).then(() =>
    cafe.db.query(`insert into availability (employee_id, kind, date, start_time, end_time, repeat_until, skip_dates)
      values ($1, $2, $3, $4, $5, $6, $7)`, [STAFF.ben, kind, changes.date || day, changes.start || null, changes.end || null,
      changes.until || null, changes.skip || []]));
  const refused = () => assert.rejects(cafe.call("ben", "claim_shift", "2"), /You marked this time unavailable/);
  await mark({});                                                             // all day
  await refused();
  await mark({ start: "15:00", end: "18:00" });                               // overlaps the end
  await refused();
  await mark({ date: await cafe.day(-5), until: await cafe.day(30) });        // a weekly repeat
  await refused();
  await mark({ date: await cafe.day(-5), until: await cafe.day(30), skip: [day] }); // that week is skipped
  await cafe.call("ben", "claim_shift", "2");
  await cafe.db.exec("update shifts set status = 'open', claimed_by = null where id = 2");
  await mark({ start: "15:30", end: "18:00" });                               // only touches
  await cafe.call("ben", "claim_shift", "2");
  await cafe.db.exec("update shifts set status = 'open', claimed_by = null where id = 2");
  await mark({}, "preferred");
  await cafe.call("ben", "claim_shift", "2");
});

test("a claim is refused when you already work then, but not if the times only touch", async () => {
  const cafe = await makeCafe();
  const other = (start, end) => cafe.db.exec(`delete from shifts where id = 50;
    insert into shifts (id, date, start_time, end_time, role, assigned_to, status)
    values (50, private.cafe_today() + 2, '${start}', '${end}', 'kitchen', '${STAFF.ben}', 'scheduled')`);
  await other("15:00", "18:00");
  await assert.rejects(cafe.call("ben", "claim_shift", "2"), /You already work at that time/);
  await other("15:30", "18:00");
  await cafe.call("ben", "claim_shift", "2");
});

// ===== Availability =====

test("saving availability replaces your lists and returns the next version", async () => {
  const cafe = await makeCafe();
  const day = await cafe.day(9);
  assert.strictEqual(await cafe.save("ben", [cafe.entry(day, { start_time: "09:00", end_time: "12:00", note: "Class" })], [], 1), 2);
  assert.strictEqual(await cafe.save("ben", [], [cafe.entry(day)], 2), 3);
  assert.deepStrictEqual(await cafe.saved("ben"), [{ kind: "preferred", date: day, start_time: null, end_time: null, late: false, note: "" }]);
  assert.deepStrictEqual(await cafe.saved("amy"), []);
});

test("an old version is refused, so another phone's change isn't lost", async () => {
  const cafe = await makeCafe();
  await cafe.save("ben", [cafe.entry(await cafe.day(9))], [], 1);
  await assert.rejects(cafe.save("ben", [], [], 1), /changed on another device/);
  assert.strictEqual((await cafe.saved("ben")).length, 1);
});

test("past dates can't be added, changed or removed", async () => {
  const cafe = await makeCafe();
  const past = cafe.entry(await cafe.day(-3), { note: "Old" });
  await assert.rejects(cafe.save("ben", [past], [], 1), /You can't change a past date/);
  await cafe.db.query("insert into availability (employee_id, kind, date, note) values ($1, 'unavailable', $2, 'Old')", [STAFF.ben, past.date]);
  await assert.rejects(cafe.save("ben", [], [], 1), /You can't change a past date/);
  await assert.rejects(cafe.save("ben", [{ ...past, note: "New" }], [], 1), /You can't change a past date/);
  await cafe.save("ben", [past, cafe.entry(await cafe.day(9))], [], 1); // left alone, it's fine
});

test("a repeat that started in the past can be cut short", async () => {
  const cafe = await makeCafe();
  await cafe.db.query("insert into availability (employee_id, kind, date, repeat_until) values ($1, 'unavailable', $2, $3)",
    [STAFF.ben, await cafe.day(-10), await cafe.day(60)]);
  await cafe.save("ben", [cafe.entry(await cafe.day(-10), { repeat_until: await cafe.day(-3) })], [], 1);
});

test("closed dates are refused once late changes are off, but the due date itself is on time", async () => {
  const cafe = await makeCafe();
  await cafe.db.exec("update settings set allow_late_changes = false");
  await cafe.save("ben", [cafe.entry(await cafe.day(9))], [], 1);  // due today
  await cafe.db.exec("update settings set due_days_before = 8");   // due yesterday
  await assert.rejects(cafe.save("ben", [], [], 2), /Availability for this period is closed/);
  await assert.rejects(cafe.save("ben", [cafe.entry(await cafe.day(9)), cafe.entry(await cafe.day(10))], [], 2), /closed/);
  await cafe.save("ben", [cafe.entry(await cafe.day(9)), cafe.entry(await cafe.day(40))], [], 2); // in no period
});

test("the database marks late changes itself", async () => {
  const cafe = await makeCafe();
  const day = await cafe.day(9);
  await cafe.save("ben", [cafe.entry(day, { start_time: "10:00", end_time: "16:00" })], [], 1);
  await cafe.db.exec("update settings set due_days_before = 8");
  const lateAfter = async (off, preferred, version) => {
    await cafe.save("ben", off, preferred, version);
    return (await cafe.saved("ben")).map((e) => e.late);
  };
  // Trimming what was already there isn't late. The browser never says "late" here.
  assert.deepStrictEqual(await lateAfter([cafe.entry(day, { start_time: "12:00", end_time: "16:00" })], [], 2), [false]);
  // Making it longer is, and so is another kind.
  assert.deepStrictEqual(await lateAfter([cafe.entry(day, { start_time: "12:00", end_time: "18:00" })], [], 3), [true]);
  assert.deepStrictEqual(await lateAfter([], [cafe.entry(day, { start_time: "12:00", end_time: "13:00" })], 4), [true]);
  // And a late one can't be made to look on time.
  assert.deepStrictEqual(await lateAfter([], [cafe.entry(day, { start_time: "12:00", end_time: "13:00" })], 5), [true]);
});

test("a period that hasn't been started yet counts for late and closed too", async () => {
  const cafe = await makeCafe();
  await cafe.db.exec("delete from periods where status = 'draft'; update settings set due_days_before = 8");
  await cafe.save("ben", [cafe.entry(await cafe.day(9))], [], 1);
  assert.strictEqual((await cafe.saved("ben"))[0].late, true);
});

test("nothing more than a year ahead", async () => {
  const cafe = await makeCafe();
  await assert.rejects(cafe.save("ben", [cafe.entry(await cafe.day(400))], [], 1), /only mark up to a year ahead/);
  await assert.rejects(cafe.save("ben", [cafe.entry(await cafe.day(9), { repeat_until: await cafe.day(400) })], [], 1), /a year ahead/);
});

test("confirming is recorded once, and marked late after the due date", async () => {
  const cafe = await makeCafe();
  const start = await cafe.day(7);
  await cafe.call("ben", "confirm_availability", `'${start}'`);
  await cafe.db.exec("update settings set due_days_before = 8");
  await cafe.call("ben", "confirm_availability", `'${start}'`); // pressing twice keeps the first
  await cafe.call("amy", "confirm_availability", `'${start}'`);
  const { rows } = await cafe.db.query("select e.name, c.late from confirmations c join employees e on e.id = c.employee_id order by e.name");
  assert.deepStrictEqual(rows, [{ name: "Amy", late: true }, { name: "Ben", late: false }]);
  await assert.rejects(cafe.call("ben", "confirm_availability", "'2020-01-01'"), /can't be confirmed/);
});

runTests();
