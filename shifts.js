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
  if (isUnavailableFor(person, shift)) {
    throw new Error("You marked this time unavailable");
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
  const entries = (person.unavailable || []).filter((u) => entryCoversDate(u, date));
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

// ===== Availability rules =====
// You wrote these four. Claude added the weekly repeats, notes and the overlap check.
//
// Each employee has two lists of entries, employee.unavailable and employee.preferred:
//   { date: "2027-01-12", start: null, end: null, late: false, repeatUntil: null, note: "" }
//       ← the whole day
//   { date: "2027-01-12", start: "09:00", end: "12:00", late: true, repeatUntil: "2027-03-30", note: "Class" }
//       ← 9:00 to 12:00 every Tuesday (Jan 12 is one) until Mar 30, stored as one entry
// The page sends the same thing without late. repeatUntil and note can be missing.

// Throws an Error if the entry can't be added. Returns nothing if it's fine.
// The page calls this for every selected day first, so a problem with one day saves none.
function checkUnavailableEntry(employee, entry, period, settings, todayText) {
  if (!entry.date) {
    throw new Error("Pick a date");
  }
  if (entry.date < todayText) {
    throw new Error("You can't change a past date");
  }
  if ((entry.start === null) !== (entry.end === null)) {
    throw new Error("Pick a start and end time");
  }
  if (entry.start !== null && entry.end <= entry.start) {
    throw new Error("End time must be after start time");
  }
  checkRepeat(entry);
  if (isEntryClosed(entry, period, settings, todayText)) {
    throw new Error("Availability for this period is closed");
  }
  // The same time can't be both unavailable and preferred.
  const clash = (employee.preferred || []).find((p) => entriesOverlap(entry, p));
  if (clash) {
    throw new Error(overlapMessage(entry, clash, "preferred"));
  }
}

// Checks the entry, then adds it to employee.unavailable.
function addUnavailable(employee, entry, period, settings, todayText) {
  checkUnavailableEntry(employee, entry, period, settings, todayText);
  if (!employee.unavailable) {
    employee.unavailable = [];
  }
  const same = employee.unavailable.find((u) => isSameEntry(u, entry));
  if (same) {
    // Already marked, so don't add it twice. A new note replaces the old one, though.
    same.note = entry.note || same.note;
    return;
  }
  employee.unavailable.push({
    date: entry.date,
    start: entry.start,
    end: entry.end,
    late: isEntryLate(entry, period, settings, todayText),
    repeatUntil: entry.repeatUntil || null,
    note: entry.note || "",
  });
}

// Takes the matching entry out of employee.unavailable.
function removeUnavailable(employee, entry, period, settings, todayText) {
  if (isEntryClosed(entry, period, settings, todayText)) {
    throw new Error("Availability for this period is closed");
  }
  const list = employee.unavailable || [];
  const index = list.findIndex((u) => isSameEntry(u, entry));
  if (index === -1) {
    throw new Error("That time isn't marked");
  }
  list.splice(index, 1);
}

// true if the employee marked any time that clashes with the shift, otherwise false.
// shift only needs date, start and end.
function isUnavailableFor(employee, shift) {
  return (employee.unavailable || []).some((u) => entryCoversDate(u, shift.date) &&
          (u.start === null || (u.start < shift.end && shift.start < u.end)));
}

// ===== Weekly repeats (written by Claude) =====

// Every date an entry falls on: one date, or one per week for a repeat.
function entryDates(entry) {
  const dates = [entry.date];
  if (!entry.repeatUntil) {
    return dates;
  }
  let date = dateFromText(entry.date);
  while (true) {
    date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7); // a week later
    const text = textFromDate(date);
    if (text > entry.repeatUntil) {
      return dates;
    }
    dates.push(text);
  }
}

// The last day an entry could matter. After it, the entry drops off "My times".
function entryLastDate(entry) {
  return entry.repeatUntil || entry.date;
}

// Throws an Error if the repeat's end date doesn't make sense. Fine if it doesn't repeat.
function checkRepeat(entry) {
  if (!entry.repeatUntil) {
    return;
  }
  if (entry.repeatUntil <= entry.date) {
    throw new Error("The repeat must end after its first day");
  }
  // "2027-01-12" → "2028-01-12": the same day next year.
  const yearLater = `${Number(entry.date.slice(0, 4)) + 1}${entry.date.slice(4)}`;
  if (entry.repeatUntil > yearLater) {
    throw new Error("A repeat can last at most a year");
  }
}

// A repeat is late if ANY of its dates would be late. Closed works the same way.
function isEntryLate(entry, period, settings, todayText) {
  return entryDates(entry).some((date) => isLateChange(date, period, settings, todayText));
}

function isEntryClosed(entry, period, settings, todayText) {
  return entryDates(entry).some((date) => isAvailabilityClosed(date, period, settings, todayText));
}

// Same day, times and repeat? (The note doesn't matter.)
// `|| null` makes a missing repeatUntil count the same as null.
function isSameEntry(a, b) {
  return a.date === b.date && a.start === b.start && a.end === b.end &&
    (a.repeatUntil || null) === (b.repeatUntil || null);
}

// "2027-01-19 is already marked preferred. Remove that first." Names the first day both cover.
function overlapMessage(entry, other, otherKind) {
  const date = entryDates(entry).find((d) => entryCoversDate(other, d)) || entry.date;
  return `${date} is already marked ${otherKind}. Remove that first.`;
}

// ===== Preferred times (written by Claude) =====
// Like the unavailable rules, but for employee.preferred. Preferred is only a hint for the
// manager: nothing in claimShift, isUnavailableFor or shiftWarnings reads this list.

function checkPreferredEntry(employee, entry, period, settings, todayText) {
  if (!entry.date) {
    throw new Error("Pick a date");
  }
  if (entry.date < todayText) {
    throw new Error("You can't change a past date");
  }
  if ((entry.start === null) !== (entry.end === null)) {
    throw new Error("Pick a start and end time");
  }
  if (entry.start !== null && entry.end <= entry.start) {
    throw new Error("End time must be after start time");
  }
  checkRepeat(entry);
  if (isEntryClosed(entry, period, settings, todayText)) {
    throw new Error("Availability for this period is closed");
  }
  const clash = (employee.unavailable || []).find((u) => entriesOverlap(entry, u));
  if (clash) {
    throw new Error(overlapMessage(entry, clash, "unavailable"));
  }
}

function addPreferred(employee, entry, period, settings, todayText) {
  checkPreferredEntry(employee, entry, period, settings, todayText);
  if (!employee.preferred) {
    employee.preferred = [];
  }
  const same = employee.preferred.find((p) => isSameEntry(p, entry));
  if (same) {
    // Already marked, so don't add it twice. A new note replaces the old one, though.
    same.note = entry.note || same.note;
    return;
  }
  employee.preferred.push({
    date: entry.date,
    start: entry.start,
    end: entry.end,
    late: isEntryLate(entry, period, settings, todayText),
    repeatUntil: entry.repeatUntil || null,
    note: entry.note || "",
  });
}

function removePreferred(employee, entry, period, settings, todayText) {
  if (isEntryClosed(entry, period, settings, todayText)) {
    throw new Error("Availability for this period is closed");
  }
  const list = employee.preferred || [];
  const index = list.findIndex((p) => isSameEntry(p, entry));
  if (index === -1) {
    throw new Error("That time isn't marked");
  }
  list.splice(index, 1);
}

// Puts people in the order the shift form lists them: preferred, no preference, then off.
// Returns [{ person, preference, offDays, preferredDays }]. For several dates, someone off on
// any of them counts as off. start and end can be "" while the form is half filled in.
function sortedPeople(people, dates, start, end) {
  const wholeDay = !start || !end;
  const rows = people.map((person) => {
    const answers = dates.map((date) =>
      preferenceFor(person, { date, start: wholeDay ? null : start, end: wholeDay ? null : end }));
    const offDays = answers.filter((answer) => answer === "off").length;
    const preferredDays = answers.filter((answer) => answer === "preferred").length;
    let preference = "none";
    if (offDays > 0) {
      preference = "off";
    } else if (preferredDays > 0) {
      preference = "preferred";
    }
    return { person, preference, offDays, preferredDays };
  });
  const order = ["preferred", "none", "off"];
  return rows.sort((a, b) =>
    order.indexOf(a.preference) - order.indexOf(b.preference) || a.person.name.localeCompare(b.person.name));
}

// ===== YOUR TURN: three rules the availability pages are built on =====
// Write them in this order: each one uses the one before it.
// The tests are at the bottom of shifts.test.js. Run `node shifts.test.js`.
// Until you write them the page still works, but repeats only show on their first day,
// clashes aren't caught, and nobody sorts as preferred or off.

// 1. Does this entry fall on this date? Returns true or false.
//    entryCoversDate(everyTuesdayUntilMar30, "2027-01-19") → true
// TODO: right now this only handles one-day entries. Make it handle weekly repeats too.
// Hints:
// - No entry.repeatUntil (null or missing)? Then the line below is already the answer.
// - A repeat covers dateText when all three are true: it's on or after entry.date, it's on or
//   before entry.repeatUntil, and it's the same weekday. Date texts compare with <= and >=.
// - dateFromText(text).getDay() gives the weekday as a number. Compare the two dates' numbers.
function entryCoversDate(entry, dateText) {
  return entry.date === dateText;
}

// 2. Do two entries clash: at least one day in common, with times that overlap? true or false.
//    a or b can also be a shift, or { date, start: null, end: null } for a whole day.
// TODO: replace the placeholder.
// Hints:
// - Days: entryDates(a) lists a's dates. .some() with entryCoversDate tells you if b covers one.
// - Times: if either one has start === null it's a whole day, so the times always overlap.
// - Otherwise it's the check you wrote in isUnavailableFor: each starts before the other ends.
function entriesOverlap(a, b) {
  return false;
}

// 3. How does this person feel about working then? Returns "off", "preferred" or "none".
//    `when` is { date, start, end }: a shift, or null times to ask about the whole day.
// TODO: replace the placeholder.
// Hints:
// - Go through employee.unavailable with .some() and entriesOverlap. Any match means "off".
// - Then do the same with employee.preferred. Off comes first, so it wins.
// - Either list can be missing: (employee.preferred || []) gives an empty list instead.
function preferenceFor(employee, when) {
  return "none";
}

// ===== Grouped shifts (written by Claude) =====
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
    checkUnavailableEntry, addUnavailable, removeUnavailable, isUnavailableFor,
    entryDates, entryLastDate, checkRepeat, isEntryLate, isEntryClosed, checkPreferredEntry, addPreferred, removePreferred, sortedPeople,
    entryCoversDate, entriesOverlap, preferenceFor };
}

