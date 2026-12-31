// Tests for working out what changed. Run in the terminal with:  node tests/changes.test.js
const { changesBetween } = require("../js/changes.js");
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

const makeShifts = () => [
  { id: 1, date: "2027-01-11", assignedTo: "Amy" },
  { id: 2, date: "2027-01-12", assignedTo: "Ben" },
  { id: 3, date: "2027-01-13", assignedTo: null },
];

// ----- YOUR TURN: these FAIL until you write changesBetween in js/changes.js -----

test("YOUR TURN (changesBetween): nothing changed gives three empty lists", () => {
  // Two separate copies with the same values, not the same objects.
  assert.deepStrictEqual(changesBetween(makeShifts(), makeShifts()), { added: [], changed: [], removed: [] });
});

test("YOUR TURN (changesBetween): a new item is added", () => {
  const extra = { id: 4, date: "2027-01-14", assignedTo: "Cy" };
  assert.deepStrictEqual(changesBetween(makeShifts(), [...makeShifts(), extra]), { added: [extra], changed: [], removed: [] });
});

test("YOUR TURN (changesBetween): an edited item is changed, with its new values", () => {
  const after = makeShifts();
  after[1].assignedTo = "Cy";
  assert.deepStrictEqual(changesBetween(makeShifts(), after),
    { added: [], changed: [{ id: 2, date: "2027-01-12", assignedTo: "Cy" }], removed: [] });
});

test("YOUR TURN (changesBetween): a missing item is removed", () => {
  const after = makeShifts().filter((s) => s.id !== 1);
  assert.deepStrictEqual(changesBetween(makeShifts(), after), { added: [], changed: [], removed: [makeShifts()[0]] });
});

test("YOUR TURN (changesBetween): all three at once", () => {
  const after = [{ id: 2, date: "2027-01-12", assignedTo: null }, makeShifts()[2], { id: 9, date: "2027-01-15", assignedTo: "Amy" }];
  const changes = changesBetween(makeShifts(), after);
  assert.deepStrictEqual(changes.added.map((s) => s.id), [9]);
  assert.deepStrictEqual(changes.changed.map((s) => s.id), [2]);
  assert.deepStrictEqual(changes.removed.map((s) => s.id), [1]);
});

test("YOUR TURN (changesBetween): a change inside a list counts", () => {
  const before = [{ id: "a", name: "Ben", roles: ["kitchen"] }];
  const after = [{ id: "a", name: "Ben", roles: ["kitchen", "cashier"] }];
  assert.deepStrictEqual(changesBetween(before, after).changed, after);
});

test("YOUR TURN (changesBetween): a different order isn't a change", () => {
  assert.deepStrictEqual(changesBetween(makeShifts(), makeShifts().reverse()), { added: [], changed: [], removed: [] });
});

test("YOUR TURN (changesBetween): periods are matched by their start", () => {
  const before = [{ start: "2027-01-11", status: "draft" }];
  const after = [{ start: "2027-01-11", status: "published" }, { start: "2027-01-25", status: "draft" }];
  assert.deepStrictEqual(changesBetween(before, after, "start"), { added: [after[1]], changed: [after[0]], removed: [] });
});

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
