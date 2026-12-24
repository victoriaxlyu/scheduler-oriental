# Phase 4 (part 1): Availability

## Context
Phase 4 in docs/SPEC.md has two parts: availability and the Schedule Builder. **This plan covers availability only.** The Builder waits until you ask for it.

Today `employee.unavailableDates` holds whole days only, and it comes from sample data. Nobody can edit it. Employees need to mark the days and time windows they can't work, ahead of a due date. The manager needs to see everyone's availability, with late entries marked, and decide whether late changes are allowed. The Add/Edit shift warnings and the Claim button will both use this availability.

The app has no schedule periods yet. You picked option A: one sample "upcoming period" stands in until real periods are built.

## Decisions (yours)
- There is one `upcomingPeriod` in sample data. Due date = period start − `dueDaysBefore`.
- The manager has a toggle: **late changes allowed** (they're saved and tagged Late) or **closed** (they're refused).
- Employees get a **My Availability** tab. The manager gets a **Team Availability** tab in its place.
- Team Availability toggles between a **List by date** view and a **Month calendar** view.
- **Filters:** a checkbox for each role and for each person.
  - Ticking or unticking a role ticks or unticks everyone with that role.
  - Only the people checkboxes decide who shows.
- The availability settings box sits on Team Availability. A real Settings tab comes later.
- **Claim:** if the shift falls in a time you marked unavailable, there's no Claim button. It shows "You marked this time unavailable" instead, and `claimShift` refuses too.
- Marking a day unavailable never removes an assigned shift. The page tells the employee to use Drop.

## My calls (change any)
- The due date and the lock only apply to dates **inside** the upcoming period. Other future dates can always be changed.
- **Data:** `employee.unavailableDates` becomes `employee.unavailable`, a list of entries like `{ date, start, end, late }`.
  - `start` and `end` are `null` for a whole day.
  - Selecting several days makes one entry per day.
- Removing an entry after the due date is refused when changes are closed. When changes are allowed, the entry is simply removed and nothing is tagged.
- Past dates can't be marked.
- The filters and the List/Month toggle are page controls, so I write them, like the Schedule view toggle. The availability buttons and the settings box are click handlers, so they're yours.

## Sample data (`js/sample-data.js`)
- `upcomingPeriod = { start: "2027-01-11", days: 14 }`
- `availabilitySettings = { dueDaysBefore: 7, allowLateChanges: true }`, so the due date is Jan 4.
- Convert the existing entries and add a few new ones:
  - Amy: whole day Jan 6. She works shift 37 that day, so the Edit form shows a warning.
  - Carla: whole day Dec 31. Open shift 29 is a cashier shift that day, so Carla sees the "unavailable" label instead of Claim.
  - Dev: Dec 24.
  - Ben: Jan 13, 09:00–12:00, `late: true`.
  - Eli: whole day Jan 15.
- To test the late and closed cases today, set `dueDaysBefore` to 25 in the settings box. That moves the due date to Dec 17, which has already passed.

## Screens
**My Availability (employee)**
1. Banner: "Availability for Jan 11 – Jan 24 is due Jan 4." After the due date it reads "…was due Jan 4. Changes are marked late." or "…is closed."
2. Month calendar with Prev/Next.
   - Tapping future days selects or deselects them, so you can pick several.
   - Days with an entry are shaded. Days you work show a small mark.
3. Form under the calendar: **All day** or **From/To** times, then **Mark unavailable**. Errors appear inside the form.
4. If a selected day has one of your shifts, a note says: "You work 10:30 AM–3:30 PM on Jan 6. Marking yourself unavailable doesn't drop it. Use Drop on the Schedule tab."
5. "My unavailable times": a list of entries, each with a Remove button and a Late label where it applies.

**Team Availability (manager)**
1. Settings box: "Due __ days before the period starts" and a toggle "Allow changes after the due date". It shows the resulting due date.
2. Filters: role checkboxes, then people checkboxes (active and invited staff, not Manager).
3. A **List / Month** toggle:
   - **List:** one heading per day of the period, with the people who are off that day under it, e.g. "Ben · 9:00 AM–12:00 PM · Late".
   - **Month:** the month-grid style, with names on each day and Late shown with both a color and a label.

Both screens use the existing responsive patterns: large tap targets, stacked on iPhone, wider on a laptop.

## Code

### `js/shifts.js`
**I write these helpers:**
- `availabilityDueDate(period, settings)` returns the due date as text.
- `isInPeriod(dateText, period)`
- `isAvailabilityClosed(dateText, period, settings, todayText)` is true for dates in the period after the due date when late changes are off.
- `isLateChange(...)`
- These reuse `dateFromText` and `textFromDate`.

**YOUR TURN (TODOs with hints, plus tests in `tests/shifts.test.js`):**
- `addUnavailable(employee, entry, period, settings, todayText)`
  - Hints: check that the date is there and not in the past. Times are both set or both `null`, with end after start. Refuse when `isAvailabilityClosed`. Set `late`, then push.
- `removeUnavailable(employee, entry, period, settings, todayText)`
  - Hints: `findIndex` and `splice`, the same as `removeShift`. Refuse when closed.
- `isUnavailableFor(employee, shift)` returns true or false.
  - Hints: a whole-day entry on that date blocks the shift. A time window blocks it if it overlaps, using the same overlap test as `shiftWarnings`.
- In `claimShift`, add a refusal when `isUnavailableFor` is true. This is a TODO with a hint, since it's your shift rule.

**I update `shiftWarnings`:** it calls `isUnavailableFor` and gives "Ben is unavailable 9:00–12:00 on …" for a time window.

### `js/app.js`
- Tabs: show My Availability or Team Availability depending on `isManager()`.
- **I write:** rendering, day selection state, the filter state and checkbox wiring, the List/Month toggle, the banner, and the "you already work this day" note.
- On the Available Shifts card in `shiftCard`: if `isUnavailableFor`, show the label instead of Claim.
- **YOUR TURN (handlers at the bottom of the file, next to the others):**
  - `handleMarkUnavailableSubmit()`: one `addUnavailable` per selected day. Check every day first, then save, like Add shift does.
  - `handleRemoveUnavailableClick(entry)`
  - `handleAvailabilitySettingsChange()`

### Other files
- `index.html`: the two new tab buttons and sections. The markup follows the existing tab sections.
- `css/styles.css`: selected, shaded and Late states.
- `js/staff.js`: a new employee starts with `unavailable: []`.
- Existing tests and fixtures in `tests/shifts.test.js` and `tests/staff.test.js`: rename the field.

### Docs
- `docs/SPEC.md`: update Availability, Screens 3, the new Team Availability screen, the Settings line, and the Claim rule.
- Design doc: `docs/superpowers/specs/2026-12-21-availability-design.md`.
- Commit at the end.

## Verification
1. `node tests/shifts.test.js` and `node tests/staff.test.js`.
   - Until your TODOs are written, your new tests FAIL. Everything else should still PASS.
2. Open `index.html` in a browser and try it in laptop width and in iPhone width (DevTools device mode).
   - **As Amy:** select Jan 12 and Jan 13, then mark 09:00–12:00. Select Jan 6 and check that the "you work this day" note shows.
   - **As Carla:** Available Shifts shows the label instead of Claim on Dec 31.
   - **As Manager:**
     - Team Availability list and month views, role and people filters, and the Late label on Ben.
     - Set due to 25 days and allow on: a new entry is tagged Late. Toggle off: Amy's add and remove inside the period are refused with an in-form error.
     - Edit shift 37 and check that it warns about Amy.
