# Preferred Times and Team Day Staffing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Employees can mark preferred, repeating and annotated times; the manager can staff any day from Team Availability.

**Architecture:** Rules stay in `js/shifts.js`, with the user's functions left as safe placeholders plus hints and failing tests. Text formatting moves to a new, tested `js/labels.js`. `js/app.js` draws the pages and calls both.

**Tech Stack:** Plain HTML, CSS and JavaScript as classic scripts. Tests run with `node`. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-preferred-and-team-day-design.md` and `docs/SPEC.md`

## Changes after approval (these win over the tasks below)
- **USER work is only:** `entryCoversDate`, `entriesOverlap`, `preferenceFor`,
  `handleMarkAvailabilitySubmit` and `handleTeamShiftClick`. Claude writes everything else that a
  task marks USER, including `handleTeamDayClick` and the changes to the four existing rules.
- **Notes** also show in the list of the employee who wrote them.

## Global Constraints
- **Don't write the user's functions.** Anything marked USER is a placeholder, a TODO and hints. Hints explain the idea; they don't contain the finished code.
- The page must load, and marking tapped days unavailable must work, while the TODOs are unwritten.
- Beginner-readable code; comments explain new ideas.
- Preferred never blocks a claim, stops a save or shows a warning. Marking never changes a shift.
- Notes appear only to the manager and the employee who wrote them. Show names and notes with `textContent`, never `innerHTML`.
- Never color alone: ✓ for preferred, ✕ for unavailable, words for unfilled and selected.
- Tap targets are at least 44px. Check every page at 375px and 1280px wide.
- Entry shape: `{ date, start, end, late, repeatUntil, note }`. Missing `repeatUntil`, `note` or `preferred` means `null`, `""` or `[]`.
- Work on a branch, `phase-4-preferred`. The user's finished `claimShift` change goes in its own commit first. Commit only if the user has agreed to commits.

## Review Focus
1. A repeat that crosses the clock change (Mar 14, 2027): no date skipped or doubled. (Task 2)
2. A range over a day that's already marked: no double, and the other days are saved. (Task 2)
3. Employees without the new fields, such as newly invited staff: no crash. (Task 2)
4. A repeat whose first day has passed: still listed until its last date. (Task 2)
5. A note containing `<b>hi</b>`: shown as typed. (Task 5)

---

### Task 1: Full time ranges (the bug)

**Files:** Create `js/labels.js`, `tests/labels.test.js`. Modify `index.html` (load `js/labels.js` before `js/app.js`), `js/app.js` (`formatTime`, `entryTimeText`, `myAvailDayCell`, `teamDayCell`).

**Produces:** `formatTime(text)` (moved from `js/app.js`), `timeRangeText(start, end)`, `shortTimeRange(start, end)`, `entryTimeText(entry)`. All return strings.

- [ ] **Step 1: Write the failing tests** in `tests/labels.test.js`, using the small `test()` helper style of `tests/staff.test.js`:

```js
assert.strictEqual(timeRangeText("13:25", "15:00"), "1:25–3:00 PM");
assert.strictEqual(timeRangeText("09:00", "13:00"), "9:00 AM–1:00 PM");
assert.strictEqual(timeRangeText("09:00", "12:00"), "9:00 AM–12:00 PM");
assert.strictEqual(shortTimeRange("09:00", "12:00"), "9–12");
assert.strictEqual(shortTimeRange("09:30", "15:00"), "9:30–3");
assert.strictEqual(shortTimeRange("13:00", "15:00"), "1–3 PM"); // starts after noon: say PM
assert.strictEqual(entryTimeText({ start: null, end: null }), "all day");
assert.strictEqual(entryTimeText({ start: "13:25", end: "15:00" }), "1:25–3:00 PM");
```

- [ ] **Step 2:** Run `node tests/labels.test.js`. Expected: fails, module not found.
- [ ] **Step 3:** Write `js/labels.js` with a `module.exports` guard like `js/shifts.js`. Where `js/app.js` starts a phrase with the time, use the existing `capitalize`.
- [ ] **Step 4:** Print one line per entry in both calendars: `✕ Off all day` or `✕ Off 1:25–3:00 PM` on My Availability, and `✕ Ben 9:00 AM–12:00 PM` on team chips.
- [ ] **Step 5:** Run all three test files (all pass). In the browser, mark 1:25–3:00 PM and check that the day shows the full range at both widths.
- [ ] **Step 6:** Commit: `Show full time ranges on availability calendars`

### Task 2: Rules, placeholders and tests

**Files:** Modify `js/shifts.js`, `tests/shifts.test.js`, `js/staff.js` (`preferred: []` in `addEmployee`), `tests/staff.test.js`, `js/sample-data.js`.

**Produces, USER (placeholder in brackets):**
- `entryCoversDate(entry, dateText)` → boolean [`entry.date === dateText`]
- `entryDates(entry)` → sorted array of date texts [`[entry.date]`]
- `entriesOverlap(a, b)` → boolean [`false`]. Must also accept `{ date, start, end }`.
- `checkRepeat(entry)` → throws or returns nothing [does nothing]
- `isEntryLate(entry, period, settings, todayText)` → boolean [`isLateChange` on `entry.date`]
- `isEntryClosed(entry, period, settings, todayText)` → boolean [`isAvailabilityClosed` on `entry.date`]
- `preferenceFor(employee, when)` → `"off"`, `"preferred"` or `"none"` [`"none"`]
- TODO comments, with the working code left in place, in `checkUnavailableEntry` (repeat, closed, overlap), `addUnavailable` (doubles, late, new fields), `removeUnavailable` (closed, match `repeatUntil`) and `isUnavailableFor` (repeats).

**Produces, Claude:**
- `checkPreferredEntry`, `addPreferred`, `removePreferred`: same parameters as the unavailable versions. They call the USER helpers above.
- `overlapMessage(entry, other, otherKind)` → e.g. `"2027-01-12 is already marked preferred. Remove that first."`, naming the first date both cover.
- `entryLastDate(entry)` → `repeatUntil` or `date`.
- `sortedPeople(people, dates, start, end)` → `[{ person, preference, offDays, preferredDays }]`, ordered preferred, none, off, then by name. Off on any date gives `"off"`; otherwise preferred on any date gives `"preferred"`. Empty times are passed as `null`.
- `unavailableWarning` uses `entryCoversDate`.

- [ ] **Step 1: Write the tests.** Setup: `tuesdays = { date: "2027-01-12", start: "09:00", end: "12:00", late: false, repeatUntil: "2027-03-30", note: "" }`; reuse `period`, `allowLate`, `closeLate`, `BEFORE_DUE`, `AFTER_DUE`. USER tests go under a "YOUR TURN" heading.

| Test (USER) | Expected |
|---|---|
| `entryCoversDate(tuesdays, …)` for `2027-01-12`, `2027-01-19`, `2027-03-30` | `true` |
| … for `2027-01-05`, `2027-01-20`, `2027-04-06` | `false` |
| `entryCoversDate` with no `repeatUntil` field | `true` only on its own date |
| `entryDates(tuesdays)` | 12 different dates; includes `2027-03-09`, `2027-03-16`; last is `2027-03-30` |
| `entriesOverlap(tuesdays, …)` for `2027-01-19` all day; 11:00–13:00; 12:00–15:00 | `true`; `true`; `false` |
| `entriesOverlap` with the arguments swapped | same answers |
| `entriesOverlap` of two repeats: same weekday and times; Tuesday and Wednesday | `true`; `false` |
| `checkRepeat` with `repeatUntil` equal to `date`; `2028-01-13`; `2028-01-12`; `null` | throws `/after/`; throws `/year/`; fine; fine |
| `isEntryLate` / `isEntryClosed` for a repeat from `2027-01-05`, after the due date | `true` / `true` with `closeLate` |
| … for a repeat from `2027-01-26` | `false` / `false` |
| `preferenceFor`: off and preferred windows both overlap; preferred only; neither; no lists at all | `"off"`; `"preferred"`; `"none"`; `"none"` |
| `isUnavailableFor` with `tuesdays` and a 10:30–15:30 shift on `2027-01-19` | `true` |
| `addUnavailable` with a repeat and the note `"out of town"` | both fields are stored |
| `addUnavailable` twice with the same entry | one entry |
| `addUnavailable` over a preferred time | throws `/already marked preferred/`, list unchanged |
| `removeUnavailable` with a one-day entry and a repeat sharing date and times | only the matching one goes |
| `removeUnavailable` for a repeat with a closed date | throws `/closed/` |

  Update the two existing `addUnavailable` `deepStrictEqual` tests to expect `repeatUntil: null, note: ""`.

  Claude's tests: add, remove, late, closed, doubles and overlap for the preferred versions; a preferred entry never makes `isUnavailableFor` true, `claimShift` throw or `shiftWarnings` return anything; `entryLastDate` for both kinds; `sortedPeople` order, one-of-several-dates off, and people without `preferred`.

- [ ] **Step 2:** Run the tests; the new ones fail.
- [ ] **Step 3:** Write the placeholders, hints and Claude's functions. Export them all.
- [ ] **Step 4:** Prove the tests can be passed: complete the USER functions in a copy in the scratchpad, never in the project, and run the tests there. All pass.
- [ ] **Step 5:** Run the tests in the project. Only tests that depend on USER functions fail. Record that list of names for the handoff.
- [ ] **Step 6:** Sample data: give every entry the new fields and every employee a `preferred` list. Amy prefers Jan 12 all day. Ben is off Tuesdays 09:00–12:00 from Jan 12 until Mar 30, with the note "Class". Add shifts 43–45: kitchen, Jan 12, 10:30–15:30, assigned to Amy, Dev and nobody (`open`).
- [ ] **Step 7:** Commit: `Add preferred, repeat and note rules with TODOs`

### Task 3: My Availability

**Files:** Modify `index.html`, `js/app.js`, `css/styles.css`.

**Consumes:** Task 1's text functions; Task 2's rules.
**Produces:** state `myAvailView` (`"month"` or `"list"`); `readAvailabilityKind()` → `"unavailable"` or `"preferred"`; `readAvailabilityEntries()` → `[{ date, start, end, repeatUntil, note }]`, throwing for missing dates or times; `clearAvailabilityForm()`.

- [ ] **Step 1:** Add the List / Month toggle (`data-my-view`), Month by default, form below both.
- [ ] **Step 2:** Add the form fields: Unavailable / Preferred, From, To, Repeat weekly, Until, Note (`maxlength="100"`, help text: "Only you and the manager see this. Please don't include medical details."). The button text follows the kind.
- [ ] **Step 3:** Typing From or To clears tapped days; tapping a day clears From and To. Repeat weekly shows Until and hides To. A range uses `datesInRange` with all seven weekdays.
- [ ] **Step 4:** Draw days: red outline for off, green for preferred only, one text line per entry, filled background plus "Selected" for selected days. Use `entryCoversDate`, so repeats appear.
- [ ] **Step 5:** Draw the list with both kinds, using `entryLastDate` to decide what's upcoming and `isEntryClosed` for the Closed label. Repeats read "Every Tuesday 9:00 AM–12:00 PM, until Mar 30". Show the employee their own notes.
- [ ] **Step 6:** Show the "You work…" note only for Unavailable, for every date the form covers.
- [ ] **Step 7:** Write `handleRemovePreferredClick(entry)`. Rename the user's handler to `handleMarkAvailabilitySubmit`, keep its working body, and add the TODO and hints: read the kind, get the entries, check all, then add all; show errors through `friendlyWarning`. Until it's rewritten, Preferred, typed dates, a repeat or a note shows "Finish handleMarkAvailabilitySubmit to use this" instead of saving the wrong thing.
- [ ] **Step 8:** In the browser at both widths: tapped days still save as unavailable, and each unfinished option shows that message. Then, with the scratchpad copy of the finished rules and handler, check a range, a repeat, a preferred day, an overlap error and Remove.
- [ ] **Step 9:** Commit: `My Availability: preferred, ranges, repeats, notes and List/Month`

### Task 4: Manage tab

**Files:** Modify `index.html`, `js/app.js`, `css/styles.css`.

**Produces:** tab `manage`, `renderManage()`.

- [ ] **Step 1:** Add the Manage tab for the manager only, with Staff, Requests and Settings sections. Staff has a button that opens the existing panel; remove `#staff-btn` from the Schedule tab.
- [ ] **Step 2:** Requests shows `pending` shifts through `appendShiftCards`, which already has the Approve button. Empty text: "No requests waiting."
- [ ] **Step 3:** Move `#avail-settings-form` into Settings, keeping its ids so the user's `handleAvailabilitySettingsChange` works unchanged.
- [ ] **Step 4:** Switching "Viewing as" to an employee while on Manage goes to Schedule.
- [ ] **Step 5:** In the browser: the manager has 4 tabs and employees 3, labels fit at 375px, and approving, adding staff and changing the due days all work.
- [ ] **Step 6:** Commit: `Add Manage tab for Staff, Requests and Settings`

### Task 5: Team Availability

**Files:** Modify `index.html` (`#day-dialog`; remove `#team-day-detail`), `js/app.js`, `css/styles.css`.

**Consumes:** `preferenceFor`, `entryCoversDate`, `groupShifts`, `filledCount`.
**Produces:** `dayPeople(dateText, people)` → `{ working, preferred, off, none }`; `daySummary(dateText, people)` → element with the shifts and four groups; `openDayList(dateText)`; `renderDayList()`, called by `render()` while the panel is open.

- [ ] **Step 1:** Write `dayPeople`: working first, then `preferenceFor` for the whole day. Each person is in one group.
- [ ] **Step 2:** Write `daySummary`: groups titled Working, ✓ Preferred, ✕ Off, No preference; times, Late, Invite pending and the note beside each name; shifts with "2 of 3 filled" and one tappable row per spot.
- [ ] **Step 3:** List view: tappable day headings, `daySummary`, and amber plus "1 unfilled" on days with a spot where `assignedTo` is `null`. After the period, list other upcoming dates that have a shift or a non-repeating entry.
- [ ] **Step 4:** Month view: on laptop, shift buttons ("10:30 AM Kitchen · 2 of 3 filled") and outlined ✓/✕ chips; on iPhone, counts. A button can't contain another button, so the day is a `div` with its own button for keyboards, and shift clicks call `event.stopPropagation()`.
- [ ] **Step 5:** Build the day list panel, with the `sheet` style and an Add shift button. Add and Edit open on top of it, and it refreshes after a save.
- [ ] **Step 6:** Leave USER handlers with hints: `handleTeamDayClick(dateText)` (iPhone Month opens `openDayList`; otherwise `openAddShiftForm`) and `handleTeamShiftClick(shiftIds)` (one id opens `openEditShiftForm`; several open `openDayList` for that date). The placeholders do nothing.
- [ ] **Step 7:** In the browser with the scratchpad handlers, at both widths: Jan 12 shows "2 of 3 filled" and "1 unfilled"; filling the open spot updates the day; filters change people but not shifts; a note of `<b>hi</b>` shows as typed.
- [ ] **Step 8:** Commit: `Team Availability: shifts and people for each day`

### Task 6: Add and Edit shift panel

**Files:** Modify `index.html`, `js/app.js`, `js/labels.js`, `tests/labels.test.js`, `css/styles.css`.

**Consumes:** `sortedPeople`, `daySummary`, `shortTimeRange`.
**Produces:** `personLabel(row, entries, dayCount)` → string, where `row` comes from `sortedPeople` and `entries` is `{ off, preferred }` for a single date.

- [ ] **Step 1: Write the failing tests** for `personLabel`. Expected results: `"Amy (preferred)"`, `"Ben (off 9–12)"`, `"Dev (off all day)"`, `"Ben (off 2 of 5 days)"`, `"Amy (preferred 3 of 5 days)"`, `"Eli"`. For a time that doesn't overlap the shift: `"Ben (off 9–12)"` with preference `none`, and `"Amy (prefers 9–12)"`.
- [ ] **Step 2:** Run `node tests/labels.test.js` (fails), write `personLabel`, run again (passes).
- [ ] **Step 3:** Build the dropdowns from `sortedPeople`: "Leave open" first, then people with the role. Rebuild when the dates, times, weekdays or role change, keeping current picks.
- [ ] **Step 4:** Add the "This day" section to Add mode, using `daySummary` with all staff. Refresh it when From changes; hide it in Edit.
- [ ] **Step 5:** In the browser: on Jan 12, Amy is first and Ben last with labels; changing the start to 12:00 moves Ben out of last place; picks survive a time change; the panel scrolls at 375px with its buttons reachable.
- [ ] **Step 6:** Commit: `Sort shift form people by preference and show the day`

### Task 7: Legends and final check

**Files:** Modify `index.html`, `js/app.js`, `css/styles.css`.

- [ ] **Step 1:** Add a legend under each calendar, listing only its own marks: Schedule week and month (shift statuses, including Cover), My Availability month (✕ Off, ✓ Preferred, Upcoming period, You work, Selected), Team month (✕ Off, ✓ Preferred, Unfilled, Upcoming period, Late). Hide it in List view.
- [ ] **Step 2:** Check that Schedule, My Availability and Team Availability each keep their view after switching tabs.
- [ ] **Step 3:** Run all three test files. Only the USER tests recorded in Task 2 fail.
- [ ] **Step 4:** Go through every page at 375px and 1280px as Manager, Amy and Ben, with no console errors.
- [ ] **Step 5:** Compare the result with `docs/SPEC.md` and fix any difference.
- [ ] **Step 6:** Commit: `Add calendar legends`

## Your turn, after the build
Run `node tests/shifts.test.js` as you go; each rule makes more tests pass.
1. `entryCoversDate`: does an entry, repeating or not, fall on this day?
2. `entriesOverlap`: do two entries clash? Used for claims, warnings and conflicts.
3. `preferenceFor`: off, preferred or none? Sorts the dropdowns and the day groups.
4. `handleMarkAvailabilitySubmit`: read the form, check everything, save, redraw.
5. `handleTeamShiftClick`: open the right panel for the shift that was tapped.
