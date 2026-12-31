// What one employee is allowed to see. Used by demo mode and by the tests (tests/privacy.test.js).
// For real accounts the database does this job (db/02-security.sql), so hidden data never even reaches the
// browser. The demo has no database, so this function follows the same rules.

// In the browser, js/schedule.js is already loaded. In Node, this line loads it.
if (typeof module !== "undefined") {
  Object.assign(globalThis, require("./shifts.js"), require("./schedule.js"));
}

// ----- YOUR TURN: whatEmployeeSees -----
// tests/privacy.test.js already has tests for it. Run `node tests/privacy.test.js` until they all PASS.

// data is everything the app knows:
//   { employees, roles, periods, templates, shifts, scheduleSettings, availabilitySettings, cafeSettings }
// name is the employee who's looking, like "Ben".
// Returns a new object with the same keys, holding only what that employee may see.
//
// The rules:
//   shifts      only those in a published period. On each one:
//                 droppedBy         hidden (null) if it was someone else's sick call
//                 dropReason        null, unless this employee dropped it
//                 dropWasEmergency  false, unless this employee dropped it
//   employees   everyone stays in the list, but for other people: email and inviteToken are null, and
//               unavailable, preferred and confirmations are empty lists
//   templates   an empty list
//   the rest    stays as it is

function whatEmployeeSees(data, name) {
  const publishedShifts = visibleShifts(data.shifts, data.periods);
  const censoredShifts = publishedShifts.map((shift) => {
    const isMine = shift.droppedBy === name;
    return {
      ...shift,
      droppedBy: droppedByFor(shift, name),
      dropReason: isMine ? shift.dropReason : null,
      dropWasEmergency: isMine ? shift.dropWasEmergency : false,
    };
  });

  const updateEmployees = data.employees.map((employee) => {
    if (employee.name === name) return employee; // me: keep everything
    return { ...employee, email: null, inviteToken: null, unavailable: [], preferred: [], confirmations: [] };
  });

  return { ...data, templates: [], employees: updateEmployees, shifts: censoredShifts };
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { whatEmployeeSees };
}
