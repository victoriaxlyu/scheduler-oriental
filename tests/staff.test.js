// Tests for the employee (staff) rules. Run in the terminal with:  node tests/staff.test.js
const { addEmployee, setEmployeeRoles, shiftsOutsideRoles } = require("../js/staff.js");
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

process.exitCode = failures > 0 ? 1 : 0;
