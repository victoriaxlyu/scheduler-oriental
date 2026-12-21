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
  const person = employees.find((e) => e.name === employee);
  if (!person || !person.roles.includes(shift.role)) {
    throw new Error(`${employee} doesn't work ${shift.role}`);
  }
  if (shift.status !== "offered" && shift.status !== "open") {
    throw new Error("This shift isn't available");
  }
  if (employee === shift.assignedTo) {
    throw new Error("You already have this shift");
  }
  // TODO (phase 4): refuse the claim if this person marked this time unavailable.
  // Hint: you already found them above (`person`). isUnavailableFor(person, shift) gives
  // true or false. If true, throw new Error("You marked this time unavailable").
  // The test "claimShift refuses someone unavailable at that time" checks this.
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
    // isUnavailableFor is yours (Availability section below). It only needs date, start, end.
    if (person && isUnavailableFor(person, details)) {
      warnings.push(unavailableWarning(person, details.date));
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

// "Amy is unavailable on 2027-01-06" for a whole day, or
// "Ben is unavailable 09:00–12:00 on 2027-01-13" for a time window.
// (The page turns the dates and times into "Wed, Jan 13" and "9:00 AM".)
function unavailableWarning(person, date) {
  const entries = (person.unavailable || []).filter((u) => u.date === date);
  if (entries.some((u) => u.start === null)) {
    return `${person.name} is unavailable on ${date}`;
  }
  const windows = entries.map((u) => `${u.start}–${u.end}`).join(", ");
  return `${person.name} is unavailable ${windows} on ${date}`;
}

// ===== Availability: period and due date (written by Claude) =====
// period is { start: "2027-01-11", days: 14 }.
// settings is { dueDaysBefore: 7, allowLateChanges: true }.
// todayText is today as "YYYY-MM-DD". It's passed in (instead of read from the clock)
// so the tests can pretend it's any day they like.

// The last day of the period, e.g. "2027-01-24" for a 14-day period starting Jan 11.
function periodEndDate(period) {
  const start = dateFromText(period.start);
  return textFromDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + period.days - 1));
}

// The day availability is due: dueDaysBefore days before the period starts.
function availabilityDueDate(period, settings) {
  const start = dateFromText(period.start);
  return textFromDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() - settings.dueDaysBefore));
}

function isInPeriod(dateText, period) {
  return dateText >= period.start && dateText <= periodEndDate(period);
}

// Has the due date passed? Changes ON the due date still count as on time.
function isPastDue(period, settings, todayText) {
  return todayText > availabilityDueDate(period, settings);
}

// A change to this date now would be late: it's in the period and the due date has passed.
function isLateChange(dateText, period, settings, todayText) {
  return isInPeriod(dateText, period) && isPastDue(period, settings, todayText);
}

// Changes to this date are refused: they'd be late, and the manager closed late changes.
function isAvailabilityClosed(dateText, period, settings, todayText) {
  return isLateChange(dateText, period, settings, todayText) && !settings.allowLateChanges;
}

// ===== YOUR TURN: availability rules =====
// shifts.test.js has tests for these (search "Availability"). Run `node shifts.test.js`.
//
// Each employee has employee.unavailable, a list of entries:
//   { date: "2027-01-12", start: null, end: null, late: false }      ← the whole day
//   { date: "2027-01-13", start: "09:00", end: "12:00", late: true } ← just that window
// The page sends entry as { date, start, end }. start and end are both null for a whole day.

// Throws an Error if the entry can't be added. Returns nothing if it's fine.
// The page calls this for every selected day first, so a problem with one day saves none.
function checkUnavailableEntry(employee, entry, period, settings, todayText) {
  // TODO: throw new Error("...") for each problem. The tests expect these messages:
  //   - no entry.date                                     → "Pick a date"
  //   - entry.date is before todayText                    → "You can't change a past date"
  //     (dates compare correctly as text, like times: "2026-12-20" < "2026-12-21")
  //   - only one of start/end is set                      → "Pick a start and end time"
  //     (hint: (entry.start === null) !== (entry.end === null) is true when exactly one is null)
  //   - both set, but end isn't after start               → "End time must be after start time"
  //     (look at checkShiftDetails above: same check)
  //   - isAvailabilityClosed(entry.date, period, settings, todayText) → "Availability for this period is closed"
}

// Checks the entry, then adds it to employee.unavailable.
function addUnavailable(employee, entry, period, settings, todayText) {
  // TODO:
  // 1. Call checkUnavailableEntry(...) with the same arguments. If it throws, the error
  //    goes straight back to whoever called addUnavailable, so nothing gets added.
  // 2. Push a NEW object onto employee.unavailable with date, start, end and late.
  //    late is isLateChange(entry.date, period, settings, todayText).
  //    (Make a new object instead of pushing `entry`, so the form's object isn't changed.)
  throw new Error("addUnavailable isn't written yet (shifts.js)");
}

// Takes the matching entry out of employee.unavailable.
function removeUnavailable(employee, entry, period, settings, todayText) {
  // TODO:
  // 1. If isAvailabilityClosed(entry.date, ...) → throw new Error("Availability for this period is closed")
  // 2. Find the entry's index with findIndex, matching date, start AND end (one day can
  //    have several windows). Not found (-1) → throw new Error("That time isn't marked")
  // 3. splice it out, like removeShift does.
  throw new Error("removeUnavailable isn't written yet (shifts.js)");
}

// true if the employee marked any time that clashes with the shift, otherwise false.
// shift only needs date, start and end.
function isUnavailableFor(employee, shift) {
  // TODO:
  // - Look through employee.unavailable for entries on shift.date.
  //   (Some test employees have no `unavailable` list: (employee.unavailable || []) treats that as empty.)
  // - A whole-day entry (start === null) always clashes.
  // - A window clashes if it overlaps the shift. Use the same test as shiftWarnings:
  //   two ranges overlap when each one starts before the other ends.
  //   So 09:00–12:00 and 12:00–15:00 only touch: no clash.
  // - .some() is handy here: list.some((u) => ...) is true if any entry matches.
  return false; // placeholder so the page still runs: replace this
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
  checkShiftDetails(details, employees, roles);
  let nextId = shiftList.length === 0 ? 1 : Math.max(...shiftList.map((s) => s.id)) + 1;
  const added = [];

  for (const person of details.assignedTo) {
    const newShift = {
      id: nextId,
      date: details.date,
      start: details.start,
      end: details.end,
      role: details.role,
      assignedTo: person,
      status: person !== null ? "scheduled" : "open",
      dropReason: null,
      droppedBy: null,
      claimedBy: null,
      dropWasEmergency: false,
    };
    shiftList.push(newShift);
    added.push(newShift);
    nextId = nextId + 1;
  }

  return added;
}

// Takes the shift out of shiftList and returns it.
// The page keeps the returned shift so the manager can Undo the removal for a few seconds.
function removeShift(shiftList, shiftId) {
  const index = shiftList.findIndex((s) => s.id === shiftId);
  if (index === -1) {
    throw new Error("Shift not found");
  }
  const removed = shiftList.splice(index, 1);
  return removed[0];
}

// Lets Node's require() use these functions (see shifts.test.js).
// Browsers skip this because `module` doesn't exist there.
if (typeof module !== "undefined") {
  module.exports = { dropShift, claimShift, approveClaim, cancelDrop, checkShiftDetails, editShift, addShift, removeShift, datesInRange, shiftWarnings, groupShifts, filledCount, restoreShift,
    periodEndDate, availabilityDueDate, isInPeriod, isPastDue, isLateChange, isAvailabilityClosed,
    checkUnavailableEntry, addUnavailable, removeUnavailable, isUnavailableFor };
}

