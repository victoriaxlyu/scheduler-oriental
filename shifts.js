// Shift rules. Used by the web page (app.js) and by the tests (shifts.test.js).
// Statuses: scheduled, offered, open, pending

function dropShift(shift, reason, isEmergency) {
  if (!reason) {
    throw new Error("A reason is required");
  }
  shift.dropReason = reason;
  shift.droppedBy = shift.assignedTo;
  shift.dropWasEmergency = isEmergency;

  if (isEmergency) {
    shift.status = "open";
    shift.assignedTo = null;   // null means "nobody" (no quotes)
  } else {
    shift.status = "offered";
  }
}

function claimShift(shift, employee, employees) {
  // TODO 9 (you): refuse anyone who doesn't have the shift's role.
  // employees is the list of { name, roles } objects (the page passes in its employees list).
  // 1. const person = employees.find((e) => e.name === employee);
  // 2. If there's no person, or !person.roles.includes(shift.role),
  //    throw new Error(`${employee} doesn't work ${shift.role}`);
  //    Backticks with ${...} build the text, e.g. "Amy doesn't work cashier".
  // 3. Then update handleClaimClick in app.js to pass employees:
  //    claimShift(shift, currentUser, employees);
  // shifts.test.js: "claimShift refuses an employee without the shift's role" passes when this is done.
  if (shift.status !== "offered" && shift.status !== "open") {
    throw new Error("This shift isn't available");
  }
  if (employee === shift.assignedTo) {
    throw new Error("You already have this shift");
  }
  shift.claimedBy = employee;
  shift.status = "pending";
}

function approveClaim(shift) {
    if (shift.status !== "pending") {
        throw new Error("No claim to approve");
    }
    shift.assignedTo = shift.claimedBy;
    shift.status = "scheduled";
    shift.claimedBy = null;
    shift.dropReason = null;
    shift.droppedBy = null;
    shift.dropWasEmergency = false;
}

function cancelDrop(shift){
  if (shift.status !== "offered" && shift.status !== "open") {
    throw new Error("This drop can't be cancelled");
  }
  shift.assignedTo = shift.droppedBy;
  shift.status = "scheduled";
  shift.dropReason = null;
  shift.droppedBy = null;
  shift.dropWasEmergency = false;
}


// ===== Manager tools (written by Claude) =====
// details is what the shift form sends for ONE date: { date, start, end, role, assignedTo }.
// assignedTo is a list with one entry per person needed: a name, or null for an open spot.
// e.g. ["Ben", null, null] means 3 people, Ben plus two open spots.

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
  if (!Array.isArray(details.assignedTo) || details.assignedTo.length === 0) {
    throw new Error("Add at least one person");
  }
  const seen = []; // names already checked, to catch the same person picked twice
  for (const name of details.assignedTo) {
    if (name === null) {
      continue; // an open spot: nothing to check
    }
    if (seen.includes(name)) {
      throw new Error(`${name} is picked twice`);
    }
    seen.push(name);
    const person = employees.find((e) => e.name === name);
    // An employee can have several roles, so check the list includes this one.
    if (!person || !person.roles.includes(details.role)) {
      throw new Error(`${name} doesn't work ${details.role}`);
    }
  }
}

// Changes a shift to match the details. Checks first, so a bad edit changes nothing.
// One shift holds one person, so details.assignedTo must have exactly one entry.
function editShift(shift, details, employees, roles) {
  checkShiftDetails(details, employees, roles);
  if (details.assignedTo.length !== 1) {
    throw new Error("Edit changes one person at a time");
  }
  const newPerson = details.assignedTo[0];

  const assignmentChanged = newPerson !== shift.assignedTo;

  shift.date = details.date;
  shift.start = details.start;
  shift.end = details.end;
  shift.role = details.role;
  shift.assignedTo = newPerson;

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
    if (!claimer || !claimer.roles.includes(shift.role)) {
      shift.claimedBy = null;
      shift.status = shift.assignedTo ? "offered" : "open";
    }
  }
}

// ===== Several days and warnings (written by Claude) =====

// "2026-12-24" → a Date in your own time zone. (new Date("2026-12-24") would read it as UTC,
// which can land on the day before in the US.) Months count from 0, hence month - 1.
function dateFromText(text) {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// A Date → "2026-12-24".
function textFromDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

const MAX_RANGE_DAYS = 92; // about 3 months

// Every date from fromText to toText (both included) that falls on one of the weekdays.
// weekdays are numbers like getDay() gives: Sunday 0, Monday 1 ... Saturday 6.
// With no toText, it's just the one date (weekdays are ignored).
function datesInRange(fromText, toText, weekdays) {
  if (!fromText) {
    throw new Error("Pick a start date");
  }
  if (!toText) {
    return [fromText];
  }
  // "YYYY-MM-DD" texts compare correctly as text, like times do.
  if (toText < fromText) {
    throw new Error("End date must be on or after start date");
  }

  const dates = [];
  let date = dateFromText(fromText);
  const last = dateFromText(toText);
  let dayCount = 0;
  while (date <= last) {
    dayCount++;
    if (dayCount > MAX_RANGE_DAYS) {
      throw new Error(`Pick a range of ${MAX_RANGE_DAYS} days or less`);
    }
    if (weekdays.includes(date.getDay())) {
      dates.push(textFromDate(date));
    }
    // Next day. JavaScript rolls Dec 32 over to Jan 1 for us.
    date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  }
  if (dates.length === 0) {
    throw new Error("None of the picked weekdays fall in that range");
  }
  return dates;
}

// Warnings for one date's details: people who are unavailable that day, or who already
// work a shift that overlaps. They never stop a save; the form just shows them.
// ignoreShiftId is the shift being edited (so it doesn't overlap with itself), or null.
function shiftWarnings(details, shiftList, employees, ignoreShiftId) {
  const warnings = [];
  for (const name of details.assignedTo) {
    if (name === null) {
      continue;
    }
    const person = employees.find((e) => e.name === name);
    if (person && (person.unavailableDates || []).includes(details.date)) {
      warnings.push(`${name} is unavailable on ${details.date}`);
    }
    for (const other of shiftList) {
      if (other.id === ignoreShiftId || other.assignedTo !== name || other.date !== details.date) {
        continue;
      }
      // Two time ranges overlap when each one starts before the other ends.
      // (10:30-15:30 and 15:30-18:00 only touch, so they don't overlap.)
      if (details.start < other.end && other.start < details.end) {
        warnings.push(`${name} already works ${other.start}–${other.end} on ${details.date}`);
      }
    }
  }
  return warnings;
}

// ===== Grouped cards (written by Claude) =====
// A shift needing 3 people is 3 shift objects with the same date, times and role.
// The page shows them as one card, so we group them here.

// Returns [{ key, shifts }] in time order. key is like "2026-12-22|10:30|15:30|kitchen".
function groupShifts(list) {
  // Sort a copy first (sort changes the list it's called on, and we don't own `list`).
  const sorted = [...list].sort((a, b) => {
    if (a.date !== b.date) {
      return a.date < b.date ? -1 : 1;
    }
    if (a.start !== b.start) {
      return a.start < b.start ? -1 : 1;
    }
    return a.id - b.id;
  });

  const groups = [];
  const byKey = {}; // key → its group, so we can find it quickly
  for (const shift of sorted) {
    const key = `${shift.date}|${shift.start}|${shift.end}|${shift.role}`;
    if (!byKey[key]) {
      byKey[key] = { key, shifts: [] };
      groups.push(byKey[key]);
    }
    byKey[key].shifts.push(shift);
  }
  return groups;
}

// How many spots in a group have someone in them. An offered shift still has its person
// until someone takes it, so it counts as filled.
function filledCount(group) {
  return group.shifts.filter((s) => s.assignedTo !== null).length;
}

// ===== Undo after Remove (written by Claude) =====

// Puts back a shift that removeShift took out. The shift keeps its old id.
function restoreShift(shiftList, shift) {
  if (shiftList.some((s) => s.id === shift.id)) {
    throw new Error("That shift is already back");
  }
  shiftList.push(shift);
}

// ===== YOUR TURN: addShift and removeShift =====
// shifts.test.js already has tests for these. Run `node shifts.test.js` until they all PASS.

// details is for ONE date: { date, start, end, role, assignedTo }.
// assignedTo is a list with one entry per person needed: a name, or null for an open spot.
// The form calls addShift once for each date the manager picked.
// Returns an array of the new shift objects.
function addShift(shiftList, details, employees, roles) {
  // TODO 7 (you), updated for the new form:
  // 1. Call checkShiftDetails(details, employees, roles) first. It throws if something's wrong,
  //    including an empty list ("Add at least one person") and the same person picked twice.
  //    (peopleNeeded is gone: the number of people is details.assignedTo.length.
  //     So your peopleNeeded line can go. It also used `num`, which isn't defined anywhere.)
  // 2. Work out the next id: Math.max(...shiftList.map((s) => s.id)) + 1
  //    The ... spreads the list of ids into Math.max(5, 9, 2) form.
  //    Don't use shiftList.length + 1: after a removal that could repeat an id.
  //    (If shiftList is empty, Math.max() gives -Infinity, so start at 1 in that case.)
  // 3. Loop over details.assignedTo: for (const person of details.assignedTo) { ... }
  //    For each entry, build one shift with the same date, start, end and role, and:
  //    - assignedTo: person (a name, or null)
  //    - status: "scheduled" if person isn't null, otherwise "open"
  //    - dropReason, droppedBy, claimedBy: null. dropWasEmergency: false.
  //    - id: the next id, then add 1 for the following one.
  // 4. shiftList.push(newShift) for each, and collect them in an array to return.
  checkShiftDetails(details, employees, roles);
  if (details.peopleNeeded < 1 && num % 1 == 0){
    throw new Error("People needed must be a whole number, at least 1")
  }
  throw new Error("addShift isn't written yet");
}

// Takes the shift out of shiftList and returns it.
// The page keeps the returned shift so the manager can Undo the removal for a few seconds.
function removeShift(shiftList, shiftId) {
  // TODO 8 (you): (unchanged, but don't lose the return value: Undo needs it)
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
  module.exports = { dropShift, claimShift, approveClaim, cancelDrop, checkShiftDetails, editShift, addShift, removeShift, datesInRange, shiftWarnings, groupShifts, filledCount, restoreShift };
}

