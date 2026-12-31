// Tests for turning the database's answers into the page's lists, and back. No database needed: a pretend
// one answers here. The real SQL is tested in tests/db. Run with:  node tests/db-shapes.test.js
const { fromDatabase, makeDatabaseStore, isConnectionError } = require("../js/db.js");
const { nextPeriod, nextMonday, mondayOf, setFirstPeriodStart, publishReminder, findUpcomingPeriod } = require("../js/schedule.js");
const assert = require("node:assert");

// The same tiny test runner as the other tests, but it waits for async tests.
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const answer = () => ({
  me: { id: "b", name: "Ben", is_manager: false },
  settings: {
    role_names: ["kitchen", "cashier"], period_days: 14, release_days_before: 5, claims_need_approval: true, due_days_before: 7,
    allow_late_changes: false, opening_hours: { 0: null, 1: { open: "10:30", close: "20:30" } }, first_period_start: "2027-01-04",
    timezone: "America/New_York", version: 3,
  },
  employees: [
    { id: "a", name: "Amy", roles: ["kitchen"], status: "active", is_manager: false, version: 1, email: null, availability_version: null },
    { id: "b", name: "Ben", roles: ["kitchen", "cashier"], status: "active", is_manager: false, version: 2, email: "ben@x.co", availability_version: 4 },
  ],
  periods: [{ start_date: "2027-01-04", days: 14, status: "published", published_on: "2026-12-30", version: 2 }],
  templates: [{ id: 1, weekdays: [1, 2], start_time: "10:30:00", end_time: "15:30:00", role: "kitchen", usual_people: ["a", null], version: 1 }],
  shifts: [
    { id: 7, date: "2027-01-05", start_time: "10:30:00", end_time: "15:30:00", role: "kitchen", assigned_to: "b", status: "offered", claimed_by: null, version: 1, drop: { dropped_by: "b", reason: "Exam", was_emergency: false } },
    { id: 8, date: "2027-01-06", start_time: "09:00:00", end_time: "14:00:00", role: "kitchen", assigned_to: "a", status: "pending", claimed_by: "b", version: 1, drop: null },
    { id: 9, date: "2027-01-07", start_time: "09:00:00", end_time: "14:00:00", role: "kitchen", assigned_to: null, status: "open", claimed_by: null, version: 1, drop: null },
  ],
  availability: [
    { id: 1, employee_id: "b", kind: "unavailable", date: "2027-01-12", start_time: "09:00:00", end_time: "12:00:00", late: false, repeat_until: "2027-03-30", note: "Class", skip_dates: ["2027-01-19"] },
    { id: 2, employee_id: "b", kind: "preferred", date: "2027-01-13", start_time: null, end_time: null, late: true, repeat_until: null, note: "", skip_dates: [] },
  ],
  confirmations: [{ employee_id: "b", period_start: "2027-01-04", confirmed_on: "2026-12-25", late: false }],
});

test("fromDatabase: people get their own times and confirmations, in the page's shapes", () => {
  const [amy, ben] = fromDatabase(answer()).employees;
  assert.deepStrictEqual([amy.unavailable, amy.preferred, amy.confirmations, amy.email], [[], [], [], null]);
  assert.strictEqual(ben.isManager, false);
  assert.strictEqual(ben.availabilityVersion, 4);
  assert.deepStrictEqual(ben.unavailable, [{ date: "2027-01-12", start: "09:00", end: "12:00", late: false, repeatUntil: "2027-03-30", note: "Class", skipDates: ["2027-01-19"] }]);
  assert.deepStrictEqual(ben.preferred, [{ date: "2027-01-13", start: null, end: null, late: true, repeatUntil: null, note: "", skipDates: [] }]);
  assert.deepStrictEqual(ben.confirmations, [{ periodStart: "2027-01-04", confirmedOn: "2026-12-25", late: false }]);
});

test("fromDatabase: shifts and templates use names and short times", () => {
  const { shifts, templates } = fromDatabase(answer());
  assert.deepStrictEqual(shifts[0], { id: 7, date: "2027-01-05", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Ben",
    status: "offered", dropReason: "Exam", droppedBy: "Ben", dropWasEmergency: false, claimedBy: null, version: 1 });
  assert.strictEqual(shifts[1].claimedBy, "Ben");
  assert.deepStrictEqual(templates[0], { id: 1, weekdays: [1, 2], start: "10:30", end: "15:30", role: "kitchen", usualPeople: ["Amy", null], version: 1 });
});

test("fromDatabase: a coworker's planned drop names whose shift it is, a sick call doesn't", () => {
  const { shifts } = fromDatabase(answer());
  assert.strictEqual(shifts[1].droppedBy, "Amy"); // still on the shift, so everyone can see that anyway
  assert.strictEqual(shifts[1].dropReason, null);
  assert.strictEqual(shifts[2].droppedBy, null);
});

test("fromDatabase: periods and settings", () => {
  const data = fromDatabase(answer());
  assert.deepStrictEqual(data.roles, ["kitchen", "cashier"]);
  assert.deepStrictEqual(data.periods, [{ start: "2027-01-04", days: 14, status: "published", publishedOn: "2026-12-30", version: 2 }]);
  assert.deepStrictEqual(data.scheduleSettings, { periodDays: 14, releaseDaysBefore: 5, claimsNeedApproval: true, firstPeriodStart: "2027-01-04" });
  assert.deepStrictEqual(data.availabilitySettings, { dueDaysBefore: 7, allowLateChanges: false });
  assert.deepStrictEqual(data.cafeSettings, { openingHours: { 0: null, 1: { open: "10:30", close: "20:30" } }, timezone: "America/New_York", version: 3 });
});

test("nextPeriod: the very first one starts on the date the manager picked", () => {
  assert.deepStrictEqual(nextPeriod([], { firstPeriodStart: "2027-01-04", periodDays: 14 }),
    { start: "2027-01-04", days: 14, status: "draft", publishedOn: null });
});

test("a brand-new cafe with no date yet uses next Monday", () => {
  const settings = { firstPeriodStart: null, periodDays: 14, releaseDaysBefore: 5 };
  assert.strictEqual(nextMonday("2026-12-25"), "2026-12-28");
  assert.strictEqual(nextMonday("2026-12-28"), "2027-01-04"); // a Monday: the one after
  assert.strictEqual(findUpcomingPeriod([], settings, "2026-12-25").start, "2026-12-28");
  assert.strictEqual(publishReminder([], settings, "2026-12-25"), null); // nothing is overdue yet
});

test("mondayOf: the Monday of that week, Monday to Sunday", () => {
  assert.strictEqual(mondayOf("2026-12-28"), "2026-12-28"); // already Monday
  assert.strictEqual(mondayOf("2026-12-31"), "2026-12-28");
  assert.strictEqual(mondayOf("2027-01-03"), "2026-12-28"); // Sunday ends the week
});

test("setFirstPeriodStart saves the Monday of the picked week", () => {
  const settings = {};
  assert.throws(() => setFirstPeriodStart(settings, ""), /Pick/);
  setFirstPeriodStart(settings, "2027-01-06");
  assert.strictEqual(settings.firstPeriodStart, "2027-01-04");
});

// A pretend Supabase: remembers the calls, and gives each function the reply listed for it.
function pretendClient(replies) {
  const calls = [];
  return { calls, rpc: async (name, args) => { calls.push([name, args]); return replies[name] || { data: null, error: null }; } };
}

test("the store calls the database functions", async () => {
  const client = pretendClient({ load_app: { data: answer(), error: null } });
  const store = makeDatabaseStore(client);
  assert.strictEqual((await store.load()).shifts.length, 3);
  assert.strictEqual(store.userName, "Ben");
  await store.dropShift(7, "Exam", false);
  await store.claimShift(9);
  await store.saveAvailability({ unavailable: [{ date: "2027-01-12", start: "09:00", end: "12:00", late: false, repeatUntil: null, note: "Class", skipDates: [] }], preferred: [] }, 4);
  assert.deepStrictEqual(client.calls.slice(1), [
    ["drop_shift", { shift_id: 7, reason: "Exam", is_emergency: false }],
    ["claim_shift", { shift_id: 9 }],
    ["save_my_availability", { unavailable: [{ date: "2027-01-12", start_time: "09:00", end_time: "12:00", late: false, repeat_until: null, note: "Class", skip_dates: [] }], preferred: [], version: 4 }],
  ]);
});

test("the store's errors: ours as written, anything technical in plain words", async () => {
  const failing = (error) => makeDatabaseStore(pretendClient({ claim_shift: { data: null, error } })).claimShift(1);
  await assert.rejects(failing({ code: "P0001", message: "Someone already claimed this shift" }), { message: "Someone already claimed this shift" });
  await assert.rejects(failing({ code: "42501", message: "permission denied for table shifts" }), /Something went wrong/);
  await assert.rejects(failing({ code: "", message: "TypeError: Failed to fetch" }), (error) => {
    assert.match(error.message, /might not be saved/); // the reply was lost, so nobody can tell
    return isConnectionError(error);
  });
});

// A pretend client whose save_changes gives these replies in turn, and remembers the ids it was sent.
function clientReplying(...replies) {
  const ids = [];
  return { ids, rpc: async (name, args) => { ids.push(args.request_id); return { data: null, error: replies.shift() ?? null }; } };
}
const LOST = { code: "", message: "TypeError: Failed to fetch" };
const edited = () => {
  const before = fromDatabase(answer());
  const after = structuredClone(before);
  after.shifts[2].start = "10:00";
  return [before, after];
};

test("saveChanges sends only what changed, with the version it was loaded with", async () => {
  const client = pretendClient({});
  const [before, after] = edited();
  await makeDatabaseStore(client).saveChanges(before, before); // nothing changed, so nothing is sent
  await makeDatabaseStore(client).saveChanges(before, after);
  assert.strictEqual(client.calls.length, 1);
  assert.deepStrictEqual(client.calls[0][1].changes, { shifts: { added: [], removed: [], changed: [
    { id: 9, version: 1, date: "2027-01-07", start_time: "10:00", end_time: "14:00", role: "kitchen", assigned_to: null, status: "open", claimed_by: null, is_dropped: false }] } });
});

test("saveChanges: a lost connection is retried with the same id", async () => {
  const client = clientReplying(LOST, null);
  await makeDatabaseStore(client).saveChanges(...edited());
  assert.strictEqual(client.ids.length, 2);
  assert.strictEqual(client.ids[0], client.ids[1]);
});

test("saveChanges: pressing Save again after two lost answers can't save it twice", async () => {
  const client = clientReplying(LOST, LOST, null, null);
  const store = makeDatabaseStore(client);
  await assert.rejects(store.saveChanges(...edited()), /might not be saved/);
  await store.saveChanges(...edited());
  assert.strictEqual(new Set(client.ids).size, 1);
  await store.saveChanges(...edited()); // it got through, so doing the same again on purpose is a new save
  assert.strictEqual(new Set(client.ids).size, 2);
});

test("saveChanges: a refusal isn't retried", async () => {
  const client = clientReplying({ code: "P0001", message: "This changed on another device. Check it and try again." });
  await assert.rejects(makeDatabaseStore(client).saveChanges(...edited()), /another device/);
  assert.strictEqual(client.ids.length, 1);
});

test("staff changes call the database's functions, and the link comes back with its end date", async () => {
  const calls = [];
  const client = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      return { data: { employee_id: "x", token: "abc", expires_at: "2027-01-02T18:00:00+00:00" }, error: null };
    },
  };
  const store = makeDatabaseStore(client);
  const link = { token: "abc", expiresAt: "2027-01-02T18:00:00+00:00" };
  assert.deepStrictEqual(await store.addEmployee({ name: "Fay", email: "f@example.com", roles: ["cashier"] }), link);
  assert.deepStrictEqual(await store.newInvite("x", "f2@example.com"), link);
  await store.deactivate("x");
  await store.reactivate("x", ["kitchen"]);
  assert.deepStrictEqual(calls, [
    ["create_invite", { name: "Fay", email: "f@example.com", roles: ["cashier"] }],
    ["new_invite", { employee_id: "x", email: "f2@example.com" }],
    ["deactivate_employee", { employee_id: "x" }],
    ["reactivate_employee", { employee_id: "x", roles: ["kitchen"] }],
  ]);
});

(async () => {
  let failures = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log("PASS", name);
    } catch (error) {
      failures++;
      console.log("FAIL", name, "-", error.message);
    }
  }
  // Exit code 1 tells the terminal (and tools) that something failed.
  process.exitCode = failures > 0 ? 1 : 0;
})();
