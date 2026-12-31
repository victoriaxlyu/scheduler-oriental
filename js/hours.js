// Opening hours, and the day bar on the Availability page.
// Used by the web page (js/app.js, js/builder.js) and by the tests (tests/hours.test.js).
//
// Opening hours have one entry per weekday, numbered like getDay() gives (Sunday 0 ... Saturday 6):
//   { 0: { open: "11:30", close: "20:30" }, 1: { open: "10:30", close: "20:30" }, ..., 6: null }
// null means closed that day. Before the manager sets any hours, the whole thing is null.

// In the browser, js/schedule.js is already loaded. In Node, this line loads it.
if (typeof module !== "undefined") {
  Object.assign(globalThis, require("./shifts.js"), require("./schedule.js"));
}

const FULL_WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Checks a whole week from the Settings form, then saves a copy. Throws an Error if a day is wrong.
function setOpeningHours(settings, hours) {
  const checked = {};
  // Monday first, like the form, so the error is about the first wrong day the manager sees.
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    if (hours[day] === null) {
      checked[day] = null;
      continue;
    }
    const { open, close } = hours[day];
    if (!open || !close) {
      throw new Error(`Enter opening and closing times for ${FULL_WEEKDAY_NAMES[day]}, or mark it closed`);
    }
    // "HH:MM" times compare correctly as text: "10:30" < "20:30".
    if (close <= open) {
      throw new Error(`${FULL_WEEKDAY_NAMES[day]} must close after it opens`);
    }
    checked[day] = { open, close };
  }
  if (Object.values(checked).every((day) => day === null)) {
    throw new Error("Open at least one day");
  }
  settings.openingHours = checked;
}

// The times a day's bar runs between: { start, end }, or null for no bar.
// It's the opening hours, stretched if someone starts earlier or finishes later. A closed day has
// no bar, even if someone works then. dayShifts are that day's shifts.
// Until the manager sets the hours (openingHours is null), the bar is the whole day. Otherwise times for
// part of a day wouldn't show on the calendar at all: only all-day ones shade the cell.
function dayBarSpan(openingHours, dateText, dayShifts) {
  if (openingHours === null) {
    return { start: "00:00", end: "23:59" }; // how a whole day is written elsewhere (js/shifts.js)
  }
  const day = openingHours[dateFromText(dateText).getDay()];
  if (!day) {
    return null;
  }
  let start = day.open;
  let end = day.close;
  for (const shift of dayShifts) {
    if (shift.start < start) start = shift.start;
    if (shift.end > end) end = shift.end;
  }
  return { start, end };
}

// ----- Times in the availability form -----

// Rounds a typed time to the nearest quarter hour: "14:04" → "14:00". "23:59" stays, because that's how
// "to the end of the day" is written (js/shifts.js).
function snapTime(time) {
  if (!time || time === "23:59") {
    return time;
  }
  const [hours, minutes] = time.split(":").map(Number);
  const snapped = Math.min(Math.round((hours * 60 + minutes) / 15) * 15, 23 * 60 + 45);
  const two = (n) => String(n).padStart(2, "0");
  return `${two(Math.floor(snapped / 60))}:${two(snapped % 60)}`;
}

// What From and To start as: that day's opening hours. With no date yet, or a closed day, the first open
// day's (Monday first), so the boxes never fall back to the time it is now.
function defaultTimes(openingHours, dateText) {
  let day = null;
  if (openingHours !== null) {
    day = (dateText && openingHours[dateFromText(dateText).getDay()]) ||
      [1, 2, 3, 4, 5, 6, 0].map((number) => openingHours[number]).find(Boolean);
  }
  return day ? { start: day.open, end: day.close } : { start: "09:00", end: "17:00" };
}

// ----- dayBarSegments -----
// tests/hours.test.js already has tests for it. Run `node tests/hours.test.js` until they all PASS.

// Turns a day's marked times into colored pieces of the bar.
// entries is { off: [...], preferred: [...] }. Each one has a start and an end, both null for all day.
// span is what dayBarSpan returned: { start: "10:00", end: "20:00" }.
// Returns the off pieces, then the preferred ones, measured in percent of the bar:
//   off 12:00-15:00 → [{ kind: "off", left: 20, width: 30 }]
//   (12:00 is 2 of 10 hours in, so 20%. It lasts 3 of 10 hours, so 30%.)
//
// Hints, for each entry:
//   1. All day (start is null) covers the whole bar, so use span.start and span.end instead.
//   2. Cut off what sticks out: the piece starts at the LATER of entry.start and span.start, and
//      ends at the EARLIER of entry.end and span.end.
//   3. If the piece's start isn't before its end, nothing is left. Skip it.
//   4. hoursFromTime("13:30") gives 13.5, so you can subtract times. How long is the whole bar?
//   5. left is how far the piece starts after span.start, as a percent of the bar. width is how
//      long the piece is, as a percent of the bar.
function dayBarSegments(entries, span) {
  const barStart = hoursFromTime(span.start);
  const barLength = hoursFromTime(span.end) - barStart;
  const pieces = [];

  for (const kind of ["off", "preferred", "work"]) {
    for (const entry of entries[kind] || []) {
      // 1. All day covers the whole bar
      let start = entry.start === null ? span.start : entry.start;
      let end = entry.end === null ? span.end : entry.end;

      // 2. Cut off what sticks out past the bar
      if (start < span.start) start = span.start;
      if (end > span.end) end = span.end;

      // 3. Nothing left? Skip it
      if (start >= end) continue;

      // 4. Convert to percent of the bar
      const left = (hoursFromTime(start) - barStart) / barLength * 100;
      const width = (hoursFromTime(end) - hoursFromTime(start)) / barLength * 100;
      pieces.push({ kind, left, width });
    }
  }
  return pieces;
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { setOpeningHours, dayBarSpan, dayBarSegments, snapTime, defaultTimes };
}
