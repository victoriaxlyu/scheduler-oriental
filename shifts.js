// Shift rules. Used by the web page (app.js) and by the tests (shifts.test.js).
// Statuses: scheduled, offered, open, pending

function dropShift(shift, reason, isEmergency) {
  if (!reason) {
    throw new Error("A reason is required");
  }
  shift.dropReason = reason;
  // TODO 5 (new in SPEC.md): record who dropped it, e.g. shift.droppedBy = shift.assignedTo;
  // Hint: do it BEFORE the emergency branch sets assignedTo to null, or the name is lost.
  shift.droppedBy = shift.assignedTo;
  // TODO 6: remember the checkbox: shift.dropWasEmergency = isEmergency;
  // TODO 1: emergency → status "open", assignedTo null
  // TODO 2: otherwise → status "offered", assignedTo unchanged
  if (isEmergency) {
    shift.status = "open";
    shift.assignedTo = null;   // null means "nobody" (no quotes)
  } else {
    shift.status = "offered";
  }
}

// TODO 3: claimShift(shift, employee) → claimedBy set, status "pending"
function claimShift(shift, employee) {
  if (shift.status !== "offered" && shift.status !== "open") {
    throw new Error("This shift isn't available");
  }
  if (employee === shift.assignedTo) {
    throw new Error("You already have this shift");
  }
  shift.claimedBy = employee;
  shift.status = "pending";
}

// TODO 4: approveClaim(shift) → claimer becomes assignedTo, status "scheduled"
function approveClaim(shift) {
    if (shift.status !== "pending") {
        throw new Error("No claim to approve");
    }
    shift.assignedTo = shift.claimedBy;
    shift.status = "scheduled";
    shift.claimedBy = null;
    shift.dropReason = null;
}

function cancelDrop(shift){
  if (shift.status !== "offered" && shift.status !== "open") {
    throw new Error("This drop can't be cancelled");
  }
  shift.assignedTo = shift.droppedBy;
  shift.status = "scheduled";
  shift.dropReason = null;
  shift.droppedBy = null;
  // TODO 6: also reset shift.dropWasEmergency = false;
}

// Lets Node's require() use these functions (see shifts.test.js).
// Browsers skip this because `module` doesn't exist there.
if (typeof module !== "undefined") {
  module.exports = { dropShift, claimShift, approveClaim, cancelDrop };
}

