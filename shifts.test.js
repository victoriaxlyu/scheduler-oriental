// Tests for the shift rules. Run in the terminal with:  node shifts.test.js
// require() loads the functions that shifts.js shares through module.exports.
const { dropShift, claimShift, approveClaim, checkShiftDetails, editShift, addShift, removeShift } = require("./shifts.js");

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
const shift = {
  id: 1,
  date: "2026-12-22",
  start: "09:00",
  end: "15:00",
  assignedTo: "Amy",
  status: "scheduled", // scheduled, offered, open, pending
  dropReason: null,
  claimedBy: null,
};

dropShift(shift, "Family event", false);
console.log(shift.status, shift.assignedTo); // offered Amy
claimShift(shift, "Ben");
console.log(shift.status, shift.assignedTo); // pending Amy
approveClaim(shift);
console.log(shift.status, shift.assignedTo); // scheduled Ben

// ===== Test data =====
// A function that builds fresh data, so one test's changes can't leak into the next.
function makeTestData() {
  const roles = ["kitchen", "cashier"];
  const employees = [
    { name: "Amy", role: "kitchen" },
    { name: "Ben", role: "kitchen" },
    { name: "Carla", role: "cashier" },
  ];
  const blank = { dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null };
  // { ...blank, x: 1 } copies every field of blank, then sets x.
  const shiftList = [
    { ...blank, id: 1, date: "2026-12-22", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled" },
    { ...blank, id: 2, date: "2026-12-23", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "offered", dropReason: "Family event", droppedBy: "Amy" },
    { ...blank, id: 3, date: "2026-12-24", start: "09:00", end: "13:00", role: "kitchen", assignedTo: null, status: "pending", dropReason: "Sick", droppedBy: "Amy", dropWasEmergency: true, claimedBy: "Ben" },
    { ...blank, id: 4, date: "2026-12-26", start: "09:00", end: "14:00", role: "kitchen", assignedTo: null, status: "open", dropReason: "Sick", droppedBy: "Ben", dropWasEmergency: true },
  ];
  return { roles, employees, shiftList };
}

// The details a form would send, based on a shift, with some fields changed.
function detailsFrom(shift, changes) {
  const { date, start, end, role, assignedTo } = shift;
  return { date, start, end, role, assignedTo, ...changes };
}

// ===== checkShiftDetails and editShift =====

test("editShift changes date, times and role", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[0];
  editShift(s, detailsFrom(s, { date: "2026-12-29", start: "11:00", end: "16:00", role: "cashier", assignedTo: "Carla" }), employees, roles);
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
  assert.throws(() => editShift(s, detailsFrom(s, { role: "cashier" }), employees, roles), /Amy works kitchen, not cashier/);
  assert.strictEqual(s.role, "kitchen");
});

test("checkShiftDetails rejects an unknown role", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => checkShiftDetails(detailsFrom(shiftList[0], { role: "barista", assignedTo: null }), employees, roles), /Pick a role/);
});

test("checkShiftDetails asks for a date and times", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => checkShiftDetails(detailsFrom(shiftList[0], { date: "" }), employees, roles), /Pick a date/);
  assert.throws(() => checkShiftDetails(detailsFrom(shiftList[0], { start: "" }), employees, roles), /Pick a start and end time/);
});

test("editShift assigning someone to an open shift makes it scheduled and clears the drop", () => {
  const { roles, employees, shiftList } = makeTestData();
  const s = shiftList[3];
  editShift(s, detailsFrom(s, { assignedTo: "Amy" }), employees, roles);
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
  editShift(s, detailsFrom(s, { assignedTo: null }), employees, roles);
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
  const s = shiftList[2];
  editShift(s, detailsFrom(s, { role: "cashier", assignedTo: null }), employees, roles);
  assert.strictEqual(s.status, "open");
  assert.strictEqual(s.claimedBy, null);
  assert.strictEqual(s.droppedBy, "Amy");
});

// ===== addShift and removeShift (you write these in shifts.js) =====

// Details for a new kitchen shift, with some fields changed.
function newShiftDetails(changes) {
  return { date: "2027-01-12", start: "10:30", end: "15:30", role: "kitchen", peopleNeeded: 1, assignedTo: null, ...changes };
}

test("addShift with 1 person and an employee adds one scheduled shift", () => {
  const { roles, employees, shiftList } = makeTestData();
  const added = addShift(shiftList, newShiftDetails({ assignedTo: "Amy" }), employees, roles);
  assert.strictEqual(added.length, 1);
  assert.strictEqual(shiftList.length, 5);
  assert.strictEqual(added[0].assignedTo, "Amy");
  assert.strictEqual(added[0].status, "scheduled");
  assert.strictEqual(added[0].date, "2027-01-12");
  assert.strictEqual(added[0].role, "kitchen");
  assert.strictEqual(added[0].dropWasEmergency, false);
  assert.strictEqual(added[0].droppedBy, null);
  assert.strictEqual(added[0].claimedBy, null);
});

test("addShift with 3 people makes 3 shifts, only the first assigned", () => {
  const { roles, employees, shiftList } = makeTestData();
  const added = addShift(shiftList, newShiftDetails({ peopleNeeded: 3, assignedTo: "Ben" }), employees, roles);
  // .map turns each shift into its status, so we can compare the whole list at once.
  assert.deepStrictEqual(added.map((s) => s.status), ["scheduled", "open", "open"]);
  assert.deepStrictEqual(added.map((s) => s.assignedTo), ["Ben", null, null]);
  assert.strictEqual(shiftList.length, 7);
});

test("addShift with nobody makes open shifts", () => {
  const { roles, employees, shiftList } = makeTestData();
  const added = addShift(shiftList, newShiftDetails({ peopleNeeded: 2 }), employees, roles);
  assert.deepStrictEqual(added.map((s) => s.status), ["open", "open"]);
});

test("addShift gives new ids above the highest id, even after a removal", () => {
  const { roles, employees, shiftList } = makeTestData();
  removeShift(shiftList, 2); // now 3 shifts, ids 1, 3, 4
  const added = addShift(shiftList, newShiftDetails({ peopleNeeded: 2 }), employees, roles);
  assert.deepStrictEqual(added.map((s) => s.id), [5, 6]);
  const ids = shiftList.map((s) => s.id);
  assert.strictEqual(new Set(ids).size, ids.length); // a Set drops repeats, so equal sizes = no repeats
});

test("addShift rejects 0 people", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => addShift(shiftList, newShiftDetails({ peopleNeeded: 0 }), employees, roles), /People needed must be a whole number, at least 1/);
  assert.strictEqual(shiftList.length, 4);
});

test("addShift rejects part of a person, or an empty box", () => {
  const { roles, employees, shiftList } = makeTestData();
  // The form gives 2.5 if someone types it, and NaN ("not a number") if the box is empty.
  assert.throws(() => addShift(shiftList, newShiftDetails({ peopleNeeded: 2.5 }), employees, roles), /People needed must be a whole number, at least 1/);
  assert.throws(() => addShift(shiftList, newShiftDetails({ peopleNeeded: NaN }), employees, roles), /People needed must be a whole number, at least 1/);
  assert.strictEqual(shiftList.length, 4);
});

test("addShift uses the same checks as edit", () => {
  const { roles, employees, shiftList } = makeTestData();
  assert.throws(() => addShift(shiftList, newShiftDetails({ start: "16:00", end: "10:00" }), employees, roles), /End time must be after start time/);
  assert.throws(() => addShift(shiftList, newShiftDetails({ role: "cashier", assignedTo: "Amy" }), employees, roles), /Amy works kitchen, not cashier/);
  assert.strictEqual(shiftList.length, 4);
});

test("removeShift takes the shift out and returns it", () => {
  const { shiftList } = makeTestData();
  const removed = removeShift(shiftList, 2);
  assert.strictEqual(removed.id, 2);
  assert.strictEqual(shiftList.length, 3);
  assert.strictEqual(shiftList.some((s) => s.id === 2), false);
});

test("removeShift throws for an unknown id", () => {
  const { shiftList } = makeTestData();
  assert.throws(() => removeShift(shiftList, 99), /Shift not found/);
  assert.strictEqual(shiftList.length, 4);
});

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
