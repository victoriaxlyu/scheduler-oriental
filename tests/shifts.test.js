// Tests for the shift rules. Run in the terminal with:  node tests/shifts.test.js
// require() loads the functions that js/shifts.js shares through module.exports.
const {
  dropShift, claimShift, approveClaim, checkShiftDetails, editShift, addShift, removeShift, datesInRange, shiftWarnings, groupShifts, filledCount, restoreShift,
  periodEndDate, availabilityDueDate, isLateChange, isAvailabilityClosed, addUnavailable, removeUnavailable, isUnavailableFor,
  entriesOn, textFromDate, entryCoversDate, entryDates, entryLastDate, entriesOverlap, checkRepeat, isEntryLate, preferenceFor, addPreferred, removePreferred, sortedPeople,
  splitDates, partOfEntry, lastMarkableDate, planAvailability, applyPlan, availabilityChanges, confirmAvailability, confirmationStatus,
  subtractTime, mergeTimes, realTimes, tidyTimes, joinNotes,
  visibleShifts, hasOverlap, declineClaim, canWork,
} = require("../js/shifts.js");

// node:assert is built into Node. assert.strictEqual(a, b) fails the test if a !== b.
const assert = require("node:assert");

// A tiny test runner: runs fn, prints PASS or FAIL, and keeps going either way.
let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (error) {
    failures++;
    console.log("FAIL", name, "-", error.message);
  }
}

// ===== Your phase 1 checks =====
// (role and phase1Employees were added so claimShift can check roles once TODO 9 is written.)
const phase1Employees = [{ name: "Ben", roles: ["kitchen"] }];
const shift = {
  id: 1,
  date: "2026-12-22",
  start: "09:00",
  end: "15:00",
  role: "kitchen",
  assignedTo: "Amy",
  status: "scheduled", // scheduled, offered, open, pending
  dropReason: null,
  claimedBy: null,
};

dropShift(shift, "Family event", false);
console.log(shift.status, shift.assignedTo); // offered Amy
claimShift(shift, "Ben", phase1Employees);
console.log(shift.status, shift.assignedTo); // pending Amy
approveClaim(shift);
console.log(shift.status, shift.assignedTo); // scheduled Ben

// ===== Test data =====
// A function that builds fresh data, so one test's changes can't leak into the next.
function makeTestData() {
  const roles = ["kitchen", "cashier"];
  // Each employee has a list of roles. Ben works both.
  const employees = [
    { name: "Amy", roles: ["kitchen"], unavailable: [] },
    { name: "Ben", roles: ["kitchen", "cashier"], unavailable: [] },
    { name: "Carla", roles: ["cashier"], unavailable: [] },
    { name: "Dev", roles: ["kitchen"], unavailable: [{ date: "2026-12-24", start: null, end: null, late: false }] },
  ];
  const blank = { dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null };
  // { ...blank, x: 1 } copies every field of blank, then sets x.
  const shiftList = [
    { ...blank, id: 1, date: "2026-12-22", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled" },
    { ...blank, id: 2, date: "2026-12-23", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "offered", dropReason: "Family event", droppedBy: "Amy" },
    { ...blank, id: 3, date: "2026-12-24", start: "09:00", end: "13:00", role: "kitchen", assignedTo: null, status: "pending", dropReason: "Sick", droppedBy: "Amy", dropWasEmergency: true, claimedBy: "Dev" },
    { ...blank, id: 4, date: "2026-12-26", start: "09:00", end: "14:00", role: "kitchen", assignedTo: null, status: "open", dropReason: "Sick", droppedBy: "Ben", dropWasEmergency: true },
    { ...blank, id: 5, date: "2026-12-27", start: "09:00", end: "14:00", role: "cashier", assignedTo: "Carla", status: "offered", dropReason: "Trip", droppedBy: "Carla" },
  ];
  return { roles, employees, shiftList };
}

// The details a form would send, based on a shift, with some fields changed.
// assignedTo is always a list: one entry per person, null for an open spot.
function detailsFrom(shift, changes) {
  const { date, start, end, role, assignedTo } = shift;
  return { date, start, end, role, assignedTo: [assignedTo], ...changes };
}

// Details for a new kitchen shift on one date, with some fields changed.
function newShiftDetails(changes) {
  return { date: "2027-01-12", start: "10:30", end: "15:30", role: "kitchen", assignedTo: [null], ...changes };
}

// ===== checkShiftDetails and editShift =====

test("editShift changes date, times and role", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[0];
  editShift(s, detailsFrom(s, { date: "2026-12-29", start: "11:00", end: "16:00", role: "cashier", assignedTo: ["Carla"] }), employees, roles);
  assert.strictEqual(s.date, "2026-12-29");
  assert.strictEqual(s.start, "11:00");
  assert.strictEqual(s.end, "16:00");
  assert.strictEqual(s.role, "cashier");
  assert.strictEqual(s.assignedTo, "Carla");
});

test("editShift rejects end before start", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[0];
  assert.throws(() => editShift(s, detailsFrom(s, { start: "15:00", end: "09:00" }), employees, roles), /End time must be after start time/);
  assert.strictEqual(s.start, "10:30"); // unchanged
  assert.strictEqual(s.end, "15:30");
});

test("editShift rejects an employee with the wrong role", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[0];
  assert.throws(() => editShift(s, detailsFrom(s, { role: "cashier" }), employees, roles), /Amy doesn't work cashier/);
  assert.strictEqual(s.role, "kitchen");
});

test("editShift rejects more than one person", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[0];
  assert.throws(() => editShift(s, detailsFrom(s, { assignedTo: ["Amy", "Dev"] }), employees, roles), /Edit changes one person at a time/);
  assert.strictEqual(s.assignedTo, "Amy");
});

test("checkShiftDetails rejects an unknown role", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => checkShiftDetails(detailsFrom(shiftList[0], { role: "barista", assignedTo: [null] }), employees, roles), /Pick a role/);
});

test("checkShiftDetails asks for a date and times", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => checkShiftDetails(detailsFrom(shiftList[0], { date: "" }), employees, roles), /Pick a date/);
  assert.throws(() => checkShiftDetails(detailsFrom(shiftList[0], { start: "" }), employees, roles), /Pick a start and end time/);
});

test("checkShiftDetails accepts a multi-role employee for either role", () => {
  const { roles, employees, shiftList } = makeTestData();
  checkShiftDetails(detailsFrom(shiftList[0], { role: "kitchen", assignedTo: ["Ben"] }), employees, roles);
  checkShiftDetails(detailsFrom(shiftList[0], { role: "cashier", assignedTo: ["Ben"] }), employees, roles);
  // No error means both were accepted.
});

test("checkShiftDetails rejects a person picked twice", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => checkShiftDetails(detailsFrom(shiftList[0], { assignedTo: ["Amy", null, "Amy"] }), employees, roles), /Amy is picked twice/);
});

test("checkShiftDetails rejects an empty person list", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => checkShiftDetails(detailsFrom(shiftList[0], { assignedTo: [] }), employees, roles), /Add at least one person/);
});

test("editShift assigning someone to an open shift makes it scheduled and clears the drop", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[3];
  editShift(s, detailsFrom(s, { assignedTo: ["Amy"] }), employees, roles);
  assert.strictEqual(s.status, "scheduled");
  assert.strictEqual(s.assignedTo, "Amy");
  assert.strictEqual(s.droppedBy, null);
  assert.strictEqual(s.dropReason, null);
  assert.strictEqual(s.claimedBy, null);
  assert.strictEqual(s.dropWasEmergency, false);
});

test("editShift removing the employee makes it open with no drop record", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[1];
  editShift(s, detailsFrom(s, { assignedTo: [null] }), employees, roles);
  assert.strictEqual(s.status, "open");
  assert.strictEqual(s.assignedTo, null);
  assert.strictEqual(s.droppedBy, null);
});

test("editShift keeps an offered shift offered when only the time changes", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[1];
  editShift(s, detailsFrom(s, { start: "11:00" }), employees, roles);
  assert.strictEqual(s.status, "offered");
  assert.strictEqual(s.droppedBy, "Amy");
  assert.strictEqual(s.dropReason, "Family event");
});

test("editShift clears a pending claim when the claimer no longer matches the role", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[2]; // claimed by Dev, who only works kitchen
  editShift(s, detailsFrom(s, { role: "cashier", assignedTo: [null] }), employees, roles);
  assert.strictEqual(s.status, "open");
  assert.strictEqual(s.claimedBy, null);
  assert.strictEqual(s.droppedBy, "Amy");
});

// ===== datesInRange (several days in the Add form) =====
// Weekdays are numbers like Date's getDay(): Sunday 0, Monday 1 ... Saturday 6.
const MON_TO_FRI = [1, 2, 3, 4, 5];

test("datesInRange with no end date gives just the start date", () => {
  assert.deepStrictEqual(datesInRange("2026-12-22", "", MON_TO_FRI), ["2026-12-22"]);
});

test("datesInRange picks Mon-Fri over two weeks", () => {
  // Mon Dec 21 to Sun Jan 3: 10 weekdays, across the new year.
  assert.deepStrictEqual(datesInRange("2026-12-21", "2027-01-03", MON_TO_FRI), [
    "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25",
    "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01",
  ]);
});

test("datesInRange asks for a start date", () => {
  assert.throws(() => datesInRange("", "2026-12-24", MON_TO_FRI), /Pick a start date/);
});

test("datesInRange rejects an end date before the start date", () => {
  assert.throws(() => datesInRange("2026-12-24", "2026-12-22", MON_TO_FRI), /End date must be on or after start date/);
});

test("datesInRange rejects weekdays that aren't in the range", () => {
  // Mon Dec 21 and Tue Dec 22 contain no Saturday.
  assert.throws(() => datesInRange("2026-12-21", "2026-12-22", [6]), /None of the picked weekdays fall in that range/);
  assert.throws(() => datesInRange("2026-12-21", "2026-12-22", []), /None of the picked weekdays fall in that range/);
});

test("datesInRange allows 92 days but not 93", () => {
  // Dec 21 to Mar 22 is 92 days counting both ends; Mar 23 makes 93.
  assert.strictEqual(datesInRange("2026-12-21", "2027-03-22", [0, 1, 2, 3, 4, 5, 6]).length, 92);
  assert.throws(() => datesInRange("2026-12-21", "2027-03-23", [0, 1, 2, 3, 4, 5, 6]), /Pick a range of 92 days or less/);
});

// ===== shiftWarnings (never block saving, just tell the manager) =====

test("shiftWarnings warns about someone unavailable that day", () => {
  const { employees, shiftList } = makeTestData();
  const details = newShiftDetails({ date: "2026-12-24", assignedTo: ["Dev"] });
  assert.deepStrictEqual(shiftWarnings(details, shiftList, employees, null), ["Dev is unavailable on 2026-12-24"]);
});

test("shiftWarnings warns about an overlapping shift", () => {
  const { employees, shiftList } = makeTestData();
  // Amy works 10:30-15:30 on Dec 22 (shift 1).
  const details = newShiftDetails({ date: "2026-12-22", start: "12:00", end: "16:00", assignedTo: ["Amy"] });
  assert.deepStrictEqual(shiftWarnings(details, shiftList, employees, null), ["Amy already works 10:30–15:30 on 2026-12-22"]);
});

test("shiftWarnings doesn't count shifts that only touch", () => {
  const { employees, shiftList } = makeTestData();
  const details = newShiftDetails({ date: "2026-12-22", start: "15:30", end: "18:00", assignedTo: ["Amy"] });
  assert.deepStrictEqual(shiftWarnings(details, shiftList, employees, null), []);
});

test("shiftWarnings ignores the shift being edited", () => {
  const { employees, shiftList } = makeTestData();
  const details = detailsFrom(shiftList[0], { start: "11:00" });
  assert.deepStrictEqual(shiftWarnings(details, shiftList, employees, 1), []);
});

test("shiftWarnings gives nothing for open spots", () => {
  const { employees, shiftList } = makeTestData();
  const details = newShiftDetails({ date: "2026-12-24", assignedTo: [null, null] });
  assert.deepStrictEqual(shiftWarnings(details, shiftList, employees, null), []);
});

// ===== groupShifts and filledCount (grouped cards) =====

// A short shift for the grouping tests.
function spot(id, date, start, role, assignedTo, status) {
  return { id, date, start, end: "15:00", role, assignedTo, status };
}

test("groupShifts puts the same date, time and role together and keeps roles apart", () => {
  const list = [
    spot(1, "2026-12-22", "10:00", "kitchen", "Amy", "scheduled"),
    spot(2, "2026-12-22", "10:00", "cashier", "Carla", "scheduled"),
    spot(3, "2026-12-22", "10:00", "kitchen", null, "open"),
  ];
  const groups = groupShifts(list);
  assert.strictEqual(groups.length, 2);
  const kitchen = groups.find((g) => g.key === "2026-12-22|10:00|15:00|kitchen");
  assert.deepStrictEqual(kitchen.shifts.map((s) => s.id), [1, 3]);
});

test("groupShifts orders groups by date, then start time", () => {
  const list = [
    spot(1, "2026-12-23", "09:00", "kitchen", "Amy", "scheduled"),
    spot(2, "2026-12-22", "12:00", "kitchen", "Ben", "scheduled"),
    spot(3, "2026-12-22", "08:00", "kitchen", "Dev", "scheduled"),
  ];
  assert.deepStrictEqual(groupShifts(list).map((g) => g.shifts[0].id), [3, 2, 1]);
});

test("filledCount counts offered spots as filled and open ones as not", () => {
  const group = { key: "x", shifts: [
    spot(1, "2026-12-22", "10:00", "kitchen", "Amy", "scheduled"),
    spot(2, "2026-12-22", "10:00", "kitchen", "Ben", "offered"),
    spot(3, "2026-12-22", "10:00", "kitchen", null, "open"),
  ] };
  assert.strictEqual(filledCount(group), 2);
});

// ===== restoreShift (Undo after Remove) =====

test("restoreShift puts a removed shift back", () => {
  const { shiftList } = makeTestData();
  const removed = shiftList.splice(1, 1)[0]; // take shift 2 out, like removeShift does
  restoreShift(shiftList, removed);
  assert.strictEqual(shiftList.length, 5);
  assert.strictEqual(shiftList.find((s) => s.id === 2), removed);
});

test("restoreShift refuses a shift whose id is already in the list", () => {
  const { shiftList } = makeTestData();
  assert.throws(() => restoreShift(shiftList, shiftList[0]), /That shift is already back/);
  assert.strictEqual(shiftList.length, 5);
});

// ===== claimShift role check (TODO 9, you write this in js/shifts.js) =====

test("claimShift refuses an employee without the shift's role", () => {
  const { employees, shiftList } = makeTestData();
  const s = shiftList[4]; // an offered cashier shift
  assert.throws(() => claimShift(s, "Amy", employees), /Amy doesn't work cashier/);
  assert.strictEqual(s.claimedBy, null);
  assert.strictEqual(s.status, "offered");
});

test("claimShift lets a multi-role employee claim", () => {
  const { employees, shiftList } = makeTestData();
  const s = shiftList[4];
  claimShift(s, "Ben", employees);
  assert.strictEqual(s.claimedBy, "Ben");
  assert.strictEqual(s.status, "pending");
});

// ===== addShift and removeShift (you write these in js/shifts.js) =====

test("addShift with one person adds one scheduled shift", () => {
  const { roles, employees, shiftList } = makeTestData();
  const added = addShift(shiftList, newShiftDetails({ assignedTo: ["Amy"] }), employees, roles);
  assert.strictEqual(added.length, 1);
  assert.strictEqual(shiftList.length, 6);
  assert.strictEqual(added[0].assignedTo, "Amy");
  assert.strictEqual(added[0].status, "scheduled");
  assert.strictEqual(added[0].date, "2027-01-12");
  assert.strictEqual(added[0].role, "kitchen");
  assert.strictEqual(added[0].dropWasEmergency, false);
  assert.strictEqual(added[0].droppedBy, null);
  assert.strictEqual(added[0].claimedBy, null);
});

test("addShift makes one shift per entry, null spots open", () => {
  const { roles, employees, shiftList } = makeTestData();
  const added = addShift(shiftList, newShiftDetails({ assignedTo: ["Ben", null, null] }), employees, roles);
  // .map turns each shift into its status, so we can compare the whole list at once.
  assert.deepStrictEqual(added.map((s) => s.status), ["scheduled", "open", "open"]);
  assert.deepStrictEqual(added.map((s) => s.assignedTo), ["Ben", null, null]);
  assert.strictEqual(shiftList.length, 8);
});

test("addShift with nobody makes open shifts", () => {
  const { roles, employees, shiftList } = makeTestData();
  const added = addShift(shiftList, newShiftDetails({ assignedTo: [null, null] }), employees, roles);
  assert.deepStrictEqual(added.map((s) => s.status), ["open", "open"]);
});

// Needs both addShift and removeShift written before it can pass.
test("addShift gives new ids above the highest id, even after a removal", () => {
  const { roles, employees, shiftList } = makeTestData();
  removeShift(shiftList, 2); // now ids 1, 3, 4, 5
  const added = addShift(shiftList, newShiftDetails({ assignedTo: [null, null] }), employees, roles);
  assert.deepStrictEqual(added.map((s) => s.id), [6, 7]);
  const ids = shiftList.map((s) => s.id);
  assert.strictEqual(new Set(ids).size, ids.length); // a Set drops repeats, so equal sizes = no repeats
});

test("addShift rejects an empty person list", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => addShift(shiftList, newShiftDetails({ assignedTo: [] }), employees, roles), /Add at least one person/);
  assert.strictEqual(shiftList.length, 5);
});

test("addShift uses the same checks as edit", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => addShift(shiftList, newShiftDetails({ start: "16:00", end: "10:00" }), employees, roles), /End time must be after start time/);
  assert.throws(() => addShift(shiftList, newShiftDetails({ role: "cashier", assignedTo: ["Amy"] }), employees, roles), /Amy doesn't work cashier/);
  assert.throws(() => addShift(shiftList, newShiftDetails({ assignedTo: ["Amy", "Amy"] }), employees, roles), /Amy is picked twice/);
  assert.strictEqual(shiftList.length, 5);
});

test("removeShift takes the shift out and returns it", () => {
  const { shiftList } = makeTestData();
  const removed = removeShift(shiftList, 2);
  assert.strictEqual(removed.id, 2);
  assert.strictEqual(shiftList.length, 4);
  assert.strictEqual(shiftList.some((s) => s.id === 2), false);
});

test("removeShift throws for an unknown id", () => {
  const { shiftList } = makeTestData();
  assert.throws(() => removeShift(shiftList, 99), /Shift not found/);
  assert.strictEqual(shiftList.length, 5);
});

// ===== Availability (phase 4) =====
// Helpers written by Claude: these should PASS already.

const period = { start: "2027-01-11", days: 14 };      // Jan 11 – Jan 24
const allowLate = { dueDaysBefore: 7, allowLateChanges: true };   // due Jan 4
const closeLate = { dueDaysBefore: 7, allowLateChanges: false };
const BEFORE_DUE = "2026-12-21";
const AFTER_DUE = "2027-01-08";

test("periodEndDate and availabilityDueDate", () => {
  assert.strictEqual(periodEndDate(period), "2027-01-24");
  assert.strictEqual(availabilityDueDate(period, allowLate), "2027-01-04");
});

test("isLateChange only counts dates in the period, after the due date", () => {
  assert.strictEqual(isLateChange("2027-01-12", period, allowLate, BEFORE_DUE), false);
  assert.strictEqual(isLateChange("2027-01-12", period, allowLate, "2027-01-04"), false); // on the due date is on time
  assert.strictEqual(isLateChange("2027-01-12", period, allowLate, AFTER_DUE), true);
  assert.strictEqual(isLateChange("2027-01-30", period, allowLate, AFTER_DUE), false);    // after the period
});

test("isAvailabilityClosed needs late changes to be turned off", () => {
  assert.strictEqual(isAvailabilityClosed("2027-01-12", period, allowLate, AFTER_DUE), false);
  assert.strictEqual(isAvailabilityClosed("2027-01-12", period, closeLate, AFTER_DUE), true);
  assert.strictEqual(isAvailabilityClosed("2027-01-30", period, closeLate, AFTER_DUE), false);
});

// ----- The availability rules you wrote -----

// A fresh employee for each test, so one test's changes don't leak into the next.
function availabilityPerson() {
  return {
    name: "Amy",
    roles: ["kitchen"],
    unavailable: [
      { date: "2027-01-12", start: null, end: null, late: false },
      { date: "2027-01-13", start: "09:00", end: "12:00", late: false },
    ],
  };
}

test("isUnavailableFor: a whole day clashes with any shift that day", () => {
  const amy = availabilityPerson();
  assert.strictEqual(isUnavailableFor(amy, { date: "2027-01-12", start: "10:30", end: "15:30" }), true);
});

test("isUnavailableFor: other days are fine", () => {
  const amy = availabilityPerson();
  assert.strictEqual(isUnavailableFor(amy, { date: "2027-01-14", start: "10:30", end: "15:30" }), false);
});

test("isUnavailableFor: a window clashes when it overlaps the shift", () => {
  const amy = availabilityPerson();
  assert.strictEqual(isUnavailableFor(amy, { date: "2027-01-13", start: "10:30", end: "15:30" }), true);
});

test("isUnavailableFor: a window that only touches the shift is fine", () => {
  const amy = availabilityPerson();
  assert.strictEqual(isUnavailableFor(amy, { date: "2027-01-13", start: "12:00", end: "15:00" }), false);
});

test("isUnavailableFor: someone with no unavailable list is available", () => {
  assert.strictEqual(isUnavailableFor({ name: "Zed", roles: [] }, { date: "2027-01-13", start: "09:00", end: "12:00" }), false);
});

test("addUnavailable adds a whole day, on time", () => {
  const amy = availabilityPerson();
  addUnavailable(amy, { date: "2027-01-15", start: null, end: null }, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(amy.unavailable[2], { date: "2027-01-15", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] });
});

test("addUnavailable adds a time window", () => {
  const amy = availabilityPerson();
  addUnavailable(amy, { date: "2027-01-15", start: "17:00", end: "20:00" }, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(amy.unavailable[2], { date: "2027-01-15", start: "17:00", end: "20:00", late: false, repeatUntil: null, note: "", skipDates: [] });
});

test("addUnavailable marks a change after the due date as late", () => {
  const amy = availabilityPerson();
  addUnavailable(amy, { date: "2027-01-15", start: null, end: null }, period, allowLate, AFTER_DUE);
  assert.strictEqual(amy.unavailable[2].late, true);
});

test("addUnavailable after the due date, outside the period, isn't late", () => {
  const amy = availabilityPerson();
  addUnavailable(amy, { date: "2027-02-01", start: null, end: null }, period, closeLate, AFTER_DUE);
  assert.strictEqual(amy.unavailable[2].late, false);
});

test("addUnavailable refuses when late changes are closed", () => {
  const amy = availabilityPerson();
  assert.throws(() => addUnavailable(amy, { date: "2027-01-15", start: null, end: null }, period, closeLate, AFTER_DUE), /closed/);
  assert.strictEqual(amy.unavailable.length, 2);
});

test("addUnavailable refuses a missing date", () => {
  const amy = availabilityPerson();
  assert.throws(() => addUnavailable(amy, { date: "", start: null, end: null }, period, allowLate, BEFORE_DUE), /Pick a date/);
});

test("addUnavailable refuses a past date", () => {
  const amy = availabilityPerson();
  assert.throws(() => addUnavailable(amy, { date: "2026-12-20", start: null, end: null }, period, allowLate, BEFORE_DUE), /past date/);
});

test("addUnavailable refuses only one time", () => {
  const amy = availabilityPerson();
  assert.throws(() => addUnavailable(amy, { date: "2027-01-15", start: "09:00", end: null }, period, allowLate, BEFORE_DUE), /start and end/);
});

test("addUnavailable refuses an end before the start", () => {
  const amy = availabilityPerson();
  assert.throws(() => addUnavailable(amy, { date: "2027-01-15", start: "12:00", end: "09:00" }, period, allowLate, BEFORE_DUE), /End time must be after/);
});

test("removeUnavailable takes out the matching entry", () => {
  const amy = availabilityPerson();
  removeUnavailable(amy, { date: "2027-01-13", start: "09:00", end: "12:00" }, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(amy.unavailable.map((u) => u.date), ["2027-01-12"]);
});

test("removeUnavailable throws if that time isn't marked", () => {
  const amy = availabilityPerson();
  assert.throws(() => removeUnavailable(amy, { date: "2027-01-13", start: "13:00", end: "14:00" }, period, allowLate, BEFORE_DUE), /isn't marked/);
  assert.strictEqual(amy.unavailable.length, 2);
});

test("removeUnavailable refuses when late changes are closed", () => {
  const amy = availabilityPerson();
  assert.throws(() => removeUnavailable(amy, { date: "2027-01-12", start: null, end: null }, period, closeLate, AFTER_DUE), /closed/);
  assert.strictEqual(amy.unavailable.length, 2);
});

test("claimShift refuses someone unavailable at that time", () => {
  const people = [{ name: "Ben", roles: ["kitchen"], unavailable: [{ date: "2027-01-13", start: null, end: null, late: false }] }];
  const open = { id: 9, date: "2027-01-13", start: "10:30", end: "15:30", role: "kitchen", assignedTo: null, status: "open", dropReason: "Sick or emergency", droppedBy: "Amy", dropWasEmergency: true, claimedBy: null };
  assert.throws(() => claimShift(open, "Ben", people), /unavailable/);
  assert.strictEqual(open.status, "open");
});

// ===== Weekly repeats, preferred times and notes =====

// Every Tuesday 9:00-12:00, Jan 12 to Mar 30. A function, so each test gets a fresh copy.
function tuesdays(changes) {
  return { date: "2027-01-12", start: "09:00", end: "12:00", late: false, repeatUntil: "2027-03-30", note: "", ...changes };
}
function allDay(date) {
  return { date, start: null, end: null };
}
function person(changes) {
  return { name: "Amy", roles: ["kitchen"], unavailable: [], preferred: [], ...changes };
}

test("entryDates lists every week once, even when the clocks change (Mar 14)", () => {
  const dates = entryDates(tuesdays());
  assert.strictEqual(dates.length, 12);
  assert.strictEqual(new Set(dates).size, 12);
  assert.ok(dates.includes("2027-03-09") && dates.includes("2027-03-16"));
  assert.strictEqual(dates[11], "2027-03-30");
  assert.deepStrictEqual(entryDates(allDay("2027-01-12")), ["2027-01-12"]);
});

test("entryLastDate is the end of a repeat, or the day itself", () => {
  assert.strictEqual(entryLastDate(tuesdays()), "2027-03-30");
  assert.strictEqual(entryLastDate(allDay("2027-01-12")), "2027-01-12");
});

test("checkRepeat wants an end after the first day", () => {
  assert.throws(() => checkRepeat(tuesdays({ repeatUntil: "2027-01-12" })), /after/);
  checkRepeat(tuesdays({ repeatUntil: null }));
  checkRepeat(allDay("2027-01-12"));
});

test("a repeat is late if any of its dates is", () => {
  const before = tuesdays({ date: "2027-01-05" }); // starts before the period, runs into it
  const after = tuesdays({ date: "2027-01-26" });  // starts after the period
  assert.strictEqual(isEntryLate(before, period, allowLate, AFTER_DUE), true);
  assert.strictEqual(isEntryLate(after, period, allowLate, AFTER_DUE), false);
});

test("addUnavailable stores the repeat and the note", () => {
  const amy = person();
  addUnavailable(amy, tuesdays({ note: "out of town" }), period, allowLate, BEFORE_DUE);
  assert.strictEqual(amy.unavailable[0].repeatUntil, "2027-03-30");
  assert.strictEqual(amy.unavailable[0].note, "out of town");
});

test("(needs mergeTimes) addUnavailable twice with the same time keeps one entry", () => {
  const amy = person();
  addUnavailable(amy, allDay("2027-01-15"), period, allowLate, BEFORE_DUE);
  addUnavailable(amy, allDay("2027-01-15"), period, allowLate, BEFORE_DUE);
  assert.strictEqual(amy.unavailable.length, 1);
});

test("(needs mergeTimes) marking the same time again with a note saves the note", () => {
  const amy = person();
  addUnavailable(amy, allDay("2027-01-15"), period, allowLate, BEFORE_DUE);
  addUnavailable(amy, { ...allDay("2027-01-15"), note: "out of town" }, period, allowLate, BEFORE_DUE);
  addUnavailable(amy, allDay("2027-01-15"), period, allowLate, BEFORE_DUE); // no note: keeps the old one
  assert.deepStrictEqual(amy.unavailable.map((u) => u.note), ["out of town"]);
  addPreferred(amy, allDay("2027-01-18"), period, allowLate, BEFORE_DUE);
  addPreferred(amy, { ...allDay("2027-01-18"), note: "extra hours" }, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(amy.preferred.map((p) => p.note), ["extra hours"]);
});

test("removeUnavailable tells a one-day entry from a repeat", () => {
  const amy = person({ unavailable: [tuesdays(), tuesdays({ repeatUntil: null })] });
  removeUnavailable(amy, tuesdays({ repeatUntil: null }), period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(amy.unavailable, [tuesdays()]);
});

test("nothing can be marked more than a year ahead", () => {
  assert.strictEqual(lastMarkableDate("2026-12-21"), "2027-12-21");
  const amy = person();
  const tooFar = /only mark up to a year ahead/;
  addUnavailable(amy, allDay("2027-12-21"), period, allowLate, BEFORE_DUE); // exactly a year is fine
  assert.throws(() => addUnavailable(amy, allDay("2027-12-22"), period, allowLate, BEFORE_DUE), tooFar);
  assert.throws(() => addPreferred(amy, allDay("2027-12-22"), period, allowLate, BEFORE_DUE), tooFar);
  assert.throws(() => addUnavailable(amy, tuesdays({ repeatUntil: "2027-12-22" }), period, allowLate, BEFORE_DUE), tooFar);
  assert.strictEqual(amy.unavailable.length, 1);
});

test("partOfEntry keeps some dates of a repeat and skips the gaps", () => {
  const part = partOfEntry(tuesdays(), ["2027-01-19", "2027-02-02"]);
  assert.deepStrictEqual(entryDates(part), ["2027-01-19", "2027-02-02"]);
  assert.deepStrictEqual(part.skipDates, ["2027-01-26"]);
  assert.strictEqual(partOfEntry(tuesdays(), ["2027-01-19"]).repeatUntil, null); // one date isn't a repeat
});

test("(needs mergeTimes) marking a day a repeat already covers doesn't mark it twice", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addUnavailable(amy, { date: "2027-01-19", start: "09:00", end: "12:00" }, period, allowLate, BEFORE_DUE);
  addUnavailable(amy, { date: "2027-01-19", start: "10:00", end: "11:00" }, period, allowLate, BEFORE_DUE);
  assert.strictEqual(amy.unavailable.length, 1);
  addUnavailable(amy, allDay("2027-01-19"), period, allowLate, BEFORE_DUE); // longer, so it takes over that week
  assert.strictEqual(amy.unavailable.length, 2);
  assert.deepStrictEqual(amy.unavailable[0].skipDates, ["2027-01-19"]);
});

test("(needs mergeTimes) two repeats on the same weekday don't cover the same week twice", () => {
  const amy = person();
  addPreferred(amy, tuesdays({ repeatUntil: "2027-02-02" }), period, allowLate, BEFORE_DUE);
  addPreferred(amy, tuesdays({ date: "2027-01-19", repeatUntil: "2027-02-16" }), period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(entryDates(amy.preferred[1]), ["2027-02-09", "2027-02-16"]);
});

test("(needs mergeTimes) a new note on a covered day is kept, not lost", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addUnavailable(amy, { date: "2027-01-19", start: "09:00", end: "12:00", note: "dentist" }, period, allowLate, BEFORE_DUE);
  assert.strictEqual(amy.unavailable[1].note, "dentist");
});

// Plans and saves in one go, like pressing the button and then Confirm. Returns the plan.
function save(who, kind, entries, replacing, settings, today) {
  const plan = planAvailability(who, kind, entries, replacing, period, settings, today);
  applyPlan(who, plan);
  return plan;
}

test("a plan skips closed days in a range and says which", () => {
  const amy = person();
  const days = ["2027-01-23", "2027-01-24", "2027-01-25"].map(allDay); // the period ends Jan 24
  const { skipped, changes } = save(amy, "unavailable", days, null, closeLate, AFTER_DUE);
  assert.deepStrictEqual(skipped, ["2027-01-23", "2027-01-24"]);
  assert.deepStrictEqual(changes.map((c) => c.dates), [["2027-01-25"]]);
  assert.deepStrictEqual(amy.unavailable.map((u) => u.date), ["2027-01-25"]);
  assert.throws(() => save(amy, "preferred", [allDay("2027-01-20")], null, closeLate, AFTER_DUE), /closed/);
});

test("a plan throws if one entry is wrong, and changes nothing", () => {
  const amy = person();
  const days = [allDay("2027-01-25"), allDay("2026-12-01")];
  assert.throws(() => save(amy, "preferred", days, null, allowLate, BEFORE_DUE), /past date/);
  assert.deepStrictEqual(amy, person());
});

test("editing swaps an entry, and changes nothing if the new one is wrong", () => {
  const amy = person({ unavailable: [allDay("2027-01-15")] });
  const old = { kind: "unavailable", entry: allDay("2027-01-15") };
  assert.throws(() => save(amy, "preferred", [allDay("2028-06-01")], old, allowLate, BEFORE_DUE), /year ahead/);
  assert.deepStrictEqual(amy, person({ unavailable: [allDay("2027-01-15")] }));
  save(amy, "preferred", [allDay("2027-01-16")], old, allowLate, BEFORE_DUE);
  assert.strictEqual(amy.unavailable.length, 0);
  assert.strictEqual(amy.preferred[0].date, "2027-01-16");
});

test("confirmAvailability records the period, the day and whether it was late", () => {
  const amy = person();
  confirmAvailability(amy, period, allowLate, BEFORE_DUE);
  confirmAvailability(amy, period, allowLate, AFTER_DUE); // again: the first one counts
  assert.deepStrictEqual(amy.confirmations, [{ periodStart: "2027-01-11", confirmedOn: BEFORE_DUE, late: false }]);
  const ben = person();
  confirmAvailability(ben, period, closeLate, "2027-01-04"); // on the due date is on time
  assert.strictEqual(ben.confirmations[0].late, false);
  const eli = person();
  confirmAvailability(eli, period, closeLate, AFTER_DUE);
  assert.strictEqual(eli.confirmations[0].late, true);
});

test("(needs mergeTimes) addPreferred adds, marks late and skips doubles", () => {
  const amy = { name: "Amy", roles: ["kitchen"], unavailable: [] }; // no preferred list yet
  addPreferred(amy, allDay("2027-01-15"), period, allowLate, AFTER_DUE);
  addPreferred(amy, allDay("2027-01-15"), period, allowLate, AFTER_DUE);
  assert.deepStrictEqual(amy.preferred, [{ ...allDay("2027-01-15"), late: true, repeatUntil: null, note: "", skipDates: [] }]);
});

test("addPreferred uses the same checks as unavailable", () => {
  const amy = person();
  assert.throws(() => addPreferred(amy, allDay(""), period, allowLate, BEFORE_DUE), /Pick a date/);
  assert.throws(() => addPreferred(amy, allDay("2026-12-20"), period, allowLate, BEFORE_DUE), /past date/);
  assert.throws(() => addPreferred(amy, { date: "2027-01-15", start: "12:00", end: "09:00" }, period, allowLate, BEFORE_DUE), /End time/);
  assert.throws(() => addPreferred(amy, allDay("2027-01-15"), period, closeLate, AFTER_DUE), /closed/);
  assert.strictEqual(amy.preferred.length, 0);
});

test("removePreferred takes out the matching entry, unless closed", () => {
  const amy = person({ preferred: [tuesdays(), tuesdays({ repeatUntil: null })] });
  assert.throws(() => removePreferred(amy, tuesdays({ repeatUntil: null }), period, closeLate, AFTER_DUE), /closed/);
  removePreferred(amy, tuesdays(), period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(amy.preferred, [tuesdays({ repeatUntil: null })]);
  assert.throws(() => removePreferred(amy, allDay("2027-02-02"), period, allowLate, BEFORE_DUE), /isn't marked/);
});

test("a preferred time never blocks a claim or shows a warning", () => {
  const amy = person({ preferred: [allDay("2027-01-12")] });
  const open = { id: 9, date: "2027-01-12", start: "10:30", end: "15:30", role: "kitchen", assignedTo: null, status: "open" };
  assert.strictEqual(isUnavailableFor(amy, open), false);
  assert.deepStrictEqual(shiftWarnings({ ...open, assignedTo: ["Amy"] }, [], [amy], null), []);
  claimShift(open, "Amy", [amy]);
  assert.strictEqual(open.claimedBy, "Amy");
});

test("sortedPeople copes with people who have no lists, and with no dates", () => {
  const rows = sortedPeople([{ name: "Zed" }, { name: "Amy" }], ["2027-01-12"], "", "");
  assert.deepStrictEqual(rows.map((row) => row.person.name), ["Amy", "Zed"]);
  assert.strictEqual(sortedPeople([{ name: "Zed" }], [], "", "")[0].preference, "none");
});

// ----- The rules the availability pages are built on -----

// 1. entryCoversDate

test("entryCoversDate: a one-day entry covers only its own day", () => {
  assert.strictEqual(entryCoversDate(allDay("2027-01-12"), "2027-01-12"), true);
  assert.strictEqual(entryCoversDate(allDay("2027-01-12"), "2027-01-19"), false);
});

test("entryCoversDate: a repeat covers the same weekday, first to last date", () => {
  for (const date of ["2027-01-12", "2027-01-19", "2027-03-30"]) {
    assert.strictEqual(entryCoversDate(tuesdays(), date), true, date);
  }
});

test("entryCoversDate: a repeat skips other weekdays, and dates before or after it", () => {
  for (const date of ["2027-01-05", "2027-01-20", "2027-04-06"]) {
    assert.strictEqual(entryCoversDate(tuesdays(), date), false, date);
  }
});

test("entryCoversDate: a repeat leaves out its skipDates", () => {
  const entry = tuesdays({ skipDates: ["2027-01-19"] });
  assert.strictEqual(entryCoversDate(entry, "2027-01-19"), false);
  assert.strictEqual(entryCoversDate(entry, "2027-01-26"), true);
});

test("entryCoversDate makes repeats count in isUnavailableFor and in warnings", () => {
  const ben = person({ name: "Ben", unavailable: [tuesdays()] });
  const details = { date: "2027-01-19", start: "10:30", end: "15:30", role: "kitchen", assignedTo: ["Ben"] };
  assert.strictEqual(isUnavailableFor(ben, details), true);
  assert.deepStrictEqual(shiftWarnings(details, [], [ben], null), ["Ben is unavailable 09:00–12:00 on 2027-01-19"]);
});

// 2. entriesOverlap (needs entryCoversDate)

test("entriesOverlap: same day, times that overlap or only touch", () => {
  const morning = { date: "2027-01-13", start: "09:00", end: "12:00" };
  assert.strictEqual(entriesOverlap(morning, { date: "2027-01-13", start: "11:00", end: "13:00" }), true);
  assert.strictEqual(entriesOverlap(morning, { date: "2027-01-13", start: "12:00", end: "15:00" }), false);
  assert.strictEqual(entriesOverlap(morning, { date: "2027-01-14", start: "09:00", end: "12:00" }), false);
});

test("entriesOverlap: a whole day overlaps any time that day", () => {
  const morning = { date: "2027-01-13", start: "09:00", end: "12:00" };
  assert.strictEqual(entriesOverlap(allDay("2027-01-13"), morning), true);
  assert.strictEqual(entriesOverlap(morning, allDay("2027-01-13")), true);
  assert.strictEqual(entriesOverlap(allDay("2027-01-13"), allDay("2027-01-13")), true);
});

test("entriesOverlap: a repeat and a single day, either way round", () => {
  assert.strictEqual(entriesOverlap(tuesdays(), allDay("2027-01-19")), true);
  assert.strictEqual(entriesOverlap(allDay("2027-01-19"), tuesdays()), true);
  assert.strictEqual(entriesOverlap(allDay("2027-01-20"), tuesdays()), false);
});

test("entriesOverlap: two repeats", () => {
  assert.strictEqual(entriesOverlap(tuesdays(), tuesdays({ date: "2027-02-02" })), true);
  assert.strictEqual(entriesOverlap(tuesdays(), tuesdays({ date: "2027-01-13" })), false); // Wednesdays
});

test("(needs subtractTime) a time is never both unavailable and preferred: the newest wins", () => {
  const amy = person({ preferred: [allDay("2027-01-19")] });
  addUnavailable(amy, { ...tuesdays(), start: null, end: null }, period, allowLate, BEFORE_DUE);
  assert.strictEqual(amy.preferred.length, 0);
  const ben = person({ unavailable: [tuesdays()] });
  addPreferred(ben, allDay("2027-01-26"), period, allowLate, BEFORE_DUE);
  assert.strictEqual(preferenceFor(ben, allDay("2027-01-26")), "preferred");
  assert.strictEqual(preferenceFor(ben, allDay("2027-01-19")), "off");
});

// 3. preferenceFor (needs entriesOverlap)

const tuesdayShift = { date: "2027-01-12", start: "10:30", end: "15:30" };

test("preferenceFor: off, preferred or none", () => {
  assert.strictEqual(preferenceFor(person({ unavailable: [tuesdays()] }), tuesdayShift), "off");
  assert.strictEqual(preferenceFor(person({ preferred: [tuesdays()] }), tuesdayShift), "preferred");
  assert.strictEqual(preferenceFor(person(), tuesdayShift), "none");
});

test("preferenceFor: off wins when both overlap", () => {
  const both = person({ unavailable: [tuesdays()], preferred: [tuesdays({ start: "13:00", end: "16:00" })] });
  assert.strictEqual(preferenceFor(both, tuesdayShift), "off");
});

test("preferenceFor: times that don't overlap the shift don't count", () => {
  const amy = person({ unavailable: [tuesdays()] });
  assert.strictEqual(preferenceFor(amy, { date: "2027-01-12", start: "12:00", end: "15:00" }), "none");
  assert.strictEqual(preferenceFor(amy, allDay("2027-01-12")), "off"); // asking about the whole day
});

test("preferenceFor: someone with no lists yet", () => {
  assert.strictEqual(preferenceFor({ name: "Zed", roles: [] }, tuesdayShift), "none");
});

test("preferenceFor sorts the dropdowns: preferred, none, off", () => {
  const people = [
    person({ name: "Ben", unavailable: [tuesdays()] }), person({ name: "Eli" }),
    person({ name: "Dev", preferred: [allDay("2027-01-12")] }), person({ name: "Amy" }),
  ];
  const oneDay = sortedPeople(people, ["2027-01-12"], "10:30", "15:30");
  assert.deepStrictEqual(oneDay.map((row) => row.person.name), ["Dev", "Amy", "Eli", "Ben"]);
  const twoDays = sortedPeople(people, ["2027-01-12", "2027-01-13"], "10:30", "15:30");
  assert.strictEqual(twoDays[3].preference, "off");
  assert.strictEqual(twoDays[3].offDays, 1);
  assert.strictEqual(twoDays[0].preferredDays, 1);
});

// 4. splitDates

// Every Tuesday from Dec 29 to Feb 2. The period is Jan 11-24, so Jan 12 and 19 can close.
function longRepeat() {
  return tuesdays({ date: "2026-12-29", repeatUntil: "2027-02-02" });
}

test("splitDates sorts a repeat's dates into past, closed and open", () => {
  assert.deepStrictEqual(splitDates(longRepeat(), period, closeLate, "2027-01-08"), {
    past: ["2026-12-29", "2027-01-05"],
    closed: ["2027-01-12", "2027-01-19"],
    open: ["2027-01-26", "2027-02-02"],
  });
});

test("splitDates: nothing is closed while late changes are allowed, and today is open", () => {
  assert.deepStrictEqual(splitDates(longRepeat(), period, allowLate, "2027-01-05"), {
    past: ["2026-12-29"], closed: [], open: ["2027-01-05", "2027-01-12", "2027-01-19", "2027-01-26", "2027-02-02"],
  });
});

test("splitDates: a past date is past, even inside a closed period", () => {
  assert.deepStrictEqual(splitDates(allDay("2027-01-12"), period, closeLate, "2027-01-20"), { past: ["2027-01-12"], closed: [], open: [] });
});

test("splitDates lets a repeat skip closed dates when it's added", () => {
  const amy = person();
  const skipped = addUnavailable(amy, tuesdays(), period, closeLate, AFTER_DUE);
  assert.deepStrictEqual(skipped, ["2027-01-12", "2027-01-19"]);
  assert.strictEqual(amy.unavailable[0].date, "2027-01-26");
  assert.strictEqual(amy.unavailable[0].repeatUntil, "2027-03-30");
});

test("splitDates makes removing a repeat keep its past dates as history", () => {
  const amy = person({ unavailable: [tuesdays()], preferred: [tuesdays()] });
  removeUnavailable(amy, tuesdays(), period, closeLate, "2027-02-10"); // the period is over: nothing is closed
  removePreferred(amy, tuesdays(), period, closeLate, "2027-02-10");
  for (const list of [amy.unavailable, amy.preferred]) {
    assert.strictEqual(list[0].date, "2027-01-12");
    assert.strictEqual(list[0].repeatUntil, "2027-02-09");
  }
});

test("splitDates makes removing a repeat keep and report closed dates", () => {
  const amy = person({ unavailable: [longRepeat()] });
  const skipped = removeUnavailable(amy, longRepeat(), period, closeLate, "2027-01-05"); // Jan 5 itself is open
  assert.deepStrictEqual(skipped, ["2027-01-12", "2027-01-19"]);
  assert.deepStrictEqual(entryDates(amy.unavailable[0]), ["2026-12-29", "2027-01-12", "2027-01-19"]);
});

test("splitDates stops a past day being removed", () => {
  const amy = person({ unavailable: [allDay("2027-01-12")] });
  assert.throws(() => removeUnavailable(amy, allDay("2027-01-12"), period, allowLate, "2027-01-20"), /past date/);
  assert.strictEqual(amy.unavailable.length, 1);
});

test("splitDates makes editing a repeat change only today onward", () => {
  const amy = person({ unavailable: [tuesdays()] });
  const changed = tuesdays({ date: "2027-02-16", start: "13:00", end: "15:00" });
  save(amy, "unavailable", [changed], { kind: "unavailable", entry: tuesdays() }, allowLate, "2027-02-10");
  assert.strictEqual(amy.unavailable.length, 2);
  assert.strictEqual(amy.unavailable[0].repeatUntil, "2027-02-09"); // the old times, as history
  assert.strictEqual(amy.unavailable[0].start, "09:00");
  assert.strictEqual(amy.unavailable[1].start, "13:00");
});

// 5. confirmationStatus

test("confirmationStatus: missing, confirmed or late", () => {
  const amy = person();
  assert.strictEqual(confirmationStatus(amy, period), "missing"); // no confirmations list yet
  confirmAvailability(amy, period, allowLate, BEFORE_DUE);
  assert.strictEqual(confirmationStatus(amy, period), "confirmed");
  const eli = person();
  confirmAvailability(eli, period, allowLate, AFTER_DUE);
  assert.strictEqual(confirmationStatus(eli, period), "late");
});

test("confirmationStatus: confirming one period doesn't confirm the next", () => {
  const amy = person();
  confirmAvailability(amy, period, allowLate, BEFORE_DUE);
  assert.strictEqual(confirmationStatus(amy, { start: "2027-01-25", days: 14 }), "missing");
});

// ===== Trim, split and merge =====

// A time range, to keep the tests short: t("13:00", "17:00").
function t(start, end) {
  return { start, end };
}

test("realTimes and tidyTimes turn a whole day into real times and back", () => {
  assert.deepStrictEqual(realTimes(allDay("2027-01-12")), t("00:00", "23:59"));
  assert.deepStrictEqual(realTimes({ date: "2027-01-12", start: "09:00", end: "12:00" }), t("09:00", "12:00"));
  assert.deepStrictEqual(tidyTimes(t("00:00", "23:59")), t(null, null));
  assert.deepStrictEqual(tidyTimes(t("00:00", "13:00")), t("00:00", "13:00"));
});

test("joinNotes keeps both notes, each once", () => {
  assert.strictEqual(joinNotes("Class", "Dentist"), "Class; Dentist");
  assert.strictEqual(joinNotes("Class", "Class"), "Class");
  assert.strictEqual(joinNotes("Class", ""), "Class");
  assert.strictEqual(joinNotes(undefined, "Class"), "Class");
  assert.strictEqual(joinNotes("Class; Dentist", "Dentist"), "Class; Dentist");
});

// ----- YOUR TURN: these FAIL until you write subtractTime and mergeTimes in js/shifts.js -----

test("subtractTime (yours): cuts off the start", () => {
  assert.deepStrictEqual(subtractTime(t("13:00", "17:00"), t("11:00", "14:00")), [t("14:00", "17:00")]);
});

test("subtractTime (yours): cuts off the end", () => {
  assert.deepStrictEqual(subtractTime(t("13:00", "17:00"), t("16:00", "18:00")), [t("13:00", "16:00")]);
});

test("subtractTime (yours): a cut in the middle leaves two pieces", () => {
  assert.deepStrictEqual(subtractTime(t("09:00", "17:00"), t("12:00", "13:00")), [t("09:00", "12:00"), t("13:00", "17:00")]);
});

test("subtractTime (yours): nothing is left if the cut covers it", () => {
  assert.deepStrictEqual(subtractTime(t("13:00", "17:00"), t("13:00", "17:00")), []);
  assert.deepStrictEqual(subtractTime(t("13:00", "17:00"), t("09:00", "18:00")), []);
});

test("subtractTime (yours): a cut that only touches changes nothing", () => {
  assert.deepStrictEqual(subtractTime(t("13:00", "17:00"), t("17:00", "18:00")), [t("13:00", "17:00")]);
  assert.deepStrictEqual(subtractTime(t("13:00", "17:00"), t("12:00", "13:00")), [t("13:00", "17:00")]);
});

test("mergeTimes (yours): overlapping times, either way round", () => {
  assert.deepStrictEqual(mergeTimes(t("13:00", "17:00"), t("15:00", "18:00")), t("13:00", "18:00"));
  assert.deepStrictEqual(mergeTimes(t("15:00", "18:00"), t("13:00", "17:00")), t("13:00", "18:00"));
});

test("mergeTimes (yours): times that touch", () => {
  assert.deepStrictEqual(mergeTimes(t("13:00", "15:00"), t("15:00", "17:00")), t("13:00", "17:00"));
  assert.deepStrictEqual(mergeTimes(t("15:00", "17:00"), t("13:00", "15:00")), t("13:00", "17:00"));
});

test("mergeTimes (yours): one time inside the other", () => {
  assert.deepStrictEqual(mergeTimes(t("09:00", "17:00"), t("12:00", "13:00")), t("09:00", "17:00"));
  assert.deepStrictEqual(mergeTimes(t("12:00", "13:00"), t("09:00", "17:00")), t("09:00", "17:00"));
});

test("mergeTimes (yours): null when there's a gap between them", () => {
  assert.strictEqual(mergeTimes(t("09:00", "10:00"), t("11:00", "12:00")), null);
  assert.strictEqual(mergeTimes(t("11:00", "12:00"), t("09:00", "10:00")), null);
});

// ===== Adding a time over older ones (these need your subtractTime or mergeTimes) =====
// The rules: an older entry of the OTHER type is trimmed or split, and one of the SAME type is
// joined with the new one. On a repeat, only the affected weeks change.

// Shorthand for adding, before the due date unless settings and today say otherwise.
function addOff(who, entry, settings = allowLate, today = BEFORE_DUE) {
  return addUnavailable(who, entry, period, settings, today);
}
function addPref(who, entry, settings = allowLate, today = BEFORE_DUE) {
  return addPreferred(who, entry, period, settings, today);
}
// One day with a time: day("2027-01-12", "13:00", "17:00").
function day(date, start, end, changes) {
  return { date, start, end, late: false, repeatUntil: null, note: "", skipDates: [], ...changes };
}
// A list's times on one day, in order: ["09:00-11:00", "13:00-17:00"], or ["all day"].
function timesOn(list, date) {
  return list.filter((e) => entryCoversDate(e, date)).map((e) => (e.start === null ? "all day" : `${e.start}-${e.end}`)).sort();
}
const TUE = "2027-01-12";
const JAN19 = "2027-01-19";
const TUESDAYS = entryDates(tuesdays()); // the 12 dates, Jan 12 to Mar 30

// ----- The other type: trim and split -----

test("(needs subtractTime) preferred 11-2 trims unavailable 1-5 to 2-5", () => {
  const amy = person({ unavailable: [day(TUE, "13:00", "17:00")] });
  addPref(amy, day(TUE, "11:00", "14:00"));
  assert.deepStrictEqual(timesOn(amy.preferred, TUE), ["11:00-14:00"]);
  assert.deepStrictEqual(timesOn(amy.unavailable, TUE), ["14:00-17:00"]);
});

test("(needs subtractTime) unavailable trims preferred the same way", () => {
  const amy = person({ preferred: [day(TUE, "13:00", "17:00")] });
  addOff(amy, day(TUE, "11:00", "14:00"));
  assert.deepStrictEqual(timesOn(amy.unavailable, TUE), ["11:00-14:00"]);
  assert.deepStrictEqual(timesOn(amy.preferred, TUE), ["14:00-17:00"]);
});

test("(needs subtractTime) a new time in the middle splits the old one, which keeps its note and Late", () => {
  const amy = person({ unavailable: [day(TUE, "09:00", "17:00", { note: "Class", late: true })] });
  addPref(amy, day(TUE, "12:00", "13:00"));
  assert.deepStrictEqual(amy.unavailable, [
    day(TUE, "09:00", "12:00", { note: "Class", late: true }),
    day(TUE, "13:00", "17:00", { note: "Class", late: true }),
  ]);
});

test("times that only touch the other type aren't trimmed", () => {
  const amy = person({ preferred: [day(TUE, "13:00", "17:00")] });
  addOff(amy, day(TUE, "17:00", "18:00"));
  assert.deepStrictEqual(amy.preferred, [day(TUE, "13:00", "17:00")]);
});

test("(needs subtractTime) a whole day replaces everything of the other type that day", () => {
  const amy = person({ unavailable: [day(TUE, "09:00", "10:00"), day(TUE, "13:00", "17:00"), day("2027-01-13", "09:00", "10:00")] });
  addPref(amy, allDay(TUE));
  assert.deepStrictEqual(amy.unavailable, [day("2027-01-13", "09:00", "10:00")]);
  assert.deepStrictEqual(timesOn(amy.preferred, TUE), ["all day"]);
});

test("(needs both) cutting a whole day leaves before and after, and filling the gap makes it whole again", () => {
  const amy = person({ preferred: [allDay(TUE)] });
  addOff(amy, day(TUE, "13:00", "17:00"));
  assert.deepStrictEqual(timesOn(amy.preferred, TUE), ["00:00-13:00", "17:00-23:59"]);
  removeUnavailable(amy, day(TUE, "13:00", "17:00"), period, allowLate, BEFORE_DUE);
  addPref(amy, day(TUE, "13:00", "17:00"));
  assert.strictEqual(amy.preferred.length, 1);
  assert.deepStrictEqual(timesOn(amy.preferred, TUE), ["all day"]);
});

// ----- The same type: merge -----

test("(needs mergeTimes) unavailable 1-5 plus 3-6 is one entry, 1-6", () => {
  const amy = person({ unavailable: [day(TUE, "13:00", "17:00")] });
  addOff(amy, day(TUE, "15:00", "18:00"));
  assert.deepStrictEqual(amy.unavailable, [day(TUE, "13:00", "18:00")]);
});

test("(needs mergeTimes) a time touching one entry on each side joins all three", () => {
  const amy = person({ preferred: [day(TUE, "13:00", "15:00"), day(TUE, "17:00", "19:00")] });
  addPref(amy, day(TUE, "15:00", "17:00"));
  assert.deepStrictEqual(amy.preferred, [day(TUE, "13:00", "19:00")]);
});

test("(needs mergeTimes) times with a gap stay separate", () => {
  const amy = person({ unavailable: [day(TUE, "09:00", "10:00")] });
  addOff(amy, day(TUE, "11:00", "12:00"));
  assert.deepStrictEqual(timesOn(amy.unavailable, TUE), ["09:00-10:00", "11:00-12:00"]);
});

test("(needs mergeTimes) a whole day takes in shorter times of the same type", () => {
  const amy = person({ unavailable: [day(TUE, "13:00", "17:00")] });
  addOff(amy, allDay(TUE));
  assert.deepStrictEqual(amy.unavailable, [day(TUE, null, null)]);
});

test("(needs mergeTimes) a time that's already covered changes nothing", () => {
  const amy = person({ unavailable: [day(TUE, "09:00", "12:00", { note: "Class" })] });
  addOff(amy, day(TUE, "10:00", "11:00"));
  assert.deepStrictEqual(amy.unavailable, [day(TUE, "09:00", "12:00", { note: "Class" })]);
});

test("(needs mergeTimes) merging keeps both notes, but the exact same time replaces its note", () => {
  const amy = person({ unavailable: [day(TUE, "13:00", "17:00", { note: "Class" })] });
  addOff(amy, day(TUE, "15:00", "18:00", { note: "Dentist" }));
  assert.deepStrictEqual(amy.unavailable, [day(TUE, "13:00", "18:00", { note: "Class; Dentist" })]);
  addOff(amy, day(TUE, "13:00", "18:00", { note: "Trip" }));
  addOff(amy, day(TUE, "13:00", "18:00")); // no note: keeps the last one
  assert.deepStrictEqual(amy.unavailable, [day(TUE, "13:00", "18:00", { note: "Trip" })]);
});

test("(needs mergeTimes) a merged entry is Late if the new part is late", () => {
  const amy = person({ unavailable: [day(TUE, "13:00", "17:00")] });
  addOff(amy, day(TUE, "15:00", "18:00"), allowLate, AFTER_DUE);
  assert.strictEqual(amy.unavailable[0].late, true);
});

// ----- Repeats: only some dates affected -----

test("(needs subtractTime) one week of a repeat: skipped in the repeat, and what's left is a one-day entry", () => {
  const amy = person({ unavailable: [tuesdays({ note: "Class" })] });
  addPref(amy, day(JAN19, "11:00", "14:00"));
  assert.deepStrictEqual(amy.unavailable, [
    tuesdays({ note: "Class", skipDates: [JAN19] }),
    day(JAN19, "09:00", "11:00", { note: "Class" }),
  ]);
});

test("(needs subtractTime) the first or last week of a repeat really leaves the repeat", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addPref(amy, day(TUE, "11:00", "14:00"));
  addPref(amy, day("2027-03-30", "11:00", "14:00"));
  assert.deepStrictEqual(timesOn(amy.unavailable, TUE), ["09:00-11:00"]);
  assert.deepStrictEqual(timesOn(amy.unavailable, "2027-03-30"), ["09:00-11:00"]);
  const repeat = amy.unavailable.find((e) => e.repeatUntil);
  assert.deepStrictEqual(entryDates(repeat), TUESDAYS.slice(1, -1));
});

test("(needs subtractTime) a whole day of the other type just skips that week", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addPref(amy, allDay(JAN19));
  assert.deepStrictEqual(amy.unavailable, [tuesdays({ skipDates: [JAN19] })]);
});

test("(needs mergeTimes) the same type on one week of a repeat: skipped, and joined as a one-day entry", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addOff(amy, day(JAN19, "11:00", "14:00"));
  assert.deepStrictEqual(amy.unavailable, [tuesdays({ skipDates: [JAN19] }), day(JAN19, "09:00", "14:00")]);
});

test("a week the repeat already skips isn't affected", () => {
  const amy = person({ unavailable: [tuesdays({ skipDates: [JAN19] })] });
  addPref(amy, day(JAN19, "09:00", "12:00"));
  addOff(amy, day("2027-01-20", "09:00", "12:00")); // a Wednesday
  assert.deepStrictEqual(amy.unavailable[0], tuesdays({ skipDates: [JAN19] }));
  assert.deepStrictEqual(timesOn(amy.preferred, JAN19), ["09:00-12:00"]);
});

test("(needs subtractTime) a shorter repeat of the other type: one-day entries for its weeks", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addPref(amy, tuesdays({ start: "11:00", end: "14:00", repeatUntil: "2027-02-02" }));
  const repeat = amy.unavailable.find((e) => e.repeatUntil);
  assert.deepStrictEqual(entryDates(repeat), TUESDAYS.slice(4)); // from Feb 9
  const oneDay = amy.unavailable.filter((e) => !e.repeatUntil);
  assert.deepStrictEqual(oneDay, TUESDAYS.slice(0, 4).map((date) => day(date, "09:00", "11:00")));
});

test("(needs mergeTimes) a new repeat over a one-day entry skips that week and joins it", () => {
  const amy = person({ unavailable: [day(JAN19, "11:00", "14:00", { note: "Dentist" })] });
  addOff(amy, tuesdays({ note: "Class" }));
  assert.strictEqual(amy.unavailable.length, 2);
  assert.deepStrictEqual(timesOn(amy.unavailable, JAN19), ["09:00-14:00"]);
  assert.strictEqual(amy.unavailable.find((e) => !e.repeatUntil).note, "Dentist; Class");
  assert.deepStrictEqual(amy.unavailable.find((e) => e.repeatUntil).skipDates, [JAN19]);
});

// ----- Repeats: every date affected -----

test("(needs subtractTime) a repeat over every date trims the old repeat itself", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addPref(amy, tuesdays({ start: "11:00", end: "14:00" }));
  assert.deepStrictEqual(amy.unavailable, [tuesdays({ end: "11:00", skipDates: [] })]);
  assert.deepStrictEqual(amy.preferred.map(entryDates), [TUESDAYS]);
});

test("(needs subtractTime) trimming a repeat on every date keeps its skipDates", () => {
  const amy = person({ unavailable: [tuesdays({ skipDates: ["2027-02-02"] })] });
  addPref(amy, tuesdays({ start: "11:00", end: "14:00" }));
  assert.deepStrictEqual(amy.unavailable, [tuesdays({ end: "11:00", skipDates: ["2027-02-02"] })]);
});

test("(needs subtractTime) a repeat in the middle splits the old repeat into two repeats", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addPref(amy, tuesdays({ start: "10:00", end: "11:00" }));
  assert.deepStrictEqual(amy.unavailable, [
    tuesdays({ end: "10:00", skipDates: [] }), tuesdays({ start: "11:00", skipDates: [] }),
  ]);
});

test("(needs mergeTimes) two repeats on the same dates become one", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addOff(amy, tuesdays({ start: "11:00", end: "14:00" }));
  assert.deepStrictEqual(amy.unavailable, [tuesdays({ end: "14:00", skipDates: [] })]);
});

test("(needs mergeTimes) a longer repeat: the old repeat grows, and the rest is its own repeat", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addOff(amy, tuesdays({ start: "11:00", end: "14:00", repeatUntil: "2027-04-13" }));
  assert.strictEqual(amy.unavailable.length, 2);
  const grown = amy.unavailable.find((e) => e.start === "09:00");
  const rest = amy.unavailable.find((e) => e.start === "11:00");
  assert.strictEqual(grown.end, "14:00");
  assert.deepStrictEqual(entryDates(grown), TUESDAYS);
  assert.deepStrictEqual(entryDates(rest), ["2027-04-06", "2027-04-13"]);
});

test("(needs mergeTimes) a shorter repeat of the same type: one joined repeat, and the old one has the rest", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addOff(amy, tuesdays({ start: "11:00", end: "14:00", repeatUntil: "2027-02-02" }));
  assert.strictEqual(amy.unavailable.length, 2);
  assert.deepStrictEqual(entryDates(amy.unavailable.find((e) => e.end === "14:00")), TUESDAYS.slice(0, 4));
  assert.deepStrictEqual(entryDates(amy.unavailable.find((e) => e.end === "12:00")), TUESDAYS.slice(4));
});

test("a repeat on another weekday changes nothing", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addOff(amy, tuesdays({ date: "2027-01-13", repeatUntil: "2027-03-31" }));
  addPref(amy, tuesdays({ date: "2027-01-14", repeatUntil: "2027-04-01" }));
  assert.deepStrictEqual(amy.unavailable[0], tuesdays());
  assert.strictEqual(amy.unavailable.length, 2);
});

// ----- Past and closed dates -----

test("(needs subtractTime) past and closed weeks keep the old time; the rest is trimmed as a repeat", () => {
  const amy = person({ unavailable: [longRepeat()] }); // Tuesdays, Dec 29 to Feb 2
  const skipped = addPref(amy, tuesdays({ start: "11:00", end: "14:00", repeatUntil: "2027-02-02" }), closeLate, AFTER_DUE);
  assert.deepStrictEqual(skipped, [TUE, JAN19]);
  assert.strictEqual(amy.unavailable.length, 2);
  const [old, trimmed] = amy.unavailable;
  assert.strictEqual(old.end, "12:00");
  assert.deepStrictEqual(entryDates(old), ["2026-12-29", "2027-01-05", TUE, JAN19]);
  assert.strictEqual(trimmed.end, "11:00");
  assert.deepStrictEqual(entryDates(trimmed), ["2027-01-26", "2027-02-02"]);
  assert.deepStrictEqual(entryDates(amy.preferred[0]), ["2027-01-26", "2027-02-02"]);
});

test("(needs mergeTimes) merging leaves past and closed weeks alone too", () => {
  const amy = person({ unavailable: [longRepeat()] });
  addOff(amy, tuesdays({ start: "11:00", end: "14:00", repeatUntil: "2027-02-02" }), closeLate, AFTER_DUE);
  for (const date of ["2026-12-29", "2027-01-05", TUE, JAN19]) {
    assert.deepStrictEqual(timesOn(amy.unavailable, date), ["09:00-12:00"], date);
  }
  assert.deepStrictEqual(timesOn(amy.unavailable, "2027-01-26"), ["09:00-14:00"]);
  assert.strictEqual(amy.unavailable.length, 2);
});

test("(needs subtractTime) a repeat that has started keeps its history", () => {
  const amy = person({ unavailable: [tuesdays()] });
  addPref(amy, tuesdays({ date: "2027-02-16", start: "11:00", end: "14:00" }), allowLate, "2027-02-10");
  const [old, trimmed] = amy.unavailable;
  assert.strictEqual(old.end, "12:00");
  assert.strictEqual(old.repeatUntil, "2027-02-09");
  assert.strictEqual(trimmed.date, "2027-02-16");
  assert.strictEqual(trimmed.end, "11:00");
});

test("a closed day can't be trimmed", () => {
  const amy = person({ unavailable: [day(TUE, "13:00", "17:00")] });
  assert.throws(() => addPref(amy, day(TUE, "11:00", "14:00"), closeLate, AFTER_DUE), /closed/);
  assert.deepStrictEqual(amy.unavailable, [day(TUE, "13:00", "17:00")]);
});

// ----- Safety -----

test("adding works for someone with no lists, and entries with missing fields", () => {
  const zed = { name: "Zed", roles: [] };
  addPref(zed, allDay(TUE));
  addOff(zed, allDay("2027-01-13"));
  assert.deepStrictEqual(zed.preferred, [day(TUE, null, null)]);
  assert.deepStrictEqual(zed.unavailable, [day("2027-01-13", null, null)]);
});

test("(needs both) adding never changes the old entry objects or lists", () => {
  const off = [tuesdays()];
  const pref = [day(JAN19, "13:00", "17:00")];
  const amy = person({ unavailable: off, preferred: pref });
  addPref(amy, day(JAN19, "11:00", "14:00"));
  assert.deepStrictEqual(off, [tuesdays()]);
  assert.deepStrictEqual(pref, [day(JAN19, "13:00", "17:00")]);
  assert.deepStrictEqual(timesOn(amy.preferred, JAN19), ["11:00-17:00"]);
});

// ===== The plan behind the preview =====

test("(needs subtractTime) planning changes nothing; applyPlan saves exactly the plan", () => {
  const start = () => person({ unavailable: [day(TUE, "13:00", "17:00")], preferred: [tuesdays()] });
  const amy = start();
  planAvailability(amy, "preferred", [day("2027-01-14", "11:00", "14:00")], null, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(amy, start());
  const plan = planAvailability(amy, "unavailable", [day(JAN19, "11:00", "14:00")], { kind: "unavailable", entry: day(TUE, "13:00", "17:00") }, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(amy, start()); // still nothing: this is what "Go back" relies on
  applyPlan(amy, plan);
  assert.deepStrictEqual(amy.unavailable, plan.unavailable);
  assert.deepStrictEqual(amy.preferred, plan.preferred);
  assert.deepStrictEqual(timesOn(amy.preferred, JAN19), ["09:00-11:00"]);
});

test("(needs subtractTime) the plan lists the new time first, then what was trimmed", () => {
  const amy = person({ unavailable: [day(TUE, "13:00", "17:00")] });
  const { changes } = planAvailability(amy, "preferred", [day(TUE, "11:00", "14:00")], null, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(changes, [
    { kind: "preferred", dates: [TUE], from: [], to: [{ start: "11:00", end: "14:00", note: "", late: false }] },
    { kind: "unavailable", dates: [TUE],
      from: [{ start: "13:00", end: "17:00", note: "", late: false }],
      to: [{ start: "14:00", end: "17:00", note: "", late: false }] },
  ]);
});

test("(needs subtractTime) days that change the same way are one change", () => {
  const dates = ["2027-01-12", "2027-01-13", "2027-01-14"];
  const amy = person({ preferred: dates.map(allDay) });
  const { changes } = planAvailability(amy, "unavailable", dates.map(allDay), null, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(changes.map((c) => [c.kind, c.dates, c.from.length, c.to.length]),
    [["unavailable", dates, 0, 1], ["preferred", dates, 1, 0]]);
});

test("(needs subtractTime) several days on one repeat: all are trimmed, with no in-between steps shown", () => {
  const amy = person({ unavailable: [tuesdays()] });
  const dates = [TUE, JAN19, "2027-01-26"];
  const { changes } = save(amy, "preferred", dates.map((date) => day(date, "11:00", "14:00")), null, allowLate, BEFORE_DUE);
  assert.strictEqual(changes.length, 2);
  assert.deepStrictEqual(changes[1].dates, dates);
  assert.deepStrictEqual(changes[1].to.map((time) => time.end), ["11:00"]);
  for (const date of dates) {
    assert.deepStrictEqual(timesOn(amy.unavailable, date), ["09:00-11:00"]);
  }
  assert.deepStrictEqual(timesOn(amy.unavailable, "2027-02-02"), ["09:00-12:00"]);
});

test("(needs mergeTimes) nothing to change gives an empty list, but a new note counts", () => {
  const amy = person({ unavailable: [day(TUE, "09:00", "12:00")] });
  const plan = (entry) => planAvailability(amy, "unavailable", [entry], null, period, allowLate, BEFORE_DUE);
  assert.deepStrictEqual(plan(day(TUE, "10:00", "11:00")).changes, []);
  const { changes } = plan(day(TUE, "09:00", "12:00", { note: "Dentist" }));
  assert.strictEqual(changes.length, 1);
  assert.strictEqual(changes[0].from[0].note, "");
  assert.strictEqual(changes[0].to[0].note, "Dentist");
});

test("editing a time is one change, not a removal and an addition", () => {
  const amy = person({ unavailable: [day(TUE, "09:00", "12:00")] });
  const replacing = { kind: "unavailable", entry: day(TUE, "09:00", "12:00") };
  const { changes } = planAvailability(amy, "unavailable", [day(TUE, "10:00", "13:00")], replacing, period, allowLate, BEFORE_DUE);
  assert.strictEqual(changes.length, 1);
  assert.strictEqual(changes[0].from[0].start, "09:00");
  assert.strictEqual(changes[0].to[0].start, "10:00");
});

test("editing a repeat lists each closed date once and doesn't change it", () => {
  const amy = person({ unavailable: [longRepeat()] });
  const changed = tuesdays({ start: "13:00", end: "15:00", repeatUntil: "2027-02-02" });
  const { skipped, changes } = save(amy, "unavailable", [changed], { kind: "unavailable", entry: longRepeat() }, closeLate, AFTER_DUE);
  assert.deepStrictEqual(skipped, [TUE, JAN19]);
  assert.deepStrictEqual(changes.map((c) => c.dates), [["2027-01-26", "2027-02-02"]]);
  assert.deepStrictEqual(timesOn(amy.unavailable, TUE), ["09:00-12:00"]);
});

test("planning works for someone with no lists", () => {
  const zed = { name: "Zed", roles: [] };
  save(zed, "preferred", [allDay(TUE)], null, allowLate, BEFORE_DUE);
  assert.strictEqual(zed.preferred.length, 1);
  assert.deepStrictEqual(zed.unavailable, []);
});

// ===== Which shifts employees see, overlaps, and declining a claim =====

const somePeriods = [
  { start: "2026-12-28", days: 14, status: "published", publishedOn: "2026-12-20" }, // to Jan 10
  { start: "2027-01-11", days: 14, status: "draft", publishedOn: null },
];

function idsOf(list) {
  return list.map((s) => s.id);
}

test("visibleShifts keeps a published period's shifts, including its first and last day", () => {
  const list = [{ id: 1, date: "2026-12-28" }, { id: 2, date: "2027-01-03" }, { id: 3, date: "2027-01-10" }];
  assert.deepStrictEqual(idsOf(visibleShifts(list, somePeriods)), [1, 2, 3]);
});

test("visibleShifts hides draft dates and dates in no period", () => {
  const list = [{ id: 1, date: "2026-12-27" }, { id: 2, date: "2027-01-11" }, { id: 3, date: "2027-02-20" }];
  assert.deepStrictEqual(visibleShifts(list, somePeriods), []);
});

test("visibleShifts shows nothing when there are no periods", () => {
  assert.deepStrictEqual(visibleShifts([{ id: 1, date: "2026-12-28" }], []), []);
});

// Ben works 10:30-15:30 on Jan 12.
function bensShifts() {
  return [{ id: 1, date: "2027-01-12", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Ben", status: "scheduled" }];
}
function spotAt(start, end, changes) {
  return { id: 2, date: "2027-01-12", start, end, role: "kitchen", assignedTo: null, status: "open", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null, ...changes };
}

test("hasOverlap is true when the times overlap", () => {
  assert.strictEqual(hasOverlap("Ben", spotAt("15:00", "18:00"), bensShifts()), true);
});

test("hasOverlap is false when the times only touch", () => {
  assert.strictEqual(hasOverlap("Ben", spotAt("15:30", "18:00"), bensShifts()), false);
});

test("hasOverlap ignores other days, other people and the shift itself", () => {
  assert.strictEqual(hasOverlap("Ben", spotAt("10:30", "15:30", { date: "2027-01-13" }), bensShifts()), false);
  assert.strictEqual(hasOverlap("Amy", spotAt("10:30", "15:30"), bensShifts()), false);
  assert.strictEqual(hasOverlap("Ben", bensShifts()[0], bensShifts()), false);
});

test("claimShift refuses someone who already works then", () => {
  const people = [{ name: "Ben", roles: ["kitchen"], unavailable: [] }];
  const open = spotAt("15:00", "18:00");
  assert.throws(() => claimShift(open, "Ben", people, bensShifts()), /already work/);
  assert.strictEqual(open.status, "open");
  assert.strictEqual(open.claimedBy, null);
});

test("declineClaim goes back to offered when someone is still assigned", () => {
  const s = spotAt("10:30", "15:30", { assignedTo: "Eli", status: "pending", claimedBy: "Carla", dropReason: "Travel", droppedBy: "Eli" });
  declineClaim(s);
  assert.strictEqual(s.status, "offered");
  assert.strictEqual(s.assignedTo, "Eli");
  assert.strictEqual(s.claimedBy, null);
  assert.strictEqual(s.dropReason, "Travel");
  assert.strictEqual(s.droppedBy, "Eli");
});

test("declineClaim goes back to open when nobody is assigned", () => {
  const s = spotAt("10:30", "15:30", { status: "pending", claimedBy: "Amy", dropReason: "Sick", droppedBy: "Dev", dropWasEmergency: true });
  declineClaim(s);
  assert.strictEqual(s.status, "open");
  assert.strictEqual(s.claimedBy, null);
  assert.strictEqual(s.dropWasEmergency, true);
});

test("declineClaim refuses a shift nobody claimed", () => {
  assert.throws(() => declineClaim(bensShifts()[0]), /No claim to decline/);
});

test("closed and late dates are checked in every period on the list, not just the next one", () => {
  // Jan 11 is out already, and its availability was due Jan 4. The next period is Jan 25.
  const list = [{ start: "2027-01-11", days: 14, status: "published" }, { start: "2027-01-25", days: 14, status: "draft" }];
  const today = "2027-01-06";
  const off = { date: "2027-01-12", start: null, end: null };
  const dev = { name: "Dev", roles: ["kitchen"], unavailable: [], preferred: [] };
  assert.throws(() => addUnavailable(dev, off, list, { dueDaysBefore: 7, allowLateChanges: false }, today), /closed/);
  assert.deepStrictEqual(dev.unavailable, []);
  addUnavailable(dev, off, list, { dueDaysBefore: 7, allowLateChanges: true }, today);
  assert.strictEqual(dev.unavailable[0].late, true);
  addUnavailable(dev, { ...off, date: "2027-01-26" }, list, { dueDaysBefore: 7, allowLateChanges: false }, today);
  assert.strictEqual(dev.unavailable.find((u) => u.date === "2027-01-26").late, false); // not due yet
});

test("approveClaim refuses to double-book the claimer", () => {
  const s = spotAt("15:00", "18:00", { status: "pending", claimedBy: "Ben", droppedBy: "Amy" });
  assert.throws(() => approveClaim(s, bensShifts()), /Ben already works at that time/);
  assert.strictEqual(s.status, "pending");
  assert.strictEqual(s.claimedBy, "Ben");
});

// ----- YOUR TURN: these FAIL until you write canWork in js/shifts.js -----

const cook = (changes) => ({ name: "Ben", roles: ["kitchen"], unavailable: [], preferred: [], ...changes });
const offAt = (start, end) => ({ date: "2027-01-12", start, end, late: false, repeatUntil: null, note: "", skipDates: [] });

test("YOUR TURN (canWork): the right role and free is true", () => {
  assert.strictEqual(canWork(cook(), spotAt("10:30", "15:30"), []), true);
});

test("YOUR TURN (canWork): the wrong role is false", () => {
  assert.strictEqual(canWork(cook({ roles: ["cashier"] }), spotAt("10:30", "15:30"), []), false);
});

test("YOUR TURN (canWork): off all day is false", () => {
  assert.strictEqual(canWork(cook({ unavailable: [offAt(null, null)] }), spotAt("10:30", "15:30"), []), false);
});

test("YOUR TURN (canWork): off for part of the shift is false", () => {
  assert.strictEqual(canWork(cook({ unavailable: [offAt("15:00", "17:00")] }), spotAt("10:30", "15:30"), []), false);
});

test("YOUR TURN (canWork): off at another time that day is true", () => {
  assert.strictEqual(canWork(cook({ unavailable: [offAt("16:00", "18:00")] }), spotAt("10:30", "15:30"), []), true);
});

test("YOUR TURN (canWork): already working an overlapping shift is false", () => {
  assert.strictEqual(canWork(cook(), spotAt("15:00", "18:00"), bensShifts()), false);
});

test("YOUR TURN (canWork): a shift that only touches is true", () => {
  assert.strictEqual(canWork(cook(), spotAt("15:30", "18:00"), bensShifts()), true);
});

test("YOUR TURN (canWork): preferring the time makes no difference", () => {
  assert.strictEqual(canWork(cook({ preferred: [offAt(null, null)] }), spotAt("10:30", "15:30"), []), true);
  assert.strictEqual(canWork(cook({ roles: ["cashier"], preferred: [offAt(null, null)] }), spotAt("10:30", "15:30"), []), false);
});

// Availability's Month asks entriesOn about each day it draws. List gets its days from entryDates.
test("entriesOn: Month finds an entry 3 months out, not just in the next period", () => {
  const far = { date: "2027-03-25", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] };
  const person = { name: "Amy", unavailable: [far], preferred: [] };
  assert.deepStrictEqual(entriesOn(person, "2027-03-25"), { off: [far], preferred: [] });
  assert.deepStrictEqual(entriesOn(person, "2027-03-26"), { off: [], preferred: [] });
});

test("entriesOn: Month and List agree on every day for a year ahead", () => {
  const entry = (date, more) => ({ date, start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [], ...more });
  const person = {
    name: "Amy",
    unavailable: [entry("2027-01-02", { repeatUntil: "2027-01-16" }), entry("2027-03-30", { repeatUntil: "2027-11-30", skipDates: ["2027-06-01"] })],
    preferred: [entry("2027-01-01"), entry("2027-12-25", { start: "09:00", end: "12:00" })], // the last day that can be marked
  };
  const listDays = [...new Set([...person.unavailable, ...person.preferred].flatMap(entryDates))].sort();
  const monthDays = [];
  for (let day = new Date(2026, 11, 25); textFromDate(day) <= "2027-12-25"; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    const { off, preferred } = entriesOn(person, textFromDate(day));
    if (off.length + preferred.length > 0) {
      monthDays.push(textFromDate(day));
    }
  }
  assert.deepStrictEqual(monthDays, listDays);
  assert.ok(["2027-01-02", "2027-01-09", "2027-01-16", "2027-12-25"].every((day) => monthDays.includes(day)));
});

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
