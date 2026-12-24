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
//
// Hints:
//   1. Two of your helpers do the hard parts: visibleShifts(shifts, periods) keeps the published ones,
//      and droppedByFor(shift, name) gives the name this viewer may see, or null.
//   2. Don't change the original objects: the manager still needs them. { ...shift, dropReason: null } makes
//      a copy with one thing different. .map() builds a new list by doing that to every item.
//   3. For each shift, first work out: did this employee drop it? (Compare shift.droppedBy with name.)
//   4. The same copy trick works for the whole answer: { ...data, templates: [], ... }
function whatEmployeeSees(data, name) {
  throw new Error("whatEmployeeSees isn't written yet");
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { whatEmployeeSees };
}
