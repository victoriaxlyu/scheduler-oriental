// Schedule Builder rules, written by Claude: periods, templates, copying, auto-fill and publishing.
// Used by the web page (js/builder.js, js/app.js) and by the tests (tests/schedule.test.js).
// The rule for who can take a spot, canWork, is yours: it's in js/shifts.js.
//
// A period:   { start: "2027-01-11", days: 14, status: "draft" or "published", publishedOn: null }
// A template: { id: 1, weekdays: [1, 2, 3, 4, 5], start: "10:30", end: "15:30", role: "kitchen",
//               usualPeople: ["Amy", null] }   ← 2 people needed: Amy, plus one open spot

// In the browser, everything in js/shifts.js is already loaded. In Node, this line loads it
// and makes its functions available here by name, the same way.
if (typeof module !== "undefined") {
  Object.assign(globalThis, require("./shifts.js"));
}

// ===== Periods =====

// The date `count` days after dateText. JavaScript rolls Jan 32 over to Feb 1 for us.
function dateAfter(dateText, count) {
  const date = dateFromText(dateText);
  return textFromDate(new Date(date.getFullYear(), date.getMonth(), date.getDate() + count));
}

// Every date in the period, in order.
function periodDates(period) {
  const dates = [];
  for (let i = 0; i < period.days; i++) {
    dates.push(dateAfter(period.start, i));
  }
  return dates;
}

// The month most of the period's days are in, like "2027-01". A tie goes to the earlier month.
// The Availability calendars open on it: a period from Dec 28 to Jan 10 is mostly about January.
function mainMonth(period) {
  const counts = {}; // how many days are in each month, like { "2026-12": 4, "2027-01": 10 }
  for (const date of periodDates(period)) {
    const month = date.slice(0, 7);
    counts[month] = (counts[month] || 0) + 1;
  }
  return Object.keys(counts).reduce((best, month) => (counts[month] > counts[best] ? month : best));
}

// The first Monday after dateText.
function nextMonday(dateText) {
  const weekday = dateFromText(dateText).getDay(); // Sunday is 0
  return dateAfter(dateText, (8 - weekday) % 7 || 7); // on a Monday, a whole week later
}

// The Monday of dateText's week (Monday to Sunday).
function mondayOf(dateText) {
  const daysSinceMonday = (dateFromText(dateText).getDay() + 6) % 7;
  return dateAfter(dateText, -daysSinceMonday);
}

// The first period's start date, asked once when the cafe is new. Weeks start on Monday everywhere in the app,
// so another day means the Monday of that week.
function setFirstPeriodStart(settings, dateText) {
  if (!dateText) {
    throw new Error("Pick the date your first schedule starts");
  }
  settings.firstPeriodStart = mondayOf(dateText);
}

// The draft that would come after the last period. It isn't added to the list.
// With no periods yet, it's the first one: on the date the manager picked, or next Monday until they do.
function nextPeriod(periods, settings, todayText = textFromDate(new Date())) {
  const last = periods[periods.length - 1]; // the list is in date order
  return {
    start: last ? dateAfter(last.start, last.days) : settings.firstPeriodStart || nextMonday(todayText),
    days: settings.periodDays,
    status: "draft",
    publishedOn: null,
  };
}

// The period employees mark availability for: the first one after today whose schedule isn't
// out yet. If the manager hasn't started it, it's the one that would come next.
function findUpcomingPeriod(periods, settings, todayText) {
  return periods.find((period) => period.start > todayText && period.status === "draft") || nextPeriod(periods, settings, todayText);
}

// The period a date is in, or null.
function periodForDate(periods, dateText) {
  return periods.find((period) => isInPeriod(dateText, period)) || null;
}

function shiftsInPeriod(shiftList, period) {
  return shiftList.filter((shift) => isInPeriod(shift.date, period));
}

// weeks and releaseDaysBefore are numbers from the Settings form. A new length only matters
// for periods started afterwards.
function setPeriodSettings(settings, { weeks, releaseDaysBefore }) {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 8) {
    throw new Error("Enter a length of 1 to 8 weeks");
  }
  if (!Number.isInteger(releaseDaysBefore) || releaseDaysBefore < 0) {
    throw new Error("Enter a whole number of days, 0 or more");
  }
  settings.periodDays = weeks * 7;
  settings.releaseDaysBefore = releaseDaysBefore;
}

// ===== Templates =====

// Throws an Error if the template doesn't make sense.
function checkTemplate(template, employees, roles) {
  if (template.weekdays.length === 0) {
    throw new Error("Pick at least one day");
  }
  // The rest are the same checks as for a shift, so borrow them. Any date will do.
  checkShiftDetails({ ...template, date: "2027-01-01", assignedTo: template.usualPeople }, employees, roles);
}

function addTemplate(templates, template, employees, roles) {
  checkTemplate(template, employees, roles);
  const id = templates.length === 0 ? 1 : Math.max(...templates.map((t) => t.id)) + 1;
  const added = { ...template, id };
  templates.push(added);
  return added;
}

function updateTemplate(templates, id, template, employees, roles) {
  const index = templates.findIndex((t) => t.id === id);
  if (index === -1) {
    throw new Error("Template not found");
  }
  checkTemplate(template, employees, roles);
  templates[index] = { ...template, id };
}

function removeTemplate(templates, id) {
  const index = templates.findIndex((t) => t.id === id);
  if (index === -1) {
    throw new Error("Template not found");
  }
  templates.splice(index, 1);
}

// ===== Filling a new period =====
// These make a list of shift details, in the shape addShift takes. Nothing is saved yet.
// Someone who is off is kept, and flagged in the Builder. Someone who no longer has the role
// is replaced by an open spot (null) and listed in lostRole, so the manager can be told.

// Returns the name if they still have the role. Otherwise notes it in lostRole and returns null.
function keepIfRole(name, role, date, employees, lostRole) {
  if (name === null) {
    return null;
  }
  const person = employees.find((e) => e.name === name);
  if (person && person.roles.includes(role)) {
    return name;
  }
  lostRole.push({ name, role, date });
  return null;
}

function shiftsFromTemplates(period, templates, employees) {
  const details = [];
  const lostRole = [];
  for (const date of periodDates(period)) {
    const weekday = dateFromText(date).getDay(); // Sunday 0 ... Saturday 6
    for (const template of templates.filter((t) => t.weekdays.includes(weekday))) {
      const { start, end, role } = template;
      const assignedTo = template.usualPeople.map((name) => keepIfRole(name, role, date, employees, lostRole));
      details.push({ date, start, end, role, assignedTo });
    }
  }
  return { details, lostRole };
}

// Copies fromPeriod's shifts onto toPeriod's dates. Drops and claims aren't copied: whoever is
// assigned now is who gets the shift.
function copyDetails(fromPeriod, toPeriod, shiftList, employees, roles) {
  const details = [];
  const lostRole = [];
  const missingRoles = [];
  periodDates(toPeriod).forEach((date, i) => {
    // Day 0 copies day 0, day 1 copies day 1... % starts again at 0 when a longer period runs out
    // of days to copy. Periods are whole weeks, so the weekdays always match.
    const fromDate = dateAfter(fromPeriod.start, i % fromPeriod.days);
    for (const shift of shiftList.filter((s) => s.date === fromDate)) {
      const { start, end, role } = shift;
      if (!roles.includes(role)) {
        if (!missingRoles.includes(role)) {
          missingRoles.push(role);
        }
        continue;
      }
      details.push({ date, start, end, role, assignedTo: [keepIfRole(shift.assignedTo, role, date, employees, lostRole)] });
    }
  });
  return { details, lostRole, missingRoles };
}

// Starts the next period as a draft and fills it. how is "copy", "templates" or "empty".
// data is { templates, employees, roles, settings }.
function startPeriod(periods, shiftList, how, data) {
  const { templates, employees, roles, settings } = data;
  const period = nextPeriod(periods, settings);
  let filled = { details: [], lostRole: [] };
  if (how === "copy") {
    filled = copyDetails(periods[periods.length - 1], period, shiftList, employees, roles);
  } else if (how === "templates") {
    if (templates.length === 0) {
      throw new Error("Add a template first, in Settings");
    }
    filled = shiftsFromTemplates(period, templates, employees);
  }
  // Check everything first, so a problem adds nothing at all.
  for (const details of filled.details) {
    checkShiftDetails(details, employees, roles);
  }
  for (const details of filled.details) {
    addShift(shiftList, details, employees, roles);
  }
  periods.push(period);
  return { period, lostRole: filled.lostRole, missingRoles: filled.missingRoles || [] };
}

// Clears a draft so it can be started another way. Only the last one: clearing one in the
// middle would leave a gap.
function startOver(periods, shiftList, period) {
  if (period.status === "published") {
    throw new Error("This period is already published");
  }
  if (periods[periods.length - 1] !== period) {
    throw new Error("Only the last period can be cleared");
  }
  for (const shift of shiftsInPeriod(shiftList, period)) {
    removeShift(shiftList, shift.id);
  }
  periods.pop();
}

// ===== The Builder grid =====

// "13:30" → 13.5
function hoursFromTime(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours + minutes / 60;
}

// How many hours someone works in a period.
function hoursInPeriod(name, shiftList, period) {
  let total = 0;
  for (const shift of shiftsInPeriod(shiftList, period)) {
    if (shift.assignedTo === name) {
      total += hoursFromTime(shift.end) - hoursFromTime(shift.start);
    }
  }
  return total;
}

// What's wrong with who is on this shift: they're off, already busy, or don't have the role.
// An open spot has no problems (it's counted as open instead).
function shiftProblems(shift, shiftList, employees) {
  if (shift.assignedTo === null) {
    return [];
  }
  const problems = shiftWarnings({ ...shift, assignedTo: [shift.assignedTo] }, shiftList, employees, shift.id);
  const person = employees.find((e) => e.name === shift.assignedTo);
  if (!person || !person.roles.includes(shift.role)) {
    problems.push(`${shift.assignedTo} doesn't work ${shift.role}`);
  }
  return problems;
}

// ===== What each person sees =====

// A person's next shift: the earliest one that hasn't ended yet, or null. A shift they dropped
// still counts while they're assigned to it. nowTime is the time now, like "14:05".
function nextShiftFor(name, shiftList, todayText, nowTime) {
  const upcoming = shiftList
    .filter((s) => s.assignedTo === name && (s.date > todayText || (s.date === todayText && s.end > nowTime)))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  return upcoming[0] || null; // upcoming[0] is undefined when the list is empty
}

// The shifts that need someone and match this person's roles, from today on, in date order.
// Returns [{ shift, reason }]. reason is why they can't claim it: "unavailable", "busy", or null
// if they can.
function openShiftsFor(person, shiftList, todayText) {
  return shiftList
    .filter((s) => (s.status === "offered" || s.status === "open") && s.date >= todayText &&
      person.roles.includes(s.role) && s.assignedTo !== person.name && s.droppedBy !== person.name)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .map((shift) => {
      let reason = null;
      if (isUnavailableFor(person, shift)) {
        reason = "unavailable";
      } else if (hasOverlap(person.name, shift, shiftList)) {
        reason = "busy";
      }
      return { shift, reason };
    });
}

// The name of whoever dropped this shift, if this viewer may see it, or null.
// Only a sick or emergency drop takes the person off the shift, so naming them would tell
// coworkers they called in sick. The manager and the person themselves can still see it.
function droppedByFor(shift, viewer) {
  if (!shift.droppedBy) {
    return null;
  }
  const isSickCall = shift.dropWasEmergency || shift.assignedTo === null;
  if (isSickCall && viewer !== "Manager" && viewer !== shift.droppedBy) {
    return null;
  }
  return shift.droppedBy;
}

// How many hours of work are assigned on one day.
function hoursOnDate(shiftList, dateText) {
  let total = 0;
  for (const shift of shiftList) {
    if (shift.date === dateText && shift.assignedTo !== null) {
      total += hoursFromTime(shift.end) - hoursFromTime(shift.start);
    }
  }
  return total;
}

// ----- YOUR TURN: rankForShift -----
// tests/schedule.test.js already has tests for it. Run `node tests/schedule.test.js` until they all PASS.

// Who should work this shift? Returns every person as a row, best match first:
//   [{ person, group: "preferred", hours: 10 }, { person, group: "available", hours: 5 }, ...]
// group is one of these, in this order:
//   "current"    they're on this shift now (shift.assignedTo)
//   "preferred"  they marked this time as one they'd like
//   "available"  nothing against it
//   "busy"       they already work another shift then
//   "off"        they marked this time unavailable (even if they're busy too)
// Inside a group, the fewest hours come first. If those are the same, go by name.

function groupFor(person, shift, shiftList) {
  if (shift.assignedTo === person.name) return "current";
  if (preferenceFor(person, shift) === "off") return "off";
  if (hasOverlap(person.name, shift, shiftList)) return "busy";
  if (preferenceFor(person, shift) === "preferred") return "preferred";
  return "available";
}

function rankForShift(people, shift, shiftList, period) {
  const order = ["current", "preferred", "available", "busy", "off"];
  const rows = people.map((person) => ({
    person,
    group: groupFor(person, shift, shiftList),
    hours: hoursInPeriod(person.name, shiftList, period),
  }));
  rows.sort((a, b) =>
    order.indexOf(a.group) - order.indexOf(b.group) ||
    a.hours - b.hours ||
    a.person.name.localeCompare(b.person.name)
  );
  return rows;
}

// ===== Auto-fill =====
// isAble is a function that says whether someone can take a spot: isAble(person, shift, shiftList).
// The page passes in your canWork. (A function can be passed around like any other value.)

// Who should get this open spot? Returns a name, or null if nobody is able.
// People who prefer the time come first, then whoever has the fewest hours, then by name.
function pickForSpot(shift, people, shiftList, period, isAble) {
  const able = people.filter((person) => isAble(person, shift, shiftList));
  if (able.length === 0) {
    return null;
  }
  const rows = able.map((person) => ({
    name: person.name,
    // 0 sorts before 1, so people who prefer the time come first.
    order: preferenceFor(person, shift) === "preferred" ? 0 : 1,
    hours: hoursInPeriod(person.name, shiftList, period),
  }));
  // || moves on to the next comparison when the one before is 0 (a tie).
  rows.sort((a, b) => a.order - b.order || a.hours - b.hours || a.name.localeCompare(b.name));
  return rows[0].name;
}

// Fills the period's open spots from today on. Nobody already placed is moved.
// Returns { filled, openCount }: what it filled, and how many spots were open before.
function autoFill(shiftList, period, people, todayText, isAble) {
  let open = shiftsInPeriod(shiftList, period).filter((s) => s.assignedTo === null && s.status === "open" && s.date >= todayText);
  const openCount = open.length;
  const filled = [];
  try {
    while (open.length > 0) {
      // The hardest spot goes first: the one the fewest people can take. Count again each time,
      // because the last pick may have made someone busy.
      const rows = open.map((shift) => ({
        shift,
        count: people.filter((person) => isAble(person, shift, shiftList)).length,
      }));
      rows.sort((a, b) => a.count - b.count ||
        (a.shift.date + a.shift.start).localeCompare(b.shift.date + b.shift.start) || a.shift.id - b.shift.id);
      const { shift } = rows[0];
      const name = pickForSpot(shift, people, shiftList, period, isAble);
      if (name !== null) {
        shift.assignedTo = name;
        shift.status = "scheduled";
        filled.push({ id: shift.id, name, date: shift.date, start: shift.start, end: shift.end, role: shift.role });
      }
      open = open.filter((s) => s !== shift); // done with this spot, filled or not
    }
  } catch (error) {
    undoAutoFill(shiftList, filled); // put back anything already filled, then pass the error on
    throw error;
  }
  return { filled, openCount };
}

// Is this spot still the way Auto-fill left it? item is one from autoFill's filled list.
function isStillAutoFilled(shift, item) {
  return Boolean(shift) && shift.id === item.id && shift.status === "scheduled" && shift.assignedTo === item.name &&
    shift.date === item.date && shift.start === item.start && shift.end === item.end && shift.role === item.role;
}

// Reopens the spots Auto-fill filled, except any the manager has changed or removed since.
function undoAutoFill(shiftList, filled) {
  for (const item of filled) {
    const shift = shiftList.find((s) => s.id === item.id);
    if (isStillAutoFilled(shift, item)) {
      shift.assignedTo = null;
      shift.status = "open";
    }
  }
}

// ===== Publishing =====

// The day the schedule should come out: releaseDaysBefore days before the period starts.
function releaseDate(period, settings) {
  return dateAfter(period.start, -settings.releaseDaysBefore);
}

// Is a schedule due out? Returns null if not, or { period, dueOn, daysLate, started }.
// It looks at the earliest period that isn't published, even if it hasn't been started yet.
function publishReminder(periods, settings, todayText) {
  if (periods.length === 0 && !settings.firstPeriodStart) {
    return null; // a new cafe that hasn't picked its first date yet
  }
  const draft = periods.find((period) => period.status === "draft");
  const period = draft || nextPeriod(periods, settings, todayText);
  const dueOn = releaseDate(period, settings);
  if (todayText < dueOn) {
    return null;
  }
  // Subtracting dates gives milliseconds; 86400000 is one day. Math.round() is for the clock
  // change, when a day is 23 or 25 hours long.
  const daysLate = Math.round((dateFromText(todayText) - dateFromText(dueOn)) / 86400000);
  return { period, dueOn, daysLate, started: draft !== undefined };
}

// What the manager should look at before publishing. Nothing here stops them.
// openSpots: shifts with nobody. problems: [{ shift, text }]. unconfirmed: names.
function publishChecklist(period, shiftList, staff) {
  const inPeriod = shiftsInPeriod(shiftList, period)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)); // a new list, so sorting is safe
  return {
    openSpots: inPeriod.filter((s) => s.assignedTo === null),
    problems: inPeriod.flatMap((shift) => shiftProblems(shift, shiftList, staff).map((text) => ({ shift, text }))),
    unconfirmed: staff.filter((person) => confirmationStatus(person, period) === "missing").map((person) => person.name),
  };
}

function publishPeriod(period, todayText) {
  if (period.status === "published") {
    throw new Error("This period is already published");
  }
  period.status = "published";
  period.publishedOn = todayText;
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = {
    dateAfter, periodDates, mainMonth, nextMonday, mondayOf, setFirstPeriodStart, nextPeriod, findUpcomingPeriod, periodForDate, shiftsInPeriod, setPeriodSettings,
    checkTemplate, addTemplate, updateTemplate, removeTemplate,
    shiftsFromTemplates, copyDetails, startPeriod, startOver,
    hoursInPeriod, shiftProblems, pickForSpot, autoFill, isStillAutoFilled, undoAutoFill,
    releaseDate, publishReminder, publishChecklist, publishPeriod,
    hoursFromTime, nextShiftFor, openShiftsFor, droppedByFor, hoursOnDate, rankForShift,
  };
}
