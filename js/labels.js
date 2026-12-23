// Text helpers, written by Claude: they turn stored data into words for the page.
// Used by the web page (js/app.js) and by the tests (tests/labels.test.js).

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

// The shortest version, for dropdowns: "9–12", "9:30–3", "1–3 PM", "before 1 PM".
function shortTimeRange(start, end) {
  if (start === "00:00") {
    return `before ${formatTime(end).replace(":00", "")}`;
  }
  if (end === "23:59") {
    return `after ${formatTime(start).replace(":00", "")}`;
  }
  const short = (time) => formatTime(time).slice(0, -3).replace(":00", "");
  const suffix = start >= "12:00" ? " PM" : "";
  return `${short(start)}–${short(end)}${suffix}`;
}

// An availability entry's time: "all day", "9:00 AM–12:00 PM", or "before 1:00 PM" and
// "after 5:00 PM" for what's left of a whole day that was cut (stored as 00:00 and 23:59).
function entryTimeText(entry) {
  if (entry.start === null) {
    return "all day";
  }
  if (entry.start === "00:00") {
    return `before ${formatTime(entry.end)}`;
  }
  if (entry.end === "23:59") {
    return `after ${formatTime(entry.start)}`;
  }
  return timeRangeText(entry.start, entry.end);
}

// A name for the shift form's dropdowns, saying how they feel about the shift:
// "Amy (preferred)", "Ben (off 9–12)", or for several days "Ben (off 2 of 5 days)".
// row is one item from sortedPeople. entries is { off: [...], preferred: [...] } for the day,
// used when there's just one. dayCount is how many days the form covers.
function personLabel(row, entries, dayCount) {
  const words = [];
  if (dayCount > 1) {
    if (row.offDays > 0) {
      words.push(`off ${row.offDays} of ${dayCount} days`);
    }
    if (row.preferredDays > 0) {
      words.push(`preferred ${row.preferredDays} of ${dayCount} days`);
    }
  } else {
    // new Set(...) drops repeats, so a time marked twice is said once.
    const times = (list) => [...new Set(list.map((e) => (e.start === null ? "all day" : shortTimeRange(e.start, e.end))))].join(", ");
    if (row.preference === "preferred") {
      words.push("preferred");
    }
    if (entries.off.length > 0) {
      words.push(`off ${times(entries.off)}`);
    }
    if (row.preference === "none" && entries.preferred.length > 0) {
      words.push(`prefers ${times(entries.preferred)}`); // but not at the shift's time
    }
  }
  return words.length === 0 ? row.person.name : `${row.person.name} (${words.join(", ")})`;
}

// One line of the availability preview, from an item of availabilityChanges (js/shifts.js):
// "Your Unavailable 1:00–5:00 PM on Tue, Jan 12 becomes 2:00–5:00 PM."
// dayText is the page's function that turns "2027-01-12" into "Tue, Jan 12".
function changeText(change, dayText) {
  const { dates, from, to } = change;
  const kind = change.kind === "preferred" ? "Preferred" : "Unavailable";
  const times = (list) => list.map(entryTimeText).join(" and ");
  const days = dates.length > 5
    ? `${dates.length} days from ${dayText(dates[0])} to ${dayText(dates[dates.length - 1])}`
    : dates.map(dayText).join("; ");

  if (to.length === 0) {
    return `Your ${kind} ${times(from)} on ${days} ${from.length > 1 ? "are" : "is"} removed.`;
  }
  const newNote = to[0].note;
  if (from.length === 1 && to.length === 1 && times(from) === times(to)) {
    // Same time, so only the note is different.
    return `The note on your ${kind} ${times(from)} on ${days} ${newNote ? `becomes "${newNote}"` : "is removed"}.`;
  }

  let text = from.length === 0
    ? `${kind} ${times(to)} ${to.length > 1 ? "are" : "is"} added on ${days}.`
    : `Your ${kind} ${times(from)} on ${days} ${from.length > 1 ? "become" : "becomes"} ${times(to)}.`;
  // Mention the note and Late only if they're new.
  if (newNote && !from.some((time) => time.note === newNote)) {
    text += ` Note: "${newNote}".`;
  } else if (!newNote && from.some((time) => time.note)) {
    text += " Its note is removed.";
  }
  if (to.some((time) => time.late) && !from.some((time) => time.late)) {
    text += " Marked late.";
  }
  return text;
}

// [1, 2, 3, 4, 5] → "Mon–Fri", [1, 3] → "Mon, Wed". Days are numbers like getDay() gives.
function weekdaysText(weekdays) {
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  // Our weeks start on Monday, but getDay() says Sunday is 0. (day + 6) % 7 makes Monday 0.
  const days = weekdays.map((day) => (day + 6) % 7).sort((a, b) => a - b);
  if (days.length === 7) {
    return "Every day";
  }
  const parts = [];
  let i = 0;
  while (i < days.length) {
    let last = i; // the end of a run of days in a row
    while (days[last + 1] === days[last] + 1) {
      last++;
    }
    parts.push(last === i ? names[days[i]] : `${names[days[i]]}–${names[days[last]]}`);
    i = last + 1;
  }
  return parts.join(", ");
}

// 14.5 → "14.5h", 10.1666... → "10.2h", 10 → "10h"
function hoursText(hours) {
  return `${Math.round(hours * 10) / 10}h`;
}

// A short code for each role, for the Builder's small cells: { kitchen: "K", cashier: "C" }.
// Each code is the shortest start of the name that no other role starts with.
function roleCodes(roles) {
  const codes = {};
  for (const role of roles) {
    const name = role.toUpperCase();
    const others = roles.filter((other) => other !== role).map((other) => other.toUpperCase());
    let length = 1;
    // Add letters while another role starts the same way, or while the code ends in a space.
    // If the whole name is the start of another role ("cook", "cook lead"), stop at the whole name.
    while (length < name.length &&
        (name[length - 1] === " " || others.some((other) => other.startsWith(name.slice(0, length))))) {
      length++;
    }
    codes[role] = name.slice(0, length);
  }
  return codes;
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { formatTime, timeRangeText, shortTimeRange, entryTimeText, personLabel, changeText, weekdaysText, roleCodes, hoursText };
}
