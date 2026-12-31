// Tests for the employee (staff) rules. Run in the terminal with:  node tests/staff.test.js
const { addEmployee, setEmployeeRoles, shiftsOutsideRoles, addRole, renameRole, removeRole, deactivateEmployee, reactivateEmployee } = require("../js/staff.js");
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

function makeStaff() {
  const allRoles = ["kitchen", "cashier"];
  const employeeList = [
    { name: "Amy", email: "amy@example.com", roles: ["kitchen"], status: "active", inviteToken: null, unavailable: [] },
    { name: "Ben", email: "ben@example.com", roles: ["kitchen", "cashier"], status: "active", inviteToken: null, unavailable: [] },
  ];
  return { allRoles, employeeList };
}

// A new employee's details, with some fields changed.
function newPerson(changes) {
  return { name: "Fay", email: "fay@example.com", roles: ["cashier"], inviteToken: "token-123", ...changes };
}

// ===== addEmployee =====

test("addEmployee creates an invited employee with the token", () => {
  const { allRoles, employeeList } = makeStaff();
  const fay = addEmployee(employeeList, newPerson({}), allRoles);
  assert.strictEqual(employeeList.length, 3);
  assert.strictEqual(fay.name, "Fay");
  assert.strictEqual(fay.email, "fay@example.com");
  assert.deepStrictEqual(fay.roles, ["cashier"]);
  assert.strictEqual(fay.status, "invited");
  assert.strictEqual(fay.inviteToken, "token-123");
  assert.deepStrictEqual(fay.unavailable, []);
  assert.deepStrictEqual(fay.preferred, []);
  assert.deepStrictEqual(fay.confirmations, []);
});

test("addEmployee trims spaces from the name and email", () => {
  const { allRoles, employeeList } = makeStaff();
  const fay = addEmployee(employeeList, newPerson({ name: "  Fay ", email: " fay@example.com " }), allRoles);
  assert.strictEqual(fay.name, "Fay");
  assert.strictEqual(fay.email, "fay@example.com");
});

test("addEmployee asks for a name", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => addEmployee(employeeList, newPerson({ name: "   " }), allRoles), /Enter a name/);
  assert.strictEqual(employeeList.length, 2);
});

test("addEmployee asks for an email address", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => addEmployee(employeeList, newPerson({ email: "" }), allRoles), /Enter an email address/);
});

test("addEmployee rejects an email that doesn't look like one", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => addEmployee(employeeList, newPerson({ email: "fay" }), allRoles), /Enter a valid email address/);
  assert.throws(() => addEmployee(employeeList, newPerson({ email: "fay@example" }), allRoles), /Enter a valid email address/);
  assert.throws(() => addEmployee(employeeList, newPerson({ email: "fay@@example.com" }), allRoles), /Enter a valid email address/);
});

test("addEmployee asks for at least one role", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => addEmployee(employeeList, newPerson({ roles: [] }), allRoles), /Pick at least one role/);
});

test("addEmployee rejects roles that aren't in the list", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => addEmployee(employeeList, newPerson({ roles: ["barista"] }), allRoles), /Pick roles from the list/);
});

test("addEmployee rejects a name that's already used, ignoring case", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => addEmployee(employeeList, newPerson({ name: "amy" }), allRoles), /That name is already used/);
});

test("addEmployee rejects an email that's already used, ignoring case", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => addEmployee(employeeList, newPerson({ email: "BEN@example.com" }), allRoles), /That email is already used/);
});

// ===== setEmployeeRoles =====

test("setEmployeeRoles replaces the roles", () => {
  const { allRoles, employeeList } = makeStaff();
  setEmployeeRoles(employeeList[0], ["kitchen", "cashier"], allRoles);
  assert.deepStrictEqual(employeeList[0].roles, ["kitchen", "cashier"]);
});

test("setEmployeeRoles asks for at least one role and keeps the old ones", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => setEmployeeRoles(employeeList[0], [], allRoles), /Pick at least one role/);
  assert.deepStrictEqual(employeeList[0].roles, ["kitchen"]);
});

test("setEmployeeRoles rejects roles that aren't in the list", () => {
  const { allRoles, employeeList } = makeStaff();
  assert.throws(() => setEmployeeRoles(employeeList[0], ["barista"], allRoles), /Pick roles from the list/);
});

// ===== shiftsOutsideRoles =====

test("shiftsOutsideRoles finds kitchen shifts when kitchen is removed", () => {
  const shiftList = [
    { id: 1, role: "kitchen", assignedTo: "Ben" },
    { id: 2, role: "cashier", assignedTo: "Ben" },
    { id: 3, role: "kitchen", assignedTo: "Amy" },
    { id: 4, role: "kitchen", assignedTo: "Ben" },
  ];
  const left = shiftsOutsideRoles("Ben", ["cashier"], shiftList);
  assert.deepStrictEqual(left.map((s) => s.id), [1, 4]);
  assert.deepStrictEqual(shiftsOutsideRoles("Ben", ["kitchen", "cashier"], shiftList), []);
});

// ===== Role names =====

const TODAY = "2026-12-23";

// Everything that stores a role name.
function roleData() {
  return {
    roles: ["kitchen", "cashier"],
    employees: [{ name: "Amy", roles: ["kitchen"] }, { name: "Ben", roles: ["kitchen", "cashier"] }],
    shifts: [{ id: 1, date: "2026-12-01", role: "kitchen" }, { id: 2, date: "2027-01-12", role: "cashier" }],
    templates: [{ id: 1, role: "kitchen" }],
  };
}
function rename(d, from, to) {
  renameRole(d.roles, from, to, d.employees, d.shifts, d.templates);
}
function remove(d, role) {
  removeRole(d.roles, role, d.employees, d.shifts, d.templates, TODAY);
}

test("addRole adds a trimmed name", () => {
  const { roles } = roleData();
  addRole(roles, "  bar ");
  assert.deepStrictEqual(roles, ["kitchen", "cashier", "bar"]);
});

test("addRole refuses an empty name or one that's taken, ignoring capitals", () => {
  const { roles } = roleData();
  assert.throws(() => addRole(roles, "  "), /Enter a role name/);
  assert.throws(() => addRole(roles, "Kitchen"), /already a role/);
  assert.strictEqual(roles.length, 2);
});

test("renameRole changes it everywhere, in the same place in the list", () => {
  const d = roleData();
  rename(d, "kitchen", " cook ");
  assert.deepStrictEqual(d.roles, ["cook", "cashier"]);
  assert.deepStrictEqual(d.employees.map((e) => e.roles), [["cook"], ["cook", "cashier"]]);
  assert.deepStrictEqual(d.shifts.map((s) => s.role), ["cook", "cashier"]);
  assert.strictEqual(d.templates[0].role, "cook");
});

test("renameRole can change only the capitals", () => {
  const d = roleData();
  rename(d, "kitchen", "Kitchen");
  assert.strictEqual(d.roles[0], "Kitchen");
  assert.deepStrictEqual(d.employees[0].roles, ["Kitchen"]);
});

test("renameRole refuses a bad name and changes nothing", () => {
  const d = roleData();
  assert.throws(() => rename(d, "kitchen", "Cashier"), /already a role/);
  assert.throws(() => rename(d, "kitchen", ""), /Enter a role name/);
  assert.throws(() => rename(d, "pilot", "bar"), /not found/);
  assert.deepStrictEqual(d, roleData());
});

test("removeRole says who and what still uses the role", () => {
  const d = roleData();
  assert.throws(() => remove(d, "cashier"), /Ben.*1 upcoming shift/);
  assert.throws(() => remove(d, "kitchen"), /Amy, Ben.*1 template/);
  assert.deepStrictEqual(d, roleData());
});

test("removeRole allows a role only past shifts use", () => {
  const d = roleData();
  d.roles.push("bar");
  d.shifts.push({ id: 3, date: "2026-12-22", role: "bar" });
  remove(d, "bar");
  assert.deepStrictEqual(d.roles, ["kitchen", "cashier"]);
});

test("removeRole counts a shift today as upcoming", () => {
  const d = roleData();
  d.roles.push("bar");
  d.shifts.push({ id: 3, date: TODAY, role: "bar" });
  assert.throws(() => remove(d, "bar"), /1 upcoming shift/);
});

test("removeRole keeps at least one role", () => {
  assert.throws(() => removeRole(["bar"], "bar", [], [], [], TODAY), /Keep at least one role/);
});

process.exitCode = failures > 0 ? 1 : 0;
// ===== deactivateEmployee (yours) and reactivateEmployee =====

// "Now" is Thursday the 24th at noon. Amy is leaving, Ben stays.
const NOW = ["2026-12-24", "12:00"];

function cafeData() {
  const shift = (id, date, changes) => ({
    id, date, start: "10:00", end: "15:00", role: "kitchen", assignedTo: "Amy", status: "scheduled",
    dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null, ...changes,
  });
  const drop = { dropReason: "Class", droppedBy: "Amy" };
  return {
    employees: [
      { name: "Amy", roles: ["kitchen"], status: "active", isManager: false },
      { name: "Ben", roles: ["kitchen"], status: "active", isManager: false },
      { name: "Olive", roles: [], status: "active", isManager: true },
    ],
    shifts: [
      shift(1, "2026-12-20", {}),
      shift(2, "2026-12-24", {}),                  // started at 10:00, so it's history
      shift(3, "2026-12-24", { start: "14:00" }),  // later today
      shift(4, "2026-12-30", { status: "offered", ...drop }),
      shift(5, "2026-12-30", { status: "pending", claimedBy: "Ben", ...drop }),
      shift(6, "2026-12-30", { assignedTo: "Ben", status: "pending", claimedBy: "Amy", droppedBy: "Ben" }),
      shift(7, "2026-12-30", { assignedTo: null, status: "pending", claimedBy: "Amy" }),
      shift(8, "2026-12-30", { assignedTo: "Ben" }),
    ],
    templates: [{ id: 1, role: "kitchen", usualPeople: ["Amy", "Ben", null] }],
  };
}

// Runs the rule and returns [assignedTo, status, claimedBy] for one shift.
function afterLeaving(id) {
  const data = cafeData();
  deactivateEmployee(data, "Amy", ...NOW);
  const s = data.shifts.find((shift) => shift.id === id);
  return [s.assignedTo, s.status, s.claimedBy];
}

test("deactivateEmployee keeps past shifts, including one already started today", () => {
  assert.deepStrictEqual(afterLeaving(1), ["Amy", "scheduled", null]);
  assert.deepStrictEqual(afterLeaving(2), ["Amy", "scheduled", null]);
});

test("deactivateEmployee opens their upcoming shifts and leaves other people's", () => {
  assert.deepStrictEqual(afterLeaving(3), [null, "open", null]);
  assert.deepStrictEqual(afterLeaving(8), ["Ben", "scheduled", null]);
});

test("deactivateEmployee: a shift they'd offered up becomes plain open, with the drop forgotten", () => {
  const data = cafeData();
  deactivateEmployee(data, "Amy", ...NOW);
  const s = data.shifts.find((shift) => shift.id === 4);
  assert.deepStrictEqual([s.assignedTo, s.status, s.dropReason, s.droppedBy], [null, "open", null, null]);
});

test("deactivateEmployee: a coworker's claim on their shift still stands", () => {
  assert.deepStrictEqual(afterLeaving(5), [null, "pending", "Ben"]);
});

test("deactivateEmployee cancels their claims, so the shift needs cover again", () => {
  assert.deepStrictEqual(afterLeaving(6), ["Ben", "offered", null]);
  assert.deepStrictEqual(afterLeaving(7), [null, "open", null]);
});

test("deactivateEmployee empties their template spots, roles and sets Inactive", () => {
  const data = cafeData();
  deactivateEmployee(data, "Amy", ...NOW);
  assert.deepStrictEqual(data.templates[0].usualPeople, [null, "Ben", null]);
  assert.deepStrictEqual(data.employees[0].roles, []);
  assert.strictEqual(data.employees[0].status, "inactive");
});

test("deactivateEmployee refuses the manager and an unknown name, changing nothing", () => {
  const data = cafeData();
  assert.throws(() => deactivateEmployee(data, "Olive", ...NOW), /manager can't be deactivated/);
  assert.throws(() => deactivateEmployee(data, "Zed", ...NOW), /not found/);
  assert.deepStrictEqual(data, cafeData());
});

test("reactivateEmployee gives roles back: Active if they had joined, otherwise Invited", () => {
  for (const [hasJoined, status] of [[true, "active"], [false, "invited"]]) {
    const person = { name: "Amy", roles: [], status: "inactive" };
    reactivateEmployee(person, ["kitchen"], ["kitchen"], hasJoined);
    assert.deepStrictEqual([person.roles, person.status], [["kitchen"], status]);
  }
  const person = { name: "Amy", roles: [], status: "inactive" };
  assert.throws(() => reactivateEmployee(person, [], ["kitchen"], true), /at least one role/);
  assert.strictEqual(person.status, "inactive");
  assert.throws(() => reactivateEmployee({ roles: [], status: "active" }, ["kitchen"], ["kitchen"], true), /isn't inactive/);
});

