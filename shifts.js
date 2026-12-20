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

// ===== YOUR TURN: addShift and removeShift =====
// shifts.test.js already has tests for these. Run `node shifts.test.js` until they all PASS.

// details is { date, start, end, role, peopleNeeded, assignedTo }.
// Returns an array of the new shift objects.
function addShift(shiftList, details, employees, roles) {
  // TODO 7 (you):
  // 1. Call checkShiftDetails(details, employees, roles) first. It throws if something's wrong.
  // 2. If details.peopleNeeded isn't a whole number, or is less than 1,
  //    throw new Error("People needed must be a whole number, at least 1").
  //    Number.isInteger(x) is true for 3, false for 2.5 and for NaN (an empty box).
  //    So: if (!Number.isInteger(details.peopleNeeded) || details.peopleNeeded < 1) { ... }
  // 3. Work out the next id: Math.max(...shiftList.map((s) => s.id)) + 1
  //    The ... spreads the list of ids into Math.max(5, 9, 2) form.
  //    Don't use shiftList.length + 1: after a removal that could repeat an id.
  //    (If shiftList is empty, Math.max() gives -Infinity, so start at 1 in that case.)
  // 4. Loop peopleNeeded times. Each time, build a shift with the same date, start, end and role.
  //    - The first one gets details.assignedTo; the rest get null.
  //    - status: "scheduled" if someone is assigned, otherwise "open".
  //    - dropReason, droppedBy, claimedBy: null. dropWasEmergency: false.
  //    - id: the next id, then add 1 for the following one.
  // 5. shiftList.push(newShift) for each, and collect them in an array to return.
  throw new Error("addShift isn't written yet");
}

// Takes the shift out of shiftList and returns it.
function removeShift(shiftList, shiftId) {
  // TODO 8 (you):
  // 1. const index = shiftList.findIndex((s) => s.id === shiftId);
  //    findIndex gives the position, or -1 if nothing matches.
  // 2. If index is -1, throw new Error("Shift not found").
  // 3. const removed = shiftList.splice(index, 1);
  //    splice changes the array in place: it cuts out 1 item at that position
  //    and gives back an array of what it cut, so the shift is removed[0].
  // 4. Return removed[0].
  throw new Error("removeShift isn't written yet");
}

// Lets Node's require() use these functions (see shifts.test.js).
// Browsers skip this because `module` doesn't exist there.
if (typeof module !== "undefined") {
  module.exports = { dropShift, claimShift, approveClaim, cancelDrop, checkShiftDetails, editShift, addShift, removeShift };
}

