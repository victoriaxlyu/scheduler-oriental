# Preferred times and staffing from Team Availability (phase 4, part 2): Design

## Intent
Employees can say when they'd like to work, not only when they can't. The manager can see a day's
shifts next to who is preferred, available and unavailable, and add or edit shifts right there,
without switching pages.

## Goals
- Calendar entries show full times: "Off 1:25–3:00 PM" or "Off all day".
- My Availability: an Unavailable / Preferred toggle, a From/To date range, and a List / Month toggle.
- Team Availability: each day's shifts and people. Tap a day to add a shift, tap a shift to edit it.
- Weekly repeats and an optional note on any entry.
- Person dropdowns sorted by preference. Unfilled spots stand out.
- One Manage tab for Staff, Requests and Settings.
- Works on iPhone (375px) and laptop.

## Non-goals
- Schedule periods, draft and publish, the Schedule Builder's staffing suggestions, notifications.
- Skipping one week of a repeat (remove it and add two shorter ones), and repeats other than weekly.
- New Requests or Settings features. Those pages only hold what already exists.

## Anti-goals
- Preferred must never block a claim, stop a save or show a warning.
- Marking a time must never drop or change a shift.
- Employees never see other people's availability.

## Approaches considered
- **Storing preferred times**
  - **A separate `employee.preferred` list** (chosen by the user): the claim and warning rules never
    read it, so it can't block anything. Costs some near-duplicate code, which Claude writes.
  - One list with a `kind`: less code, but reworks finished functions and tests, and one missed
    `kind` check would make a preferred day block claims.
  - Two lists with shared functions taking `kind`: least repetition, but rewrites working code.
- **Tapping a day in Team Month on iPhone**
  - **Open a grouped list of the day, with an Add shift button** (chosen by the user on approval,
    replacing their earlier pick of opening Add shift at once).
- **Storing repeats**
  - **One entry with an end date** (chosen by the user): one line to show and remove.
  - One entry per week: simpler rules, but a long list, and removing it means many taps.

## Data
- `employee.unavailable` and `employee.preferred` hold entries of the same shape:
  `{ date, start, end, late, repeatUntil, note }`. A missing `preferred` list counts as empty.
- `repeatUntil` is `null`, or the last possible date of a weekly repeat. The repeat falls on the
  weekday of `date`, its first day. `note` is text, `""` if empty.

## Rules
- Preferred follows the same checks as unavailable: past dates, times, Late and Closed.
- Overlap: a time can't be both. Adding either kind is refused if it overlaps an entry of the other
  kind, on any date both cover. A whole day overlaps everything that day; times that only touch
  don't overlap. The message names the day and says to remove the other entry first.
- Every date is checked before any is saved, so one bad day saves none.
- Adding an entry identical to one already there (same date, times and repeat) adds nothing, but a
  new note replaces the old one.
- **Repeats:** `repeatUntil` must be after `date` and at most a year later. A repeat is Late if any
  of its dates would be late, and adding or removing it is refused if any of its dates is closed.
- `preferenceFor(employee, when)` returns `"off"`, `"preferred"` or `"none"`; off wins. `when` is
  `{ date, start, end }`, with `null` times to ask about the whole day.

## My Availability
- **List / Month** toggle. Month is the default on both devices, because tapping days needs the
  calendar. (Claude's call) The form is below both views.
- **Month:** red outline for days with an unavailable entry, green for preferred only. If a day has
  both, the outline is red and the text lists both. Text: "✕ Off all day", "✕ Off 1:25–3:00 PM",
  "✓ Prefers 9:00 AM–1:00 PM", one line per entry. AM/PM is written once when both times share it.
  Selected days get a filled background and the word "Selected", since ✓ means preferred.
- **List:** upcoming entries of both kinds in date order, labeled ✕ Unavailable or ✓ Preferred, with
  Remove (or Closed) and Late. A repeat is one line: "Every Tuesday 9:00 AM–12:00 PM, until Mar 30".
  It stays listed until its last date has passed.
- **Form:** Unavailable / Preferred toggle, From and To dates, All day or Part of the day, "Repeat
  weekly" with an Until date, a note, and a button reading "Mark unavailable" or "Mark preferred".
  Typing a date clears tapped days; tapping a day clears the dates. Empty To means one day. A range
  covers every day in it, at most 92 days.
- **Repeat weekly** hides To. Several tapped days make one repeating entry each. (Claude's call)
- **Note:** at most 100 characters, with a reminder not to include medical details. Only the manager
  and the employee who wrote it see it; it shows in the employee's own list.
- The "you work that day" note shows only for Unavailable, for tapped days, a range or a repeat.

## Team Availability
- Filters and the List / Month toggle stay. Filters choose people; shifts always show.
- People are grouped as **Working / Preferred / Off / No preference**. Each person appears once: a
  working person is under Working, with any off or preferred time beside their name. (Claude's call)
  Off includes people off for part of the day, with the times. Notes and Late labels show here.
- Shifts with the same date, times and role show together with "2 of 3 filled". Days with an
  unfilled spot (nobody assigned) are highlighted in amber with text such as "1 unfilled".
- **List:** every day of the period, then other upcoming dates that have a shift or an entry. Each
  day has a tappable heading (opens Add), its shifts, then the four groups. A repeat adds dates only
  inside the period, so one repeat doesn't fill the list.
- **Month, laptop:** each day lists its shifts, then chips for preferred (✓, green outline) and off
  (✕, red outline) people. Clicking the day opens Add.
- **Month, iPhone:** counts of shifts, preferred, off and unfilled. Tapping the day opens the **day
  list** panel: its shifts, the four groups and an Add shift button.
- **Tapping a shift** opens Edit. Edit changes one spot, so a shift with several spots opens the day
  list, where each spot can be tapped. (Claude's call)
- Outlines go on people, not on whole days, because most days would have both. (Claude's call)
- The detail box under the calendar goes away.

## Add shift panel
- In Add mode, a "This day" section at the top shows the From date's shifts and the same four
  groups, ignoring the filters. It updates when From changes, wherever Add is opened from.
- **Person dropdowns (Add and Edit):** preferred first, then no preference, then off, by name within
  each. Labels: "Amy (preferred)", "Ben (off 9–12)", "Dev (off all day)". "Leave open" stays first.
- They compare with the shift's times once both are filled in, and the whole day before that. Someone
  off at another time that day isn't sorted last, but their label still says when. For several dates,
  anyone off on at least one sorts last, e.g. "Ben (off 2 of 5 days)". (Claude's call)
- Re-sorting keeps the current picks.

## Legends
- Under every calendar: Schedule week and month, My Availability month and Team Availability month.
  Each explains only the marks that calendar uses.

## Navigation
- Manager tabs: Schedule, Available Shifts, Team Availability, Manage (4). Employees keep their 3.
  Same tabs on laptop.
- **Manage** has three sections: **Staff** (opens the existing panel; its button leaves the Schedule
  tab), **Requests** (pending claims with the existing Approve button) and **Settings** (the
  availability settings box, moved from Team Availability). The rest comes in its own phase.
- Each page keeps its last view until the app is reloaded or closed.

## Who writes what (CLAUDE.md)
- **User**, as TODOs with hints (the user asked for only the few that best explain the program):
  - Rules, with tests: `entryCoversDate(entry, dateText)`, `entriesOverlap(a, b)`,
    `preferenceFor(employee, when)`.
  - Handlers: `handleMarkAvailabilitySubmit` (renamed from `handleMarkUnavailableSubmit`) and
    `handleTeamShiftClick(shiftIds)`.
- **Claude:** everything else, including `handleTeamDayClick`, `entryDates`, `checkRepeat`,
  `isEntryLate`, `isEntryClosed`, and the changes to `checkUnavailableEntry`, `addUnavailable`,
  `removeUnavailable` and `isUnavailableFor`.
- Until the TODOs are written the page must still load, and marking tapped days unavailable must
  still work.
