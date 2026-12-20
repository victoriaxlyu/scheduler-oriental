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

// ===== Manager tools (written by Claude) =====
// details is what the shift form sends: { date, start, end, role, assignedTo }.
// assignedTo is a name, or null for "Nobody yet".

// Throws an Error if the details don't make sense. Returns nothing if they're fine.
function checkShiftDetails(details, employees, roles) {
  if (!details.date) {
    throw new Error("Pick a date");
  }
  if (!details.start || !details.end) {
    throw new Error("Pick a start and end time");
  }
  // Times like "09:00" and "15:30" compare correctly as text.
  if (details.end <= details.start) {
    throw new Error("End time must be after start time");
  }
  if (!roles.includes(details.role)) {
    throw new Error("Pick a role");
  }
  if (details.assignedTo) {
    const person = employees.find((e) => e.name === details.assignedTo);
    if (!person || person.role !== details.role) {
      const theirRole = person ? person.role : "no role";
      throw new Error(`${details.assignedTo} works ${theirRole}, not ${details.role}`);
    }
  }
}

// Changes a shift to match the details. Checks first, so a bad edit changes nothing.
function editShift(shift, details, employees, roles) {
  checkShiftDetails(details, employees, roles);

  const assignmentChanged = details.assignedTo !== shift.assignedTo;

  shift.date = details.date;
  shift.start = details.start;
  shift.end = details.end;
  shift.role = details.role;
  shift.assignedTo = details.assignedTo;

  if (assignmentChanged) {
    // The manager picked who works it, so any drop or claim no longer applies.
    shift.status = shift.assignedTo ? "scheduled" : "open";
    shift.dropReason = null;
    shift.droppedBy = null;
    shift.dropWasEmergency = false;
    shift.claimedBy = null;
    return;
  }

  // Same person, but the role may have changed under a pending claim.
  if (shift.claimedBy) {
    const claimer = employees.find((e) => e.name === shift.claimedBy);
    if (!claimer || claimer.role !== shift.role) {
      shift.claimedBy = null;
      shift.status = shift.assignedTo ? "offered" : "open";
    }
  }
}

// Lets Node's require() use these functions (see shifts.test.js).
// Browsers skip this because `module` doesn't exist there.
if (typeof module !== "undefined") {
  module.exports = { dropShift, claimShift, approveClaim, cancelDrop, checkShiftDetails, editShift };
}

