// Tests for the text helpers. Run in the terminal with:  node tests/labels.test.js
const { formatTime, timeRangeText, shortTimeRange, entryTimeText, personLabel, changeText, weekdaysText, roleCodes, hoursText } = require("../js/labels.js");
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
  assert.strictEqual(formatTime("00:05"), "12:05 AM");
});

test("timeRangeText writes AM or PM once when both times share it", () => {
  assert.strictEqual(timeRangeText("13:25", "15:00"), "1:25–3:00 PM");
  assert.strictEqual(timeRangeText("09:00", "13:00"), "9:00 AM–1:00 PM");
  assert.strictEqual(timeRangeText("09:00", "12:00"), "9:00 AM–12:00 PM");
});

test("shortTimeRange drops :00, and says PM when it starts after noon", () => {
  assert.strictEqual(shortTimeRange("09:00", "12:00"), "9–12");
  assert.strictEqual(shortTimeRange("09:30", "15:00"), "9:30–3");
  assert.strictEqual(shortTimeRange("13:00", "15:00"), "1–3 PM");
});

test("entryTimeText handles a whole day and a time window", () => {
  assert.strictEqual(entryTimeText({ start: null, end: null }), "all day");
  assert.strictEqual(entryTimeText({ start: "13:25", end: "15:00" }), "1:25–3:00 PM");
});

// ----- personLabel: the names in the shift form's dropdowns -----

const allDay = { start: null, end: null };
const morning = { start: "09:00", end: "12:00" };
// A row like sortedPeople returns, and the person's entries on the shift's day.
function row(name, preference, offDays, preferredDays) {
  return { person: { name }, preference, offDays, preferredDays };
}

test("personLabel for one day", () => {
  assert.strictEqual(personLabel(row("Amy", "preferred", 0, 1), { off: [], preferred: [allDay] }, 1), "Amy (preferred)");
  assert.strictEqual(personLabel(row("Ben", "off", 1, 0), { off: [morning], preferred: [] }, 1), "Ben (off 9–12)");
  assert.strictEqual(personLabel(row("Dev", "off", 1, 0), { off: [allDay], preferred: [] }, 1), "Dev (off all day)");
  assert.strictEqual(personLabel(row("Eli", "none", 0, 0), { off: [], preferred: [] }, 1), "Eli");
});

test("personLabel still mentions times that don't overlap the shift", () => {
  assert.strictEqual(personLabel(row("Ben", "none", 0, 0), { off: [morning], preferred: [] }, 1), "Ben (off 9–12)");
  assert.strictEqual(personLabel(row("Amy", "none", 0, 0), { off: [], preferred: [morning] }, 1), "Amy (prefers 9–12)");
  assert.strictEqual(personLabel(row("Amy", "preferred", 0, 1), { off: [morning], preferred: [allDay] }, 1), "Amy (preferred, off 9–12)");
});

test("personLabel says a time once, even if it's marked twice", () => {
  assert.strictEqual(personLabel(row("Ben", "off", 1, 0), { off: [morning, morning], preferred: [] }, 1), "Ben (off 9–12)");
});

test("personLabel for several days counts them", () => {
  const none = { off: [], preferred: [] };
  assert.strictEqual(personLabel(row("Ben", "off", 2, 0), none, 5), "Ben (off 2 of 5 days)");
  assert.strictEqual(personLabel(row("Amy", "preferred", 0, 3), none, 5), "Amy (preferred 3 of 5 days)");
  assert.strictEqual(personLabel(row("Eli", "none", 0, 0), none, 5), "Eli");
});

// ----- Times that run to the start or end of the day -----

test("a time from midnight says before, and one to 23:59 says after", () => {
  assert.strictEqual(entryTimeText({ start: "00:00", end: "13:00" }), "before 1:00 PM");
  assert.strictEqual(entryTimeText({ start: "17:00", end: "23:59" }), "after 5:00 PM");
  assert.strictEqual(shortTimeRange("00:00", "13:00"), "before 1 PM");
  assert.strictEqual(shortTimeRange("00:00", "09:30"), "before 9:30 AM");
  assert.strictEqual(shortTimeRange("17:00", "23:59"), "after 5 PM");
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
    "Your Unavailable 1:00–5:00 PM on Jan 12 becomes 2:00–5:00 PM.");
  assert.strictEqual(changeText(change("preferred", [time(null, null)], [time("00:00", "13:00"), time("17:00", "23:59")]), jan),
    "Your Preferred all day on Jan 12 becomes before 1:00 PM and after 5:00 PM.");
});

test("changeText: several times become one", () => {
  assert.strictEqual(changeText(change("unavailable", [time("13:00", "15:00"), time("17:00", "19:00")], [time("13:00", "19:00")]), jan),
    "Your Unavailable 1:00–3:00 PM and 5:00–7:00 PM on Jan 12 become 1:00–7:00 PM.");
});

test("changeText: added and removed", () => {
  assert.strictEqual(changeText(change("preferred", [], [time("11:00", "14:00")]), jan), "Preferred 11:00 AM–2:00 PM is added on Jan 12.");
  assert.strictEqual(changeText(change("preferred", [time(null, null)], []), jan), "Your Preferred all day on Jan 12 is removed.");
});

test("changeText: notes", () => {
  const noted = (note) => time("13:00", "17:00", { note });
  assert.strictEqual(changeText(change("unavailable", [noted("Class")], [noted("Dentist")]), jan),
    'The note on your Unavailable 1:00–5:00 PM on Jan 12 becomes "Dentist".');
  assert.strictEqual(changeText(change("unavailable", [noted("Class")], [noted("")]), jan),
    "The note on your Unavailable 1:00–5:00 PM on Jan 12 is removed.");
  assert.strictEqual(changeText(change("unavailable", [noted("Class")], [time("13:00", "18:00", { note: "Class; Dentist" })]), jan),
    'Your Unavailable 1:00–5:00 PM on Jan 12 becomes 1:00–6:00 PM. Note: "Class; Dentist".');
  // Trimming keeps the note, so there's nothing to say about it.
  assert.strictEqual(changeText(change("unavailable", [noted("Class")], [time("14:00", "17:00", { note: "Class" })]), jan),
    "Your Unavailable 1:00–5:00 PM on Jan 12 becomes 2:00–5:00 PM.");
});

test("changeText: late", () => {
  const late = time("13:00", "17:00", { late: true });
  assert.strictEqual(changeText(change("unavailable", [], [late]), jan), "Unavailable 1:00–5:00 PM is added on Jan 12. Marked late.");
  assert.strictEqual(changeText(change("unavailable", [late], [time("14:00", "17:00", { late: true })]), jan),
    "Your Unavailable 1:00–5:00 PM on Jan 12 becomes 2:00–5:00 PM."); // it was late already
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

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
