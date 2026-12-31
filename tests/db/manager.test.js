// Tests for the manager's saves (db/05-manager.sql). Run from this folder with:  npm test
// They use the page's own packChanges, so both ends of a save are tested together.
const { makeDatabase, runAs, test, runTests } = require("./helpers.js");
const { fromDatabase } = require("../../js/db.js");
const { packChanges } = require("../../js/changes.js");
const { dateAfter } = require("../../js/schedule.js");
const assert = require("node:assert");

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const LOGIN = { boss: id(1), amy: id(2), ben: id(3) };
const STAFF = { boss: id(11), amy: id(12), ben: id(13), gone: id(14) };
const STALE = /changed on another device/;

// Published today-7 to today+6, draft today+7 to today+20.
async function makeCafe() {
  const db = await makeDatabase();
  const today = "private.cafe_today()";
  await db.exec(`
    set session_replication_role = replica;
    insert into auth.users (id, email) values ('${LOGIN.boss}', 'o@x.co'), ('${LOGIN.amy}', 'a@x.co'), ('${LOGIN.ben}', 'b@x.co');
    set session_replication_role = origin;
    insert into employees (id, name, roles, status, is_manager) values
      ('${STAFF.boss}', 'Olive', '{}', 'active', true), ('${STAFF.amy}', 'Amy', '{kitchen}', 'active', false),
      ('${STAFF.ben}', 'Ben', '{kitchen,cashier}', 'active', false), ('${STAFF.gone}', 'Gus', '{}', 'inactive', false);
    insert into employee_accounts (employee_id, email, user_id) values
      ('${STAFF.boss}', 'o@x.co', '${LOGIN.boss}'), ('${STAFF.amy}', 'a@x.co', '${LOGIN.amy}'), ('${STAFF.ben}', 'b@x.co', '${LOGIN.ben}');
    insert into periods (start_date, days, status, published_on) values
      (${today} - 7, 14, 'published', ${today} - 12), (${today} + 7, 14, 'draft', null);
    insert into templates (weekdays, start_time, end_time, role, usual_people)
      values ('{1}', '10:30', '15:30', 'kitchen', array['${STAFF.amy}', null]::uuid[]);
    insert into shifts (date, start_time, end_time, role, assigned_to, status) values
      (${today} + 1, '10:30', '15:30', 'kitchen', '${STAFF.amy}', 'scheduled'),
      (${today} + 2, '10:30', '15:30', 'kitchen', null, 'open'),
      (${today} + 8, '10:30', '15:30', 'kitchen', '${STAFF.ben}', 'scheduled');
  `);
  const call = async (who, sql, params) => (await runAs(db, LOGIN[who], `select public.${sql} as result`, params))[0].result;
  const load = async () => fromDatabase(await call("boss", "load_app()"));
  // Makes a change on a copy of what was loaded and saves it, like the page does.
  let requests = 100;
  const save = async (before, change, { who = "boss", request = id(requests++) } = {}) => {
    const after = structuredClone(before);
    change(after);
    await call(who, "save_changes($1, $2)", [request, JSON.stringify(packChanges(before, after))]);
  };
  const rows = async (sql) => (await db.query(sql)).rows;
  const today_ = (await rows(`select ${today}::text as d`))[0].d;
  const newShift = (n) => ({ id: 900 + n, date: dateAfter(today_, n), start: "09:00", end: "12:00", role: "cashier", assignedTo: "Ben",
    status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null });
  return { call, load, save, rows, today: today_, newShift };
}

test("add, edit and remove shifts in one save", async () => {
  const cafe = await makeCafe();
  await cafe.save(await cafe.load(), (data) => {
    Object.assign(data.shifts[1], { assignedTo: "Ben", status: "scheduled", start: "11:00" });
    data.shifts.splice(0, 1);
    data.shifts.push(cafe.newShift(3));
  });
  const { shifts } = await cafe.load();
  assert.deepStrictEqual(shifts.map((s) => [s.date, s.start, s.assignedTo]),
    [[dateAfter(cafe.today, 2), "11:00", "Ben"], [dateAfter(cafe.today, 3), "09:00", "Ben"], [dateAfter(cafe.today, 8), "10:30", "Ben"]]);
  assert.strictEqual((await cafe.rows("select 1 from shifts where removed_at is not null")).length, 1); // marked, not deleted
});

test("one bad row saves nothing at all", async () => {
  const cafe = await makeCafe();
  const before = await cafe.load();
  await assert.rejects(cafe.save(before, (data) => {
    data.shifts[1].start = "11:00";
    data.shifts.push({ ...cafe.newShift(3), end: "08:00" }); // ends before it starts
  }));
  assert.deepStrictEqual(await cafe.load(), before);
});

test("the same request twice adds shifts once", async () => {
  const cafe = await makeCafe();
  const before = await cafe.load();
  const add = (data) => data.shifts.push(cafe.newShift(3));
  await cafe.save(before, add, { request: id(500) });
  await cafe.save(before, add, { request: id(500) });
  assert.strictEqual((await cafe.load()).shifts.length, 4);
});

test("a shift claimed in the meantime isn't overwritten", async () => {
  const cafe = await makeCafe();
  const before = await cafe.load();
  await cafe.call("ben", "claim_shift($1)", [before.shifts[1].id]);
  await assert.rejects(cafe.save(before, (data) => { data.shifts[1].start = "11:00"; }), STALE);
  await assert.rejects(cafe.save(before, (data) => { data.shifts.splice(1, 1); }), STALE);
  assert.strictEqual((await cafe.load()).shifts[1].claimedBy, "Ben");
});

test("approving a claim clears the drop, declining keeps it", async () => {
  const cafe = await makeCafe();
  const shiftId = (await cafe.load()).shifts[0].id;
  await cafe.call("amy", "drop_shift($1, 'Exam', false)", [shiftId]);
  await cafe.call("ben", "claim_shift($1)", [shiftId]);
  await cafe.save(await cafe.load(), (data) => { Object.assign(data.shifts[0], { claimedBy: null, status: "offered" }); });
  assert.strictEqual((await cafe.load()).shifts[0].dropReason, "Exam");
  await cafe.call("ben", "claim_shift($1)", [shiftId]);
  await cafe.save(await cafe.load(), (data) => {
    Object.assign(data.shifts[0], { claimedBy: null, assignedTo: "Ben", status: "scheduled", dropReason: null, droppedBy: null });
  });
  assert.strictEqual((await cafe.load()).shifts[0].assignedTo, "Ben");
  assert.deepStrictEqual(await cafe.rows("select * from shift_drops"), []);
});

test("restore_shift brings back a removed shift and its drop details", async () => {
  const cafe = await makeCafe();
  const shiftId = (await cafe.load()).shifts[0].id;
  await cafe.call("amy", "drop_shift($1, 'Flu', true)", [shiftId]);
  const before = await cafe.load();
  await cafe.save(before, (data) => { data.shifts.splice(0, 1); });
  await assert.rejects(cafe.call("amy", "restore_shift($1)", [shiftId]), /Only the manager/);
  await cafe.call("boss", "restore_shift($1)", [shiftId]);
  assert.strictEqual((await cafe.load()).shifts[0].dropReason, "Flu");
  await assert.rejects(cafe.call("boss", "restore_shift($1)", [shiftId]), /already back/);
});

test("publishing uses the cafe's own date, and can't be undone", async () => {
  const cafe = await makeCafe();
  await cafe.save(await cafe.load(), (data) => { Object.assign(data.periods[1], { status: "published", publishedOn: "2020-01-01" }); });
  const after = await cafe.load();
  assert.strictEqual(after.periods[1].publishedOn, cafe.today);
  await assert.rejects(cafe.save(after, (data) => { Object.assign(data.periods[1], { status: "draft", publishedOn: null }); }), STALE);
});

test("start a period with its shifts, then start over", async () => {
  const cafe = await makeCafe();
  const start = dateAfter(cafe.today, 21);
  const before = await cafe.load();
  const begin = (data) => {
    data.periods.push({ start, days: 14, status: "draft", publishedOn: null });
    data.shifts.push(cafe.newShift(22), { ...cafe.newShift(23), id: 924, assignedTo: null, status: "open" });
  };
  await cafe.save(before, begin);
  await assert.rejects(cafe.save(before, begin), STALE); // another device starting the same period
  const started = await cafe.load();
  assert.strictEqual(started.shifts.length, 5);
  const clear = (data) => { data.periods.pop(); data.shifts = data.shifts.filter((s) => s.date < start); };
  await cafe.save(started, (data) => data.shifts.push(cafe.newShift(24))); // added on another device
  await assert.rejects(cafe.save(started, clear), STALE); // or that shift would be left without a period
  await cafe.save(await cafe.load(), clear);
  assert.deepStrictEqual((await cafe.load()).periods.length, 2);
});

test("a published period can't be cleared", async () => {
  const cafe = await makeCafe();
  await assert.rejects(cafe.save(await cafe.load(), (data) => { data.periods.shift(); data.shifts = data.shifts.slice(2); }), STALE);
});

test("templates: add, change and remove", async () => {
  const cafe = await makeCafe();
  await cafe.save(await cafe.load(), (data) => {
    data.templates[0].usualPeople = ["Ben", null, null];
    data.templates.push({ id: 2, weekdays: [6, 0], start: "09:00", end: "14:00", role: "cashier", usualPeople: [null] });
  });
  const { templates } = await cafe.load();
  assert.deepStrictEqual(templates.map((t) => [t.weekdays, t.usualPeople]), [[[1], ["Ben", null, null]], [[6, 0], [null]]]);
  await cafe.save(await cafe.load(), (data) => { data.templates.shift(); });
  assert.strictEqual((await cafe.load()).templates.length, 1);
});

test("settings, first run included", async () => {
  const cafe = await makeCafe();
  const before = await cafe.load();
  const hours = { 0: null, 1: { open: "10:30", close: "20:30" }, 2: null, 3: null, 4: null, 5: null, 6: null };
  await cafe.save(before, (data) => {
    Object.assign(data.cafeSettings, { openingHours: hours, timezone: "America/New_York" });
    Object.assign(data.scheduleSettings, { firstPeriodStart: "2027-01-04", claimsNeedApproval: false });
    data.availabilitySettings.dueDaysBefore = 3;
  });
  const after = await cafe.load();
  assert.deepStrictEqual([after.cafeSettings.openingHours, after.cafeSettings.timezone], [hours, "America/New_York"]);
  assert.deepStrictEqual([after.scheduleSettings.firstPeriodStart, after.scheduleSettings.claimsNeedApproval, after.availabilitySettings.dueDaysBefore], ["2027-01-04", false, 3]);
  await assert.rejects(cafe.save(before, (data) => { data.scheduleSettings.periodDays = 7; }), STALE);
  await assert.rejects(cafe.save(after, (data) => { data.cafeSettings.timezone = "Nowhere"; }));
});

test("renaming a role changes it everywhere at once", async () => {
  const cafe = await makeCafe();
  const rename = (role) => (role === "kitchen" ? "cook" : role);
  await cafe.save(await cafe.load(), (data) => {
    data.roles = data.roles.map(rename);
    for (const person of data.employees) person.roles = person.roles.map(rename);
    for (const item of [...data.shifts, ...data.templates]) item.role = rename(item.role);
  });
  const after = await cafe.load();
  assert.deepStrictEqual(after.roles, ["cook", "cashier"]);
  assert.deepStrictEqual(after.employees.find((e) => e.name === "Ben").roles, ["cook", "cashier"]);
  assert.ok(after.shifts.every((s) => s.role === "cook"));
  // Removing a role someone still has (given to them on another device) is refused.
  await assert.rejects(cafe.save(after, (data) => { data.roles = ["cook"]; }), STALE);
});

test("someone deactivated in the meantime can't be given a shift", async () => {
  const cafe = await makeCafe();
  const before = await cafe.load();
  await cafe.call("boss", "deactivate_employee($1)", [STAFF.ben]);
  await assert.rejects(cafe.save(before, (data) => data.shifts.push(cafe.newShift(3))), STALE);
});

test("only the manager can save", async () => {
  const cafe = await makeCafe();
  const before = await cafe.load();
  for (const who of ["amy", "boss"]) {
    const saving = cafe.save(before, (data) => data.shifts.push(cafe.newShift(3)), { who });
    await (who === "boss" ? saving : assert.rejects(saving, /Only the manager/));
  }
  assert.strictEqual((await cafe.load()).shifts.length, 4);
});

runTests();
