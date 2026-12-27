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

// Refuses an email that's empty, badly shaped, or someone else's. owner is whose email it is, or null for
// someone new.
function checkEmail(employeeList, email, owner) {
  if (email === "") {
    throw new Error("Enter an email address");
  }
  // A simple shape check: something@something.something, with exactly one @.
  const parts = email.split("@");
  if (parts.length !== 2 || parts[0] === "" || !parts[1].includes(".") || parts[1].endsWith(".")) {
    throw new Error("Enter a valid email address");
  }
  if (employeeList.some((e) => e !== owner && sameText(e.email, email))) {
    throw new Error("That email is already used");
  }
}

// Adds an invited employee and returns it.
// details is { name, email, roles, inviteToken }.
function addEmployee(employeeList, details, allRoles) {
  const name = (details.name || "").trim();
  const email = (details.email || "").trim();

  if (name === "") {
    throw new Error("Enter a name");
  }
  checkRolePicks(details.roles, allRoles);
  if (employeeList.some((e) => sameText(e.name, name))) {
    throw new Error("That name is already used");
  }
  checkEmail(employeeList, email, null);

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

// ===== People who leave =====

// Someone leaves the cafe. Changes data ({ employees, shifts, templates }) in place.
// The demo uses it, and the Staff page uses it on a copy to say how many shifts will become open.
// (For real accounts, deactivate_employee in db/03-accounts.sql does the same thing in the database.)
// todayText is like "2026-12-24" and nowTime like "14:05".
function deactivateEmployee(data, name, todayText, nowTime) {
  // TODO (yours): tests/staff.test.js shows every case. Run it until they pass.
  // 1. Find the person in data.employees. Throw "Employee not found" if there isn't one, and
  //    "The manager can't be deactivated" if person.isManager. Check before changing anything.
  // 2. Only upcoming shifts change. Upcoming means a later date than todayText, or today with a start after
  //    nowTime. These strings compare correctly with > and <. nextShiftFor in js/schedule.js is similar.
  // 3. For each upcoming shift, two separate questions:
  //    a. Had they claimed it (claimedBy)? Cancel the claim. The status goes back to "offered" if someone
  //       is still assigned, or "open" if nobody is.
  //    b. Were they assigned to it (assignedTo)? Take them off. If a coworker's claim is waiting
  //       ("pending"), leave the status and the drop alone. Otherwise it's "open", and if they had offered
  //       it up, forget the drop: dropReason and droppedBy become null, dropWasEmergency false.
  // 4. In every template's usualPeople, replace their name with null (.map makes a new list).
  // 5. Clear their roles, and set status to "inactive".
  throw new Error("YOUR TURN: write deactivateEmployee in js/staff.js");
}

// Lets someone back in. hasJoined: had they made an account before they left? If not, they're Invited
// again and need a new link.
function reactivateEmployee(person, newRoles, allRoles, hasJoined) {
  if (person.status !== "inactive") {
    throw new Error("This person isn't inactive");
  }
  setEmployeeRoles(person, newRoles, allRoles);
  person.status = hasJoined ? "active" : "invited";
}

// ===== Role names (Settings) =====
// A role is stored as its name, in the roles list and in every employee, shift and template that
// uses it. So a rename has to change it in all of those places.

// Tidies a typed role name, or throws if it's empty or taken. ownName is the role being renamed
// (its own name doesn't count as taken), or null when adding.
function checkRoleName(roles, name, ownName) {
  const tidy = (name || "").trim();
  if (tidy === "") {
    throw new Error("Enter a role name");
  }
  if (roles.some((role) => role !== ownName && sameText(role, tidy))) {
    throw new Error(`${tidy} is already a role`);
  }
  return tidy;
}

function addRole(roles, name) {
  roles.push(checkRoleName(roles, name, null));
}

function renameRole(roles, oldName, newName, employees, shifts, templates) {
  const index = roles.indexOf(oldName);
  if (index === -1) {
    throw new Error("Role not found");
  }
  const tidy = checkRoleName(roles, newName, oldName);
  roles[index] = tidy;
  for (const person of employees) {
    person.roles = person.roles.map((role) => (role === oldName ? tidy : role));
  }
  // Shifts and templates both keep one role, so the same loop does both.
  for (const item of [...shifts, ...templates]) {
    if (item.role === oldName) {
      item.role = tidy;
    }
  }
}

// Refuses while anything still uses the role, and says what. Past shifts don't count: they're
// history, and keep the old name.
function removeRole(roles, name, employees, shifts, templates, todayText) {
  const index = roles.indexOf(name);
  if (index === -1) {
    throw new Error("Role not found");
  }
  if (roles.length === 1) {
    throw new Error("Keep at least one role");
  }
  const counted = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const uses = employees.filter((person) => person.roles.includes(name)).map((person) => person.name);
  const templateCount = templates.filter((template) => template.role === name).length;
  const shiftCount = shifts.filter((shift) => shift.role === name && shift.date >= todayText).length;
  if (templateCount > 0) {
    uses.push(counted(templateCount, "template"));
  }
  if (shiftCount > 0) {
    uses.push(counted(shiftCount, "upcoming shift"));
  }
  if (uses.length > 0) {
    throw new Error(`Can't remove ${name}. Still used by: ${uses.join(", ")}`);
  }
  roles.splice(index, 1);
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { addEmployee, checkEmail, setEmployeeRoles, shiftsOutsideRoles, deactivateEmployee, reactivateEmployee,
    addRole, renameRole, removeRole };
}
