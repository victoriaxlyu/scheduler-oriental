// Tests for what an employee may see. Run in the terminal with:  node tests/privacy.test.js
const { whatEmployeeSees } = require("../js/privacy.js");
const assert = require("node:assert");

// The same tiny test runner as tests/shifts.test.js.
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

// ===== Test data =====

function person(name, changes) {
  return { name, email: `${name.toLowerCase()}@example.com`, roles: ["kitchen"], status: "active", inviteToken: null,
    unavailable: [], preferred: [], confirmations: [], ...changes };
}

function shift(id, date, changes) {
  return { id, date, start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled",
    dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null, ...changes };
}

function makeData() {
  const dentist = { date: "2027-01-12", start: null, end: null, late: false, repeatUntil: null, note: "Dentist", skipDates: [] };
  const confirmed = { periodStart: "2027-01-11", confirmedOn: "2026-12-30", late: false };
  return {
    roles: ["kitchen"],
    employees: [
      person("Amy", { unavailable: [dentist], preferred: [dentist], confirmations: [confirmed] }),
      person("Ben", { unavailable: [dentist], preferred: [dentist], confirmations: [confirmed] }),
      person("Cy", { status: "invited", inviteToken: "secret-link" }),
    ],
    periods: [
      { start: "2026-12-28", days: 14, status: "published", publishedOn: "2026-12-20" }, // to Jan 10
      { start: "2027-01-11", days: 14, status: "draft", publishedOn: null },
    ],
    templates: [{ id: 1, weekdays: [1], start: "10:30", end: "15:30", role: "kitchen", usualPeople: ["Amy"] }],
    shifts: [
      shift(1, "2026-12-28"),
      shift(2, "2026-12-29", { status: "offered", dropReason: "Family event", droppedBy: "Amy" }),
      shift(3, "2026-12-30", { status: "open", assignedTo: null, dropReason: "Flu", droppedBy: "Amy", dropWasEmergency: true }),
      shift(4, "2026-12-31", { status: "open", assignedTo: null, dropReason: "Fever", droppedBy: "Ben", dropWasEmergency: true }),
      shift(5, "2027-01-12"), // in the draft period
    ],
    scheduleSettings: { periodDays: 14, releaseDaysBefore: 5, claimsNeedApproval: true },
    availabilitySettings: { dueDaysBefore: 7, allowLateChanges: true },
    cafeSettings: { openingHours: null },
  };
}

const seenByBen = () => whatEmployeeSees(makeData(), "Ben");
const shiftSeen = (id) => seenByBen().shifts.find((s) => s.id === id);
const personSeen = (name) => seenByBen().employees.find((e) => e.name === name);

// ----- YOUR TURN: these FAIL until you write whatEmployeeSees in js/privacy.js -----

test("YOUR TURN (whatEmployeeSees): published shifts show, draft ones don't", () => {
  assert.deepStrictEqual(seenByBen().shifts.map((s) => s.id), [1, 2, 3, 4]);
});

test("YOUR TURN (whatEmployeeSees): a coworker's drop shows who, but not why", () => {
  assert.strictEqual(shiftSeen(2).droppedBy, "Amy"); // she's still on the shift, so this is no secret
  assert.strictEqual(shiftSeen(2).dropReason, null);
});

test("YOUR TURN (whatEmployeeSees): a coworker's sick call shows nothing about it", () => {
  assert.strictEqual(shiftSeen(3).droppedBy, null);
  assert.strictEqual(shiftSeen(3).dropReason, null);
  assert.strictEqual(shiftSeen(3).dropWasEmergency, false);
  assert.strictEqual(shiftSeen(3).status, "open"); // still open, so someone can claim it
});

test("YOUR TURN (whatEmployeeSees): your own drop keeps its details", () => {
  assert.strictEqual(shiftSeen(4).droppedBy, "Ben");
  assert.strictEqual(shiftSeen(4).dropReason, "Fever");
  assert.strictEqual(shiftSeen(4).dropWasEmergency, true);
});

test("YOUR TURN (whatEmployeeSees): coworkers keep their name and roles only", () => {
  const amy = personSeen("Amy");
  assert.deepStrictEqual(amy.roles, ["kitchen"]);
  assert.strictEqual(amy.email, null);
  assert.deepStrictEqual([amy.unavailable, amy.preferred, amy.confirmations], [[], [], []]);
  assert.strictEqual(personSeen("Cy").inviteToken, null);
  assert.strictEqual(personSeen("Cy").status, "invited");
});

test("YOUR TURN (whatEmployeeSees): you see everything about yourself", () => {
  assert.deepStrictEqual(personSeen("Ben"), makeData().employees[1]);
});

test("YOUR TURN (whatEmployeeSees): no templates, and the rest stays the same", () => {
  const seen = seenByBen();
  const data = makeData();
  assert.deepStrictEqual(seen.templates, []);
  for (const key of ["roles", "periods", "scheduleSettings", "availabilitySettings", "cafeSettings"]) {
    assert.deepStrictEqual(seen[key], data[key]);
  }
});

test("YOUR TURN (whatEmployeeSees): the original data isn't changed", () => {
  const data = makeData();
  whatEmployeeSees(data, "Ben");
  assert.deepStrictEqual(data, makeData());
});

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
