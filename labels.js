// Text helpers, written by Claude: they turn stored data into words for the page.
// Used by the web page (app.js) and by the tests (labels.test.js).

// "15:30" → "3:30 PM"
function formatTime(text) {
  const [hours, minutes] = text.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 || 12; // 13 → 1, and 0 or 12 → 12
  return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

// "13:25", "15:00" → "1:25–3:00 PM". AM or PM is written once when both times share it.
function timeRangeText(start, end) {
  const from = formatTime(start);
  const to = formatTime(end);
  // slice(-2) is the last two letters, "AM" or "PM". slice(0, -3) drops " AM" or " PM".
  const sameHalf = from.slice(-2) === to.slice(-2);
  return `${sameHalf ? from.slice(0, -3) : from}–${to}`;
}

// The shortest version, for dropdowns: "9–12", "9:30–3", "1–3 PM".
function shortTimeRange(start, end) {
  const short = (time) => formatTime(time).slice(0, -3).replace(":00", "");
  const suffix = start >= "12:00" ? " PM" : "";
  return `${short(start)}–${short(end)}${suffix}`;
}

// An availability entry's time: "all day", or "9:00 AM–12:00 PM".
function entryTimeText(entry) {
  return entry.start === null ? "all day" : timeRangeText(entry.start, entry.end);
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { formatTime, timeRangeText, shortTimeRange, entryTimeText };
}
