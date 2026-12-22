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
- Choosing single weeks to skip in a repeat, and repeats other than weekly.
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
  `{ date, start, end, late, repeatUntil, note, skipDates }`. A missing `preferred` list counts as empty.
- `repeatUntil` is `null`, or the last possible date of a weekly repeat. The repeat falls on the
  weekday of `date`, its first day. `note` is text, `""` if empty. `skipDates` lists weeks the
  repeat leaves out. The app fills it in; employees can't pick weeks themselves.
- `employee.confirmations` holds `{ periodStart, confirmedOn, late }`, one per confirmed period.

## Rules
- Preferred follows the same checks as unavailable: past dates, times, Late and Closed.
- **Replaced:** overlaps are now trimmed or merged after a preview. See
  `2026-12-22-availability-merge-design.md`. The original rule was:
- Overlap: a time can't be both. Adding either kind is refused if it overlaps an entry of the other
  kind, on any date both cover. A whole day overlaps everything that day; times that only touch
  don't overlap. The message names the day and says to remove the other entry first.
- Every date is checked before any is saved, so one bad day saves none.
- A day already covered by an entry of the same kind, with the same or a longer time, isn't marked
  again. A new note is always kept: it replaces the note on an identical entry, or is saved as its
  own entry on a covered day.
- **Repeats:** `repeatUntil` must be after `date`. A repeat is Late if any of its dates is late.
- **A year ahead:** no date can be more than a year from today.
- **Which dates change:** `splitDates` sorts an entry's dates into past, closed and open. Adding,
  removing and editing touch only the open ones.
  - Past dates stay as history. Removing a repeat that has started ends it on its last date before
    today, which covers the same days as ending it yesterday.
  - Closed dates are skipped and reported to the employee. This applies to date ranges and several
    tapped days too. (Claude's call) If no date is open, the change is refused.
  - Weeks removed between dates that stay go in `skipDates`, so it's still one entry.
- **Editing** removes the old entry from today on, then saves the new one. It works on a copy, so an
  error changes nothing.
- **Confirming:** the first confirmation counts. It's Late if made after the due date, and allowed
  even when changes are closed. Changing availability later doesn't undo it. (Claude's call)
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
  Edit and Remove (or Closed) and Late. A repeat is one line: "Every Tuesday 9:00 AM–12:00 PM, until Mar 30".
  It stays listed until its last date has passed.
- **Form:** Unavailable / Preferred toggle, From and To dates, All day or Part of the day, "Repeat
  weekly" with an Until date, a note, and a button reading "Mark unavailable" or "Mark preferred".
  Typing a date clears tapped days; tapping a day clears the dates. Empty To means one day. A range
  covers every day in it, at most 92 days.
- **Repeat weekly** hides To. Several tapped days make one repeating entry each. (Claude's call)
- **Note:** at most 100 characters, with a reminder not to include medical details. Only the manager
  and the employee who wrote it see it; it shows in the employee's own list.
- The "you work" note shows only for Unavailable, for shifts that overlap the times picked, for tapped days, a range or a repeat.

- **Confirm box** at the top: a request with the button "Confirm availability for [period dates]",
  then "✓ You confirmed…" with the day. Other tabs show a reminder with a link here until it's done.
- **Skipped dates** show in a message above the calendar or list. A repeat with gaps says "(except …)".

## Team Availability
- **Confirmed** box: "Confirmed for [period]: 3 of 5", then Not yet, Confirmed late and Confirmed.
  It ignores the filters.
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
  (✕, red outline) people; someone with both gets both. Unfilled days also say "1 unfilled". Clicking the day opens Add.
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
  - Rules, with tests: `entryCoversDate`, `entriesOverlap`, `preferenceFor`, `splitDates`,
    `confirmationStatus`.
  - Handlers: `handleMarkAvailabilitySubmit`, `handleTeamShiftClick(shiftIds)`,
    `handleConfirmAvailabilityClick`.
- **Claude:** everything else, including the changes to the user's four earlier rules, saving,
  editing and confirming.
- Until the TODOs are written the page must still load, and marking tapped days unavailable must
  still work.
