// Employee (staff) rules, written by Claude. Used by the web page (js/app.js) and the tests
// (tests/staff.test.js). An employee looks like:
// { name, email, roles: ["kitchen"], status: "active" or "invited", inviteToken, unavailable: [], preferred: [], confirmations: [] }

// Shared checks for a list of roles picked in the Staff form.
function checkRolePicks(newRoles, allRoles) {
  if (!Array.isArray(newRoles) || newRoles.length === 0) {
    throw new Error("Pick at least one role");
  }
  // .every() is true only if the test passes for every item.
  if (!newRoles.every((role) => allRoles.includes(role))) {
    throw new Error("Pick roles from the list");
  }
}

// Text compared without spaces at the ends and without caring about capitals,
// so "Amy" and " amy " count as the same name.
function sameText(a, b) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// Adds an invited employee and returns it.
// details is { name, email, roles, inviteToken }.
function addEmployee(employeeList, details, allRoles) {
  const name = (details.name || "").trim();
  const email = (details.email || "").trim();

  if (name === "") {
    throw new Error("Enter a name");
  }
  if (email === "") {
    throw new Error("Enter an email address");
  }
  // A simple shape check: something@something.something, with exactly one @.
  // (The real check happens in phase 5, when the invite email is actually sent.)
  const parts = email.split("@");
  if (parts.length !== 2 || parts[0] === "" || !parts[1].includes(".") || parts[1].endsWith(".")) {
    throw new Error("Enter a valid email address");
  }
  checkRolePicks(details.roles, allRoles);
  if (employeeList.some((e) => sameText(e.name, name))) {
    throw new Error("That name is already used");
  }
  if (employeeList.some((e) => sameText(e.email, email))) {
    throw new Error("That email is already used");
  }

  const employee = {
    name,
    email,
    roles: [...details.roles], // a copy, so later changes to the form's list don't leak in
    status: "invited",
    inviteToken: details.inviteToken,
    unavailable: [],
    preferred: [],
    confirmations: [],
  };
  employeeList.push(employee);

  // TODO (phase 5): email the invite link to this address.
  // TODO (phase 5): the link must expire, and work only once.
  // TODO (phase 5): when they sign up from the link, link their new account to this employee
  //                 record and change status to "active".
  return employee;
}

// Replaces an employee's roles. Checks first, so a bad pick changes nothing.
function setEmployeeRoles(employee, newRoles, allRoles) {
  checkRolePicks(newRoles, allRoles);
  employee.roles = [...newRoles];
}

// The shifts this person is assigned to whose role isn't in newRoles.
// The Staff form uses it to warn: "Amy still has 3 kitchen shifts".
function shiftsOutsideRoles(employeeName, newRoles, shiftList) {
  return shiftList.filter((s) => s.assignedTo === employeeName && !newRoles.includes(s.role));
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { addEmployee, setEmployeeRoles, shiftsOutsideRoles };
}
