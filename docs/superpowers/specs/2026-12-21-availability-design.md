# Availability (phase 4, part 1): Design

## Intent
Employees mark the days and times they can't work before the schedule is made. The manager sees
everyone's availability in one place, with late entries marked, and decides whether changes are
still allowed after the due date. The shift form warnings and Claim use the same data, so nobody
is scheduled into, or claims, a time they said they can't work.

## Goals
- My Availability (employees): select several days, mark each one All day or From/To. See the due date.
- Team Availability (manager): List or Month view, role and person filters, Late labels, and the
  settings (due days and late changes on/off).
- Add/Edit warnings and Claim respect time windows, not just whole days.
- Works on iPhone (375px) and laptop.

## Non-goals
- Real schedule periods, draft and publish, or the Schedule Builder (phase 4, part 2).
- A Settings tab (the settings box lives on Team Availability for now).
- Notifying the manager about late changes (phase 6).

## Anti-goals
- Marking a day unavailable must never drop or change a shift. The page says to use Drop.
- Employees never see other people's availability.

## Approaches considered
- **Due date counts from…**
  - **A. One sample `upcomingPeriod`** (chosen): smallest change, and it fits until periods are built.
  - B. Real periods with draft/publish: correct long-term, but it's Schedule Builder work.
- **Team view layout:** the user chose both List by date and Month calendar, with a toggle.
  A people × days grid was dropped: 14 columns don't fit on iPhone.
- **Filters:** role boxes toggle everyone with that role (chosen). "Must match both" and
  "match either" were dropped because people would appear or vanish for no obvious reason.
- **Claim when unavailable:** a label instead of the button (chosen). Hiding the shift was dropped
  (confusing), and so was letting them press Claim and get an error (a dead end).

## Decisions
- Data: `employee.unavailable = [{ date, start, end, late }]`, one entry per day; `null` times = whole day.
- `availabilitySettings = { dueDaysBefore, allowLateChanges }`, and
  `upcomingPeriod = { start, days }` in `js/sample-data.js`.
- Due date = period start − `dueDaysBefore`. A change on the due date is on time.
- Late and closed only apply to dates inside the upcoming period (Claude's call).
- When changes are closed, removing is refused too. When they're allowed, a removal just removes,
  with nothing tagged (Claude's call).
- Past dates can't be marked (Claude's call).

## Who writes what (CLAUDE.md)
- **User:** `checkUnavailableEntry`, `addUnavailable`, `removeUnavailable`, `isUnavailableFor`, the
  availability check in `claimShift`, and the handlers `handleMarkUnavailableSubmit`,
  `handleRemoveUnavailableClick` and `handleAvailabilitySettingsChange`. They're left as TODOs with
  hints, with tests in `tests/shifts.test.js`.
  - `checkUnavailableEntry` was split out of `addUnavailable`, so the handler can check every
    selected day before saving any of them. That's the same pattern as `checkShiftDetails` and `addShift`.
- **Claude:** due-date helpers, the `shiftWarnings` update, both tabs, the filters, the views,
  styles, sample data and the docs/SPEC.md update.
