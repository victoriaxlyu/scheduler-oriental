// Tests for the text helpers. Run in the terminal with:  node tests/labels.test.js
const { clipToHours, hoursSummary, formatTime, timeRangeText, shortTimeRange, entryTimeText, changeText, weekdaysText, roleCodes, hoursText, plainTimeRange, initials } = require("../js/labels.js");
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

test("formatTime", () => {
  assert.strictEqual(formatTime("15:30"), "3:30 PM");
  assert.strictEqual(formatTime("15:00"), "3 PM");
  assert.strictEqual(formatTime("00:05"), "12:05 AM");
});

test("timeRangeText writes AM or PM once when both times share it", () => {
  assert.strictEqual(timeRangeText("13:25", "15:00"), "1:25–3 PM");
  assert.strictEqual(timeRangeText("15:00", "17:00"), "3–5 PM");
  assert.strictEqual(timeRangeText("11:00", "14:30"), "11 AM–2:30 PM");
  assert.strictEqual(timeRangeText("09:00", "12:00"), "9 AM–12 PM");
});

test("shortTimeRange drops :00, and says PM when it starts after noon", () => {
  assert.strictEqual(shortTimeRange("09:00", "12:00"), "9–12");
  assert.strictEqual(shortTimeRange("09:30", "15:00"), "9:30–3");
  assert.strictEqual(shortTimeRange("13:00", "15:00"), "1–3 PM");
});

test("entryTimeText handles a whole day and a time window", () => {
  assert.strictEqual(entryTimeText({ start: null, end: null }), "all day");
  assert.strictEqual(entryTimeText({ start: "13:25", end: "15:00" }), "1:25–3 PM");
});

// ----- Times that run to the start or end of the day -----

test("a time from midnight says before, and one to 23:59 says after", () => {
  assert.strictEqual(entryTimeText({ start: "00:00", end: "13:00" }), "before 1 PM");
  assert.strictEqual(entryTimeText({ start: "17:00", end: "23:59" }), "after 5 PM");
  assert.strictEqual(shortTimeRange("00:00", "13:00"), "before 1 PM");
  assert.strictEqual(shortTimeRange("00:00", "09:30"), "before 9:30 AM");
  assert.strictEqual(shortTimeRange("17:00", "23:59"), "after 5 PM");
});

// ----- Times cut to the cafe's hours -----

const hours = { start: "10:30", end: "20:30" };
const marked = (start, end) => ({ start, end });

test("clipToHours: words for where a time sits in the day", () => {
  const words = (start, end) => clipToHours(marked(start, end), hours).text;
  assert.strictEqual(words(null, null), "All day");
  assert.strictEqual(words("00:00", "23:59"), "All day");
  assert.strictEqual(words("00:00", "15:00"), "Until 3 PM");
  assert.strictEqual(words("17:00", "23:59"), "After 5 PM");
  assert.strictEqual(words("15:00", "17:00"), "3–5 PM");
  assert.strictEqual(clipToHours(marked("21:00", "23:59"), hours), null); // after closing
  assert.strictEqual(clipToHours(marked("08:00", "10:30"), hours), null); // ends as the cafe opens
});

test("hoursSummary joins one type's times, earliest first", () => {
  assert.strictEqual(hoursSummary([marked("17:00", "23:59"), marked("00:00", "15:00")], hours), "Until 3 PM, after 5 PM");
  assert.strictEqual(hoursSummary([marked("15:00", "17:00"), marked("15:00", "17:00")], hours), "3–5 PM");
  assert.strictEqual(hoursSummary([marked("15:00", "17:00"), marked(null, null)], hours), "All day");
  assert.strictEqual(hoursSummary([marked("21:00", "22:00")], hours), "");
});

test("hoursSummary with no hours to cut to (a closed day) still never says midnight", () => {
  assert.strictEqual(hoursSummary([marked("00:00", "15:00")], null), "Until 3 PM");
  assert.strictEqual(hoursSummary([marked("17:00", "23:59")], null), "After 5 PM");
});

// ----- changeText: the lines in the preview -----

// Stands in for the page's dayText: "2027-01-12" → "Jan 12".
const jan = (date) => `Jan ${Number(date.slice(8))}`;
const time = (start, end, more) => ({ start, end, note: "", late: false, ...more });
function change(kind, from, to, dates = ["2027-01-12"]) {
  return { kind, dates, from, to };
}

test("changeText: a time becomes another, or splits", () => {
  assert.strictEqual(changeText(change("unavailable", [time("13:00", "17:00")], [time("14:00", "17:00")]), jan),
    "Your Unavailable 1–5 PM on Jan 12 becomes 2–5 PM.");
  assert.strictEqual(changeText(change("preferred", [time(null, null)], [time("00:00", "13:00"), time("17:00", "23:59")]), jan),
    "Your Preferred all day on Jan 12 becomes before 1 PM and after 5 PM.");
});

test("changeText: several times become one", () => {
  assert.strictEqual(changeText(change("unavailable", [time("13:00", "15:00"), time("17:00", "19:00")], [time("13:00", "19:00")]), jan),
    "Your Unavailable 1–3 PM and 5–7 PM on Jan 12 become 1–7 PM.");
});

test("changeText: added and removed", () => {
  assert.strictEqual(changeText(change("preferred", [], [time("11:00", "14:00")]), jan), "Preferred 11 AM–2 PM is added on Jan 12.");
  assert.strictEqual(changeText(change("preferred", [time(null, null)], []), jan), "Your Preferred all day on Jan 12 is removed.");
});

test("changeText: notes", () => {
  const noted = (note) => time("13:00", "17:00", { note });
  assert.strictEqual(changeText(change("unavailable", [noted("Class")], [noted("Dentist")]), jan),
    'The note on your Unavailable 1–5 PM on Jan 12 becomes "Dentist".');
  assert.strictEqual(changeText(change("unavailable", [noted("Class")], [noted("")]), jan),
    "The note on your Unavailable 1–5 PM on Jan 12 is removed.");
  assert.strictEqual(changeText(change("unavailable", [noted("Class")], [time("13:00", "18:00", { note: "Class; Dentist" })]), jan),
    'Your Unavailable 1–5 PM on Jan 12 becomes 1–6 PM. Note: "Class; Dentist".');
  // Trimming keeps the note, so there's nothing to say about it.
  assert.strictEqual(changeText(change("unavailable", [noted("Class")], [time("14:00", "17:00", { note: "Class" })]), jan),
    "Your Unavailable 1–5 PM on Jan 12 becomes 2–5 PM.");
});

test("changeText: late", () => {
  const late = time("13:00", "17:00", { late: true });
  assert.strictEqual(changeText(change("unavailable", [], [late]), jan), "Unavailable 1–5 PM is added on Jan 12. Marked late.");
  assert.strictEqual(changeText(change("unavailable", [late], [time("14:00", "17:00", { late: true })]), jan),
    "Your Unavailable 1–5 PM on Jan 12 becomes 2–5 PM."); // it was late already
});

test("changeText: lists up to 5 days, then counts them", () => {
  const days = (count) => Array.from({ length: count }, (_, i) => `2027-01-${10 + i}`);
  assert.strictEqual(changeText(change("preferred", [], [time(null, null)], days(3)), jan), "Preferred all day is added on Jan 10; Jan 11; Jan 12.");
  assert.strictEqual(changeText(change("preferred", [], [time(null, null)], days(6)), jan), "Preferred all day is added on 6 days from Jan 10 to Jan 15.");
});

test("weekdaysText joins days in a row, Monday first", () => {
  assert.strictEqual(weekdaysText([1, 2, 3, 4, 5]), "Mon–Fri");
  assert.strictEqual(weekdaysText([6, 0]), "Sat–Sun");
  assert.strictEqual(weekdaysText([1, 3]), "Mon, Wed");
  assert.strictEqual(weekdaysText([0, 5, 1, 2]), "Mon–Tue, Fri, Sun");
  assert.strictEqual(weekdaysText([0, 1, 2, 3, 4, 5, 6]), "Every day");
});

test("hoursText rounds to one decimal, and drops .0", () => {
  assert.strictEqual(hoursText(10), "10h");
  assert.strictEqual(hoursText(14.5), "14.5h");
  assert.strictEqual(hoursText(10.166666666666666), "10.2h");
});

test("roleCodes uses the first letter when it's enough", () => {
  assert.deepStrictEqual(roleCodes(["kitchen", "cashier"]), { kitchen: "K", cashier: "C" });
});

test("roleCodes adds letters until the codes differ", () => {
  assert.deepStrictEqual(roleCodes(["cashier", "cook"]), { cashier: "CA", cook: "CO" });
});

test("roleCodes copes with one name being the start of another", () => {
  assert.deepStrictEqual(roleCodes(["cook", "cook lead"]), { cook: "COOK", "cook lead": "COOK L" });
});

test("plainTimeRange leaves out AM and PM, for small blocks", () => {
  assert.strictEqual(plainTimeRange("10:30", "15:30"), "10:30 – 3:30");
  assert.strictEqual(plainTimeRange("00:15", "12:00"), "12:15 – 12");
});

test("initials are the first letters of the first two names", () => {
  assert.strictEqual(initials("Amy"), "A");
  assert.strictEqual(initials("  amy  mei chen "), "AM");
});

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
