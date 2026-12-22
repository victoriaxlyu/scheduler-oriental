// Tests for the text helpers. Run in the terminal with:  node labels.test.js
const { formatTime, timeRangeText, shortTimeRange, entryTimeText } = require("./labels.js");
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

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
