// Tests for the text helpers. Run in the terminal with:  node labels.test.js
const { formatTime, timeRangeText, shortTimeRange, entryTimeText, personLabel } = require("./labels.js");
const assert = require("node:assert");

// The same tiny test runner as shifts.test.js.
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

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
