// Tests for the shift rules. Run in the terminal with:  node shifts.test.js
// require() loads the functions that shifts.js shares through module.exports.
const { dropShift, claimShift, approveClaim } = require("./shifts.js");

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
