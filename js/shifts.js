// Shift rules. Used by the web page (js/app.js) and by the tests (tests/shifts.test.js).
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

// shiftList is every shift, to check they aren't already working then. (= [] means "an empty
// list if nobody passes one".)
function claimShift(shift, employee, employees, shiftList = []) {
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
  if (hasOverlap(employee, shift, shiftList)) {
    throw new Error("You already work at that time");
  }
  shift.claimedBy = employee;
  shift.status = "pending";
}

// shiftList is every shift, to check the claimer wasn't given another one since they claimed.
function approveClaim(shift, shiftList = []) {
    if (shift.status !== "pending") {
        throw new Error("No claim to approve");
    }
    if (hasOverlap(shift.claimedBy, shift, shiftList)) {
        throw new Error(`${shift.claimedBy} already works at that time`);
    }
    shift.assignedTo = shift.claimedBy;
    shift.status = "scheduled";
    shift.claimedBy = null;
    shift.dropReason = null;
    shift.droppedBy = null;
    shift.dropWasEmergency = false;
}

// The manager says no to a claim (written by Claude). The shift needs cover again, and keeps
// who dropped it and why.
function declineClaim(shift) {
  if (shift.status !== "pending") {
    throw new Error("No claim to decline");
  }
  shift.claimedBy = null;
  shift.status = shift.assignedTo ? "offered" : "open";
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

// A change to this date now would be late: it's in a period whose due date has passed.
// period can be one period or a list of them. The page passes every period, so that dates in a
// schedule that's already out still count as late (or closed).
function isLateChange(dateText, period, settings, todayText) {
  const list = Array.isArray(period) ? period : [period];
  return list.some((p) => isInPeriod(dateText, p) && isPastDue(p, settings, todayText));
}

// Changes to this date are refused: they'd be late, and the manager closed late changes.
function isAvailabilityClosed(dateText, period, settings, todayText) {
  return isLateChange(dateText, period, settings, todayText) && !settings.allowLateChanges;
}

// ===== Availability rules =====
// You wrote these four. Claude added weekly repeats, notes, skipped dates, trimming and merging.
//
// Each employee has two lists of entries, employee.unavailable and employee.preferred:
//   { date: "2027-01-12", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] }
//       ← the whole day
//   { date: "2027-01-12", start: "09:00", end: "12:00", late: true, repeatUntil: "2027-03-30", note: "Class", skipDates: ["2027-01-19"] }
//       ← 9:00 to 12:00 every Tuesday (Jan 12 is one) until Mar 30, except Jan 19. One entry.
// The page sends the same thing without late and skipDates. repeatUntil, note and skipDates
// can be missing.
//
// Which dates can change: never past ones, and not closed ones. A repeat isn't blocked by them:
// they're skipped and the rest changes. splitDates (yours, further down) sorts them out.

// Throws an Error if the entry can't be added. Returns nothing if it's fine.
// planAvailability works on a copy, so a problem with one day saves none.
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
  if (entryLastDate(entry) > lastMarkableDate(todayText)) {
    throw new Error("You can only mark up to a year ahead");
  }
  const { open } = splitDates(entry, period, settings, todayText);
  if (open.length === 0) {
    throw new Error("Availability for this period is closed");
  }
}

// Checks the entry, then adds it to employee.unavailable. Unavailable times it touches are joined
// with it, and preferred times it overlaps are trimmed. Returns the closed dates it skipped.
function addUnavailable(employee, entry, period, settings, todayText) {
  checkUnavailableEntry(employee, entry, period, settings, todayText);
  const { closed, open } = splitDates(entry, period, settings, todayText);
  employee.preferred = cutFromList(employee.preferred || [], entry, open, period, settings, todayText);
  employee.unavailable = mergeIntoList(employee.unavailable || [], entry, open, period, settings, todayText);
  return closed;
}

// Takes the matching entry out of employee.unavailable, from today on. Returns the closed dates
// it had to leave alone.
function removeUnavailable(employee, entry, period, settings, todayText) {
  return removeEntry(employee.unavailable || [], entry, period, settings, todayText);
}

// true if the employee marked any time that clashes with the shift, otherwise false.
// shift only needs date, start and end.
function isUnavailableFor(employee, shift) {
  return (employee.unavailable || []).some((u) => entryCoversDate(u, shift.date) &&
          (u.start === null || (u.start < shift.end && shift.start < u.end)));
}

// ===== Weekly repeats (written by Claude) =====

// Every date an entry falls on: one date, or one per week for a repeat.
// Dates in skipDates are left out.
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
    if (!(entry.skipDates || []).includes(text)) {
      dates.push(text);
    }
  }
}

// A copy of a repeat that covers only some of its dates. `dates` is sorted, with at least one.
// It starts on the first and ends on the last; any weeks missing in between go in skipDates.
function partOfEntry(entry, dates) {
  const last = dates[dates.length - 1];
  const part = {
    ...entry,
    date: dates[0],
    repeatUntil: dates.length > 1 ? last : null, // one date isn't a repeat any more
    skipDates: [],
  };
  // If nothing was cut off the end, keep the end date the person picked ("until Mar 31").
  const all = entryDates(entry);
  if (dates.length > 1 && last === all[all.length - 1]) {
    part.repeatUntil = entry.repeatUntil;
  }
  // With skipDates empty, entryDates lists every week, so what's not in `dates` is a gap.
  part.skipDates = entryDates(part).filter((date) => !dates.includes(date));
  return part;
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
}

// The last date anyone can mark: the same day next year. "2026-12-22" → "2027-12-22"
function lastMarkableDate(todayText) {
  return `${Number(todayText.slice(0, 4)) + 1}${todayText.slice(4)}`;
}

// A repeat is late if ANY of its dates would be late.
function isEntryLate(entry, period, settings, todayText) {
  return entryDates(entry).some((date) => isLateChange(date, period, settings, todayText));
}

// Same day, times and repeat? (The note doesn't matter.)
// `|| null` makes a missing repeatUntil count the same as null.
function isSameEntry(a, b) {
  return a.date === b.date && a.start === b.start && a.end === b.end &&
    (a.repeatUntil || null) === (b.repeatUntil || null);
}

// ===== trim and merge two times =====
// These two decide what happens when a new time meets an old one on the same day.
// `time`, `cut`, `a` and `b` are all { start, end } with real times like "13:00", never null:
// a whole day arrives as 00:00 to 23:59. The tests are at the bottom of tests/shifts.test.js.

// 1. What's left of `time` after taking `cut` out of it? Returns a list of { start, end }.
//    cutFromList (below) uses it when the new entry is the OTHER type.
//    subtractTime({ start: "13:00", end: "17:00" }, { start: "11:00", end: "14:00" })
//      → [{ start: "14:00", end: "17:00" }]
//    A cut in the middle leaves two pieces, and a cut that covers everything leaves [].
function subtractTime(time, cut) {
  // No overlap: nothing is cut, so all of time is left
  if (!(time.start < cut.end && cut.start < time.end)) {
    return [{ start: time.start, end: time.end }];
  }

  const pieces = [];

  // Anything left before the cut?
  if (time.start < cut.start) {
    pieces.push({ start: time.start, end: cut.start });
  }

  // Anything left after the cut?
  if (cut.end < time.end) {
    pieces.push({ start: cut.end, end: time.end });
  }

  return pieces;
}

// 2. Join two times into one, if they overlap or touch. Returns { start, end }, or null if
//    there's a gap between them.
//    mergeIntoList (below) uses it when the new entry is the SAME type.
//    mergeTimes({ start: "13:00", end: "17:00" }, { start: "15:00", end: "18:00" })
//      → { start: "13:00", end: "18:00" }
function mergeTimes(a, b) {
  if (a.end < b.start || b.end < a.start) {
    return null;
  }

  const earlier = a.start < b.start ? a.start : b.start;   // "if a is before b, use a, otherwise b"
  const later   = a.end > b.end ? a.end : b.end;

  return { start: earlier, end: later };
}

// ===== Helpers for trimming and merging =====

const DAY_START = "00:00";
const DAY_END = "23:59";

// An entry's times, with a whole day written out as 00:00 to 23:59 so it can be cut or joined.
function realTimes(entry) {
  return entry.start === null ? { start: DAY_START, end: DAY_END } : { start: entry.start, end: entry.end };
}

// The other way: 00:00 to 23:59 is stored as a whole day (null and null).
function tidyTimes(time) {
  const isWholeDay = time.start === DAY_START && time.end === DAY_END;
  return isWholeDay ? { start: null, end: null } : { start: time.start, end: time.end };
}

// "Class" and "Dentist" → "Class; Dentist". Empty notes and doubles are left out.
function joinNotes(a, b) {
  const notes = [...(a || "").split("; "), ...(b || "").split("; ")].filter((note) => note !== "");
  return [...new Set(notes)].join("; "); // a Set keeps each note once
}

// ===== Saving and removing entries (written by Claude) =====
// These work on either list, so unavailable and preferred times follow the same rules.

// Cuts a new entry's time out of a list of the OTHER type, on `dates` (its open dates). Returns
// a new list: the old entries aren't changed, so a preview can be thrown away.
function cutFromList(list, entry, dates, period, settings, todayText) {
  const result = [];
  for (const old of list) {
    // The old entry's dates that lose time. None if the times don't overlap.
    const hit = entriesOverlap(old, entry) ? entryDates(old).filter((date) => dates.includes(date)) : [];
    if (hit.length === 0) {
      result.push(old);
      continue; // on to the next old entry
    }
    // The dates that stay as they were: other weeks, and past or closed ones.
    const rest = entryDates(old).filter((date) => !hit.includes(date));
    if (rest.length > 0) {
      result.push(partOfEntry(old, rest));
    }
    // A repeat has the same time every week, so what's left is the same for every date.
    const pieces = subtractTime(realTimes(old), realTimes(entry)).map(tidyTimes);
    const everyDate = hit.length === splitDates(old, period, settings, todayText).open.length;
    for (const piece of pieces) {
      if (everyDate) {
        result.push({ ...partOfEntry(old, hit), ...piece }); // still one repeat, with a new time
      } else {
        for (const date of hit) {
          result.push({ ...partOfEntry(old, [date]), ...piece }); // a one-day entry
        }
      }
    }
  }
  return result;
}

// Same time and note? Then they say the same thing about a day.
function saysTheSame(a, b) {
  return a.start === b.start && a.end === b.end && (a.note || "") === (b.note || "");
}

// What one day looks like once the new entry joins the ones it overlaps or touches.
// Returns { date, start, end, note, joined }, where joined lists the old entries that joined.
function joinDay(list, entry, date) {
  const sameDay = list.filter((old) => entryCoversDate(old, date));
  let time = realTimes(entry);
  const joined = [];
  // Joining makes the time longer, so it may now reach an entry it missed before.
  // Keep going around until nothing more joins.
  let foundOne = true;
  while (foundOne) {
    foundOne = false;
    for (const old of sameDay) {
      const longer = joined.includes(old) ? null : mergeTimes(time, realTimes(old));
      if (longer) {
        time = longer;
        joined.push(old);
        foundOne = true;
      }
    }
  }
  let note = "";
  for (const old of joined) {
    // Marking exactly the same time with a new note replaces the old note.
    const isReplaced = entry.note && old.start === entry.start && old.end === entry.end;
    note = isReplaced ? note : joinNotes(note, old.note);
  }
  return { date, ...tidyTimes(time), note: joinNotes(note, entry.note), joined };
}

// Adds a new entry to a list of the SAME type, on `dates` (its open dates), joining it with the
// times it overlaps or touches. Returns a new list, like cutFromList.
function mergeIntoList(list, entry, dates, period, settings, todayText) {
  const newEntry = { ...entry, ...tidyTimes(realTimes(entry)) };
  // Leave out days where an old entry already says it all.
  const days = dates
    .map((date) => joinDay(list, newEntry, date))
    .filter((day) => !(day.joined.length === 1 && saysTheSame(day.joined[0], day)));

  // 1. Take those days out of the old entries that joined.
  const result = [];
  for (const old of list) {
    const taken = days.filter((day) => day.joined.includes(old)).map((day) => day.date);
    const rest = entryDates(old).filter((date) => !taken.includes(date));
    if (taken.length === 0) {
      result.push(old);
    } else if (rest.length > 0) {
      result.push(partOfEntry(old, rest));
    }
  }

  // 2. Put them back with their joined times. `save` stores some days as one entry (a repeat, if
  //    there are several). `base` is the entry whose dates they are.
  let left = days;
  const save = (base, group) => {
    if (group.length === 0) {
      return;
    }
    const part = partOfEntry(base, group.map((day) => day.date));
    result.push({
      date: part.date,
      start: group[0].start,
      end: group[0].end,
      late: isEntryLate(part, period, settings, todayText) || group.some((day) => day.joined.some((old) => old.late)),
      repeatUntil: part.repeatUntil,
      note: group[0].note,
      skipDates: part.skipDates,
    });
    left = left.filter((day) => !group.includes(day));
  };
  const allTheSame = (group) => group.every((day) => saysTheSame(day, group[0]));

  if (allTheSame(days)) {
    save(newEntry, days); // the usual case: one entry
    return result;
  }
  // The weeks where the new repeat didn't change stay one repeat.
  save(newEntry, left.filter((day) => saysTheSame(day, newEntry)));
  // An old repeat that changed the same way on every date stays a repeat too.
  for (const old of list) {
    const group = left.filter((day) => day.joined.includes(old));
    const openCount = splitDates(old, period, settings, todayText).open.length;
    if (group.length > 1 && group.length === openCount && allTheSame(group)) {
      save(old, group);
    }
  }
  // Anything else is a one-day entry.
  for (const day of left) {
    save(newEntry, [day]);
  }
  return result;
}

// Removes an entry from today on. Past dates stay as history and closed dates stay too, so a
// repeat may be cut short instead of disappearing. Returns the closed dates it left alone.
function removeEntry(list, entry, period, settings, todayText) {
  const index = list.findIndex((e) => isSameEntry(e, entry));
  if (index === -1) {
    throw new Error("That time isn't marked");
  }
  const { past, closed, open } = splitDates(list[index], period, settings, todayText);
  if (open.length === 0) {
    throw new Error(closed.length > 0 ? "Availability for this period is closed" : "You can't change a past date");
  }
  const keep = [...past, ...closed].sort();
  if (keep.length === 0) {
    list.splice(index, 1);
  } else {
    list[index] = partOfEntry(list[index], keep);
  }
  return closed;
}

// ===== Planning a change =====
// Saving takes two steps, so the employee can look before anything changes:
//   1. planAvailability works everything out on copies. The page shows plan.changes.
//   2. applyPlan puts the result on the employee, once they confirm.

// kind is "unavailable" or "preferred", and entries is a list, one per day (or weekly repeat).
// replacing is { kind, entry } when an entry is being edited, or null when adding.
// Returns { unavailable, preferred, changes, skipped }: the two new lists, what's different (see
// availabilityChanges), and the closed dates that were left alone. Throws if something is wrong.
function planAvailability(employee, kind, entries, replacing, period, settings, todayText) {
  // Work on a copy. Adding and removing would otherwise change the real lists.
  const copy = {
    ...employee,
    unavailable: [...(employee.unavailable || [])],
    preferred: [...(employee.preferred || [])],
  };
  const skipped = [];
  if (replacing) {
    const remove = replacing.kind === "preferred" ? removePreferred : removeUnavailable;
    skipped.push(...remove(copy, replacing.entry, period, settings, todayText));
  }

  // Functions are values too, so we can pick which one to use and call it below.
  const add = kind === "preferred" ? addPreferred : addUnavailable;
  let savedOne = false;
  for (const entry of entries) {
    const { closed, open } = splitDates(entry, period, settings, todayText);
    if (open.length === 0 && closed.length > 0) {
      skipped.push(...closed); // every date is closed, so there's nothing to save
    } else {
      skipped.push(...add(copy, entry, period, settings, todayText));
      savedOne = true;
    }
  }
  if (!savedOne) {
    throw new Error("Availability for this period is closed");
  }

  const changes = availabilityChanges(employee, copy);
  // Show the type they're marking first. (sort puts smaller numbers first; true counts as 1.)
  changes.sort((a, b) => (a.kind !== kind) - (b.kind !== kind));
  return {
    unavailable: copy.unavailable,
    preferred: copy.preferred,
    changes,
    skipped: [...new Set(skipped)].sort(), // a Set drops dates that are in twice
  };
}

// Saves a plan from planAvailability.
function applyPlan(employee, plan) {
  employee.unavailable = plan.unavailable;
  employee.preferred = plan.preferred;
}

// What's different between two versions of an employee, day by day. Returns a list of
// { kind, dates, from, to }: on these dates, the times in `from` became the times in `to`.
// Nothing in from means added; nothing in to means removed. Days that change the same way
// are one item. e.g. { kind: "unavailable", dates: ["2027-01-12"],
//   from: [{ start: "13:00", end: "17:00", note: "", late: false }], to: [{ start: "14:00", ... }] }
function availabilityChanges(before, after) {
  const changes = [];
  for (const kind of ["unavailable", "preferred"]) {
    const oldList = before[kind] || [];
    const newList = after[kind] || [];
    const byKey = {}; // the change as text → its item, to find days that change the same way
    const dates = [...new Set([...oldList, ...newList].flatMap(entryDates))].sort();
    for (const date of dates) {
      const oldTimes = timesOnDate(oldList, date);
      const newTimes = timesOnDate(newList, date);
      // Leave out times that are in both.
      const from = oldTimes.filter((time) => !newTimes.some((other) => saysTheSame(time, other)));
      const to = newTimes.filter((time) => !oldTimes.some((other) => saysTheSame(time, other)));
      if (from.length === 0 && to.length === 0) {
        continue;
      }
      const key = JSON.stringify([from, to]);
      if (!byKey[key]) {
        byKey[key] = { kind, dates: [], from, to };
        changes.push(byKey[key]);
      }
      byKey[key].dates.push(date);
    }
  }
  return changes;
}

// A list's times on one date, earliest first, with only the fields a change needs.
function timesOnDate(list, date) {
  return list
    .filter((entry) => entryCoversDate(entry, date))
    .map((entry) => ({ start: entry.start, end: entry.end, note: entry.note || "", late: Boolean(entry.late) }))
    .sort((a, b) => (a.start || "").localeCompare(b.start || ""));
}

// ===== Confirming availability =====
// employee.confirmations is a list with one item per period they confirmed:
//   { periodStart: "2027-01-11", confirmedOn: "2026-12-30", late: false }

// Records that this person's availability for the period is complete. Confirming after the due
// date is allowed, and marked late. Confirming twice keeps the first one.
function confirmAvailability(employee, period, settings, todayText) {
  if (!employee.confirmations) {
    employee.confirmations = [];
  }
  if (employee.confirmations.some((c) => c.periodStart === period.start)) {
    return;
  }
  employee.confirmations.push({
    periodStart: period.start,
    confirmedOn: todayText,
    late: isPastDue(period, settings, todayText),
  });
}

// ===== Preferred times  =====
// Like the unavailable rules, but for employee.preferred. Preferred is only a hint for the
// manager: nothing in claimShift, isUnavailableFor or shiftWarnings reads this list.

// The same checks as for an unavailable time.
function checkPreferredEntry(employee, entry, period, settings, todayText) {
  checkUnavailableEntry(employee, entry, period, settings, todayText);
}

function addPreferred(employee, entry, period, settings, todayText) {
  checkPreferredEntry(employee, entry, period, settings, todayText);
  const { closed, open } = splitDates(entry, period, settings, todayText);
  employee.unavailable = cutFromList(employee.unavailable || [], entry, open, period, settings, todayText);
  employee.preferred = mergeIntoList(employee.preferred || [], entry, open, period, settings, todayText);
  return closed;
}

function removePreferred(employee, entry, period, settings, todayText) {
  return removeEntry(employee.preferred || [], entry, period, settings, todayText);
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

// ===== The rules the availability pages are built on =====

// Does this entry fall on this date? Returns true or false.
// entryCoversDate(everyTuesdayUntilMar30, "2027-01-19") → true
function entryCoversDate(entry, dateText) {
  // One-day entry: covers only its own date
  if (!entry.repeatUntil) {
    return entry.date === dateText;
  }
  // A skipped week
  if ((entry.skipDates || []).includes(dateText)) {
    return false;
  }
  // Weekly repeat: within the range, and on the same weekday
  return (
    dateText >= entry.date &&
    dateText <= entry.repeatUntil &&
    dateFromText(dateText).getDay() === dateFromText(entry.date).getDay()
  );
}

// A person's entries on one day, repeats included: { off: [...], preferred: [...] }.
function entriesOn(person, dateText) {
  return {
    off: (person.unavailable || []).filter((u) => entryCoversDate(u, dateText)),
    preferred: (person.preferred || []).filter((p) => entryCoversDate(p, dateText)),
  };
}

// Do two entries clash: at least one day in common, with times that overlap? true or false.
// a or b can also be a shift, or { date, start: null, end: null } for a whole day.
function entriesOverlap(a, b) {
  // 1. No day in common -> no clash
  const shareADay = entryDates(a).some((d) => entryCoversDate(b, d));
  if (!shareADay) {
    return false;
  }
  // 2. Same day, and either is all day -> clash
  if (a.start === null || b.start === null) {
    return true;
  }
  // 3. Same day -> clash only if the times overlap
  return a.start < b.end && b.start < a.end;
}

// How does this person feel about working then? Returns "off", "preferred" or "none".
// `when` is { date, start, end }: a shift, or null times to ask about the whole day.
function preferenceFor(employee, when) {
  if ((employee.unavailable || []).some((u) => entriesOverlap(u, when))) {
    return "off";
  }
  if ((employee.preferred || []).some((p) => entriesOverlap(p, when))) {
    return "preferred";
  }
  return "none";
}

// Which of an entry's dates can still change? Returns three lists:
// { past: [...], closed: [...], open: [...] }
// Adding, removing and editing all use this. Only the open dates change: past ones are
// history, and closed ones are reported to the employee as skipped.
// e.g. every Tuesday from Dec 29 to Feb 2, on Jan 8, with Jan 11-24 closed:
//   { past: ["2026-12-29", "2027-01-05"], closed: ["2027-01-12", "2027-01-19"],
//     open: ["2027-01-26", "2027-02-02"] }
function splitDates(entry, period, settings, todayText) {
  const past = [];
  const closed = [];
  const open = [];

  for (const date of entryDates(entry)) {
    if (date < todayText) {
      past.push(date);
    } else if (isAvailabilityClosed(date, period, settings, todayText)) {
      closed.push(date);
    } else {
      open.push(date);
    }
  }

  return { past, closed, open };
}

// Has this person confirmed their availability for this period? (written by Claude)
// Returns "confirmed", "late" (they confirmed after the due date) or "missing".
// The reminder banner and the manager's Confirmed list both use this.
function confirmationStatus(employee, period) {
  const confirmation = (employee.confirmations || []).find((c) => c.periodStart === period.start);
  if (!confirmation) {
    return "missing"; // .find() gave undefined: they haven't confirmed this period
  }
  return confirmation.late ? "late" : "confirmed";
}

// ===== Grouped shifts =====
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

// ===== The Schedule Builder's basic rules =====
// periods is a list like [{ start: "2027-01-11", days: 14, status: "draft", publishedOn: null }].
// The bigger Builder rules (starting a period, auto-fill, publishing) are in js/schedule.js.

// The shifts employees may see: only those in a published period (written by Claude).
// .some() is true if at least one period passes the test.
function visibleShifts(shiftList, periods) {
  return shiftList.filter((shift) =>
    periods.some((period) => period.status === "published" && isInPeriod(shift.date, period)));
}

// Does this person already work another shift at an overlapping time? (written by Claude)
// Times that only touch (one ends at 15:30, the next starts at 15:30) don't overlap.
function hasOverlap(name, shift, shiftList) {
  return shiftList.some((other) =>
    other.id !== shift.id &&
    other.assignedTo === name &&
    other.date === shift.date &&
    other.start < shift.end && shift.start < other.end);
}

// ----- canWork -----
// tests/shifts.test.js already has tests for it. Run `node tests/shifts.test.js` until they all PASS.

// Could this person take this spot? Returns true or false. Auto-fill asks this for every person.
// canWork(ben, openSpot, shifts) → true
// Hints:
//   1. The role: person.roles is a list. Which list method tells you if it holds shift.role?
//   2. Availability: isUnavailableFor(person, shift) is yours already. You want the opposite.
//   3. Overlaps: hasOverlap(person.name, shift, shiftList) is true if they're already busy.
//   All three must be OK. You can return false early, or join them with &&.
function canWork(person, shift, shiftList) {
    return person.roles.includes(shift.role) && !hasOverlap(person.name, shift, shiftList) 
    && !isUnavailableFor(person, shift);
}

// ===== Undo after Remove =====

// Puts back a shift that removeShift took out. The shift keeps its old id.
function restoreShift(shiftList, shift) {
  if (shiftList.some((s) => s.id === shift.id)) {
    throw new Error("That shift is already back");
  }
  shiftList.push(shift);
}

// ===== addShift and removeShift =====
// tests/shifts.test.js already has tests for these. Run `node tests/shifts.test.js` until they all PASS.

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

// Lets Node's require() use these functions (see tests/shifts.test.js).
// Browsers skip this because `module` doesn't exist there.
if (typeof module !== "undefined") {
  module.exports = { dropShift, claimShift, approveClaim, cancelDrop, checkShiftDetails, editShift, addShift, removeShift, datesInRange, shiftWarnings, groupShifts, filledCount, restoreShift,
    periodEndDate, availabilityDueDate, isInPeriod, isPastDue, isLateChange, isAvailabilityClosed,
    checkUnavailableEntry, addUnavailable, removeUnavailable, isUnavailableFor,
    entryDates, entryLastDate, checkRepeat, isEntryLate, checkPreferredEntry, addPreferred, removePreferred, sortedPeople,
    partOfEntry, lastMarkableDate, confirmAvailability,
    entriesOn, entryCoversDate, entriesOverlap, preferenceFor, splitDates, confirmationStatus,
    subtractTime, mergeTimes, realTimes, tidyTimes, joinNotes, cutFromList, mergeIntoList,
    planAvailability, applyPlan, availabilityChanges,
    visibleShifts, hasOverlap, declineClaim, canWork, dateFromText, textFromDate };
}

