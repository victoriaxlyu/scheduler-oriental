// Tests for opening hours and the day bar. Run in the terminal with:  node tests/hours.test.js
const { setOpeningHours, dayBarSpan, dayBarSegments, snapTime, defaultTimes } = require("../js/hours.js");
const assert = require("node:assert");

// The same tiny test runner as tests/shifts.test.js.
let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (error) {
    failures++;
    console.log("FAIL", name, "-", error.message);
  }
}

// ===== Test data =====

const MONDAY = "2027-01-11";
const SUNDAY = "2027-01-17";

// Every day 10:30 to 20:30 except Sunday (0), which is closed. changes replaces some days.
function week(changes) {
  const hours = { 0: null };
  for (let day = 1; day <= 6; day++) {
    hours[day] = { open: "10:30", close: "20:30" };
  }
  return { ...hours, ...changes };
}

// Something with a start and an end: a shift, or an availability entry.
function at(start, end) {
  return { start, end };
}

// ===== setOpeningHours =====

test("setOpeningHours saves the week", () => {
  const settings = { openingHours: null };
  setOpeningHours(settings, week());
  assert.deepStrictEqual(settings.openingHours, week());
});

test("setOpeningHours saves a copy, so changing the form's data later changes nothing", () => {
  const settings = { openingHours: null };
  const typed = week();
  setOpeningHours(settings, typed);
  typed[1].open = "06:00";
  assert.strictEqual(settings.openingHours[1].open, "10:30");
});

test("setOpeningHours needs both times on an open day", () => {
  for (const day of [{ open: "10:30", close: "" }, { open: "", close: "20:30" }]) {
    assert.throws(() => setOpeningHours({}, week({ 1: day })), /Enter opening and closing times for Monday, or mark it closed/);
  }
});

test("setOpeningHours needs closing to come after opening", () => {
  assert.throws(() => setOpeningHours({}, week({ 1: { open: "20:30", close: "10:30" } })), /Monday must close after it opens/);
  assert.throws(() => setOpeningHours({}, week({ 1: { open: "10:30", close: "10:30" } })), /Monday must close after it opens/);
});

test("setOpeningHours needs at least one open day", () => {
  const allClosed = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
  assert.throws(() => setOpeningHours({}, allClosed), /Open at least one day/);
});

test("setOpeningHours changes nothing when a day is wrong", () => {
  const settings = { openingHours: week() };
  assert.throws(() => setOpeningHours(settings, week({ 2: { open: "09:00", close: "17:00" }, 6: { open: "", close: "" } })));
  assert.deepStrictEqual(settings.openingHours, week());
});

// ===== dayBarSpan =====

test("dayBarSpan is that weekday's opening hours", () => {
  assert.deepStrictEqual(dayBarSpan(week(), MONDAY, []), { start: "10:30", end: "20:30" });
});

test("dayBarSpan stretches to the earliest start and the latest end", () => {
  assert.deepStrictEqual(dayBarSpan(week(), MONDAY, [at("09:00", "14:00"), at("16:00", "22:00")]), { start: "09:00", end: "22:00" });
});

test("dayBarSpan doesn't shrink for shifts inside opening hours", () => {
  assert.deepStrictEqual(dayBarSpan(week(), MONDAY, [at("12:00", "15:00")]), { start: "10:30", end: "20:30" });
});

test("dayBarSpan is null on a closed day, even if someone works", () => {
  assert.strictEqual(dayBarSpan(week(), SUNDAY, []), null);
  assert.strictEqual(dayBarSpan(week(), SUNDAY, [at("09:00", "14:00")]), null);
});

test("dayBarSpan is the whole day until hours are set", () => {
  assert.deepStrictEqual(dayBarSpan(null, MONDAY, []), { start: "00:00", end: "23:59" });
});

test("with no hours set, times for part of a day still show on the bar", () => {
  // A whole day off, split by a preference in the middle. Month once showed nothing at all for this.
  const entries = {
    off: [{ start: "00:00", end: "15:04" }, { start: "17:04", end: "23:59" }],
    preferred: [{ start: "15:04", end: "17:04" }],
  };
  const pieces = dayBarSegments(entries, dayBarSpan(null, MONDAY, []));
  assert.deepStrictEqual(pieces.map((p) => p.kind), ["off", "off", "preferred"]);
  assert.ok(pieces.every((p) => p.width > 0));
});

// ----- YOUR TURN: these FAIL until you write dayBarSegments in js/hours.js -----

const SPAN = { start: "10:00", end: "20:00" }; // 10 hours, so each hour is 10%

// Computers store some decimals slightly off (0.1 + 0.2 is 0.30000000000000004), so compare
// the numbers after rounding.
function checkSegments(entries, expected) {
  const got = dayBarSegments({ off: [], preferred: [], ...entries }, SPAN)
    .map((s) => ({ ...s, left: Math.round(s.left * 1000) / 1000, width: Math.round(s.width * 1000) / 1000 }));
  assert.deepStrictEqual(got, expected);
}

test("YOUR TURN (dayBarSegments): a time inside the bar", () => {
  checkSegments({ off: [at("12:00", "15:00")] }, [{ kind: "off", left: 20, width: 30 }]);
});

test("YOUR TURN (dayBarSegments): minutes count too", () => {
  checkSegments({ off: [at("10:30", "11:15")] }, [{ kind: "off", left: 5, width: 7.5 }]);
});

test("YOUR TURN (dayBarSegments): a time that starts before the bar is cut", () => {
  checkSegments({ off: [at("09:00", "12:00")] }, [{ kind: "off", left: 0, width: 20 }]);
});

test("YOUR TURN (dayBarSegments): a time that ends after the bar is cut", () => {
  checkSegments({ preferred: [at("17:00", "23:59")] }, [{ kind: "preferred", left: 70, width: 30 }]);
});

test("YOUR TURN (dayBarSegments): all day (null times) fills the bar", () => {
  checkSegments({ off: [at(null, null)] }, [{ kind: "off", left: 0, width: 100 }]);
});

test("YOUR TURN (dayBarSegments): a time outside the bar draws nothing", () => {
  // The last one is only there so an empty answer can't pass this test by accident.
  checkSegments({ off: [at("06:00", "10:00"), at("21:00", "22:00"), at("12:00", "13:00")] }, [{ kind: "off", left: 20, width: 10 }]);
});

test("YOUR TURN (dayBarSegments): off pieces come first, then preferred", () => {
  checkSegments({ off: [at("10:00", "12:00")], preferred: [at("17:00", "20:00")] },
    [{ kind: "off", left: 0, width: 20 }, { kind: "preferred", left: 70, width: 30 }]);
});

test("dayBarSegments: work that overlaps a preferred time comes after it, so it draws on top", () => {
  const entries = { off: [], preferred: [at("16:00", "20:30")], work: [at("12:00", "17:00")] };
  const pieces = dayBarSegments(entries, at("10:30", "20:30"));
  assert.deepStrictEqual(pieces.map((piece) => piece.kind), ["preferred", "work"]);
});

test("snapTime rounds to the quarter hour, and keeps the end of the day", () => {
  assert.strictEqual(snapTime("14:04"), "14:00");
  assert.strictEqual(snapTime("14:08"), "14:15");
  assert.strictEqual(snapTime("14:53"), "15:00");
  assert.strictEqual(snapTime("23:55"), "23:45"); // never 24:00
  assert.strictEqual(snapTime("23:59"), "23:59");
  assert.strictEqual(snapTime(""), "");
});

test("defaultTimes: that day's hours, or else the first open day's", () => {
  const week = { 0: null, 1: { open: "10:30", close: "20:30" }, 2: { open: "11:00", close: "19:00" } };
  assert.deepStrictEqual(defaultTimes(week, "2027-01-12"), { start: "11:00", end: "19:00" }); // a Tuesday
  assert.deepStrictEqual(defaultTimes(week, "2027-01-17"), { start: "10:30", end: "20:30" }); // closed Sunday
  assert.deepStrictEqual(defaultTimes(week, ""), { start: "10:30", end: "20:30" });
  assert.deepStrictEqual(defaultTimes(null, "2027-01-12"), { start: "09:00", end: "17:00" }); // no hours yet
});

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
