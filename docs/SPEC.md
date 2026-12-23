# Oriental Cafe Scheduler: Spec

A web app for scheduling cafe staff. It must work well on iPhone and laptop.
Items marked (assumed) are defaults to confirm with the manager.

## People
- **Manager**: sets periods, shifts, staff and settings.
- **Employee**: views all shifts, sets availability, drops, claims and swaps shifts.
- Each employee has one or more roles (e.g. kitchen, cashier), stored as an array (`employee.roles`).
  The manager picks them from a multi-select when adding or editing an employee.
- Role names are not hardcoded. The manager adds, renames and removes them in Settings, and the
  app reads the list from there.

## Staff and invites
- **Now (sample data):** a manager-only **Staff** panel lists every employee with their roles and a
  status, **Invited** or **Active**. Sample employees are Active.
  - **Add employee**: name, email and roles. Saving creates the employee as Invited and shows a
    placeholder invite link with a Copy button. Nothing is sent.
  - **Edit**: changes roles. Name and email can't be changed, because shifts refer to people by
    name. If a removed role still has shifts assigned, a warning lists them; saving is still allowed.
  - Invited employees can be assigned shifts. Their shifts show an **Invite pending** label.
  - Invited employees don't appear in "Viewing as", because they have no account yet.
- **Phase 5 (TODO):** the manager sends the invite link by email. The employee opens it, creates an
  account and signs in. The account is linked to that employee record, so the manager controls
  their roles and shifts. Invite links expire and work only once. The invite email and account
  linking are left as TODOs in the code until then.

## Schedule periods
- Default length is 2 weeks. The manager can change it.
- A period is a **draft** until the manager publishes it. Employees only see published periods. (assumed)
- Publishing notifies all employees.
- The manager sets how many days before a period starts the schedule comes out. From that day until
  it's published, a banner on every manager tab reminds them; the manager still presses Publish.
  (assumed: reminder, not automatic)
- Length is 1 to 8 whole weeks. A new period starts the day after the last one ends, as a draft. A new
  length applies to periods started afterwards.
- Stored as `periods`: `[{ start, days, status: "draft" or "published", publishedOn }]`. Employees see
  a shift only if its date is in a published period.
- **Starting a period** offers three options:
  - **Copy the last period** (the default), people included, matched by week and weekday. Drops and
    claims are cleared. Anyone now unavailable stays assigned and is flagged. Someone who no longer has
    the role is replaced by an open spot, and the manager is told.
  - **Fill from templates**, with each template's usual people.
  - **Start empty**.
- **Start over** clears the last period while it's a draft, after asking, so another option can be picked.
- **Auto-fill open spots** (drafts only) uses only people with the right role who aren't unavailable and
  have no overlapping shift. It prefers people who marked the time preferred, then spreads hours evenly.
  Spots with the fewest possible people go first. The result stays a draft to review, with an Undo.
- **Publishing** first shows a checklist: open spots, warnings, and who hasn't confirmed availability.
  The manager can publish anyway. A published period can still be edited, and changes show immediately.
- There is no weekly hours limit.

## Shift templates
- A template has: days of the week, start time, end time, role, number of people needed, and an
  optional **usual person** for each spot.
- The manager can apply one template to several days at once (e.g. Mon-Fri 10:30-3:30).
- Weekends can have different times.
- Times and number of people needed can be changed for each period.
- A new period can be filled from the templates. The manager can then add, edit or remove single shifts.
  Changing a template later doesn't change periods already started.

## Shift rules
Statuses: `scheduled`, `offered`, `open`, `pending`

- **Drop, not an emergency**: a reason is required. Status becomes `offered`. The original employee
  stays responsible for finding a cover until one is confirmed. There is no cutoff: a shift can be
  dropped at any time before it starts. If nobody covers it, the original employee must work it.
- **Drop, sick or emergency**: status becomes `open`, nobody is assigned, and the manager is
  notified right away. Do not ask for medical details. The employee is asked to help find a cover,
  but the shift stays `open`, so anyone with the matching role can claim it.
- **Every drop records who dropped it** (`droppedBy`), because an open shift has nobody assigned.
- Each drop also records whether it was an emergency (`dropWasEmergency`).
- **Cancel drop**: the employee who dropped a shift can cancel the drop while nobody has claimed it
  (status `offered` or `open`, not `pending`). The shift goes back to `scheduled`, assigned to them,
  with the drop reason cleared. If it was a sick or emergency drop, the manager is told it was
  cancelled. (assumed)
- **Claim**: only an employee with the matching role, who is available and has no overlapping
  shift, can claim. `claimShift` refuses anyone without the shift's role, and anyone who marked
  that time unavailable (`isUnavailableFor`). On Available Shifts, such a shift shows "You marked
  this time unavailable" instead of a Claim button.
- **Approval setting** (manager chooses):
  - On: a claim becomes `pending` until the manager approves or declines it. If declined, the shift
    goes back to `offered` (someone is still assigned) or `open` (nobody is).
  - Off: the claim is confirmed immediately and the manager is notified.
- **Edit** (manager): changing the assigned employee clears any drop or claim; the shift becomes
  `scheduled`, or `open` if nobody. If a role change means a pending claimer no longer matches, the
  claim is cleared.
- **Add** (manager): one dropdown per person needed. Each lists only employees with that role, plus
  "Leave open". `details.assignedTo` is an array, with `null` for each open spot; the same person
  can't be picked twice. The data keeps one shift per person. The form can add the same shift to
  several days at once (From/To dates plus weekday checkboxes, at most 92 days); `addShift` handles
  one date and is called once per date, after every date has been checked.
- **Warnings** (manager): assigning someone who is unavailable then (a whole day, or a time window
  that overlaps the shift), or who already has an overlapping shift, shows a warning in the form.
  It never blocks saving.
- **Remove** (manager): the assigned employee is notified (TODO until notifications exist). An Undo
  shows for 6 seconds, using the shift `removeShift` returns. The notification is sent only once
  the Undo window passes, so an undone removal notifies nobody.
- **Swap**: two employees trade shifts. Both must agree and both must match the roles.
  The approval setting applies to swaps too.

## Availability
- Employees mark days, or times within days, they can't work, ahead of time. They can select
  several days at once, or enter a From/To date range (at most 92 days; an empty To means one
  day), and give them the same choice: all day, or a From/To time window.
- They can also mark days or times they'd **prefer** to work, the same way. Preferred is optional
  and only a hint for the manager: it never blocks a claim or a save, and never shows a warning.
- Either kind can **repeat weekly** until a date, at most a year ahead (e.g. every Tuesday 9–12,
  until Mar 30). A repeat is stored as one entry. It is Late if any of its dates would be late.
- **Up to a year ahead:** nothing can be marked more than a year from today ("You can only mark up
  to a year ahead").
- **Past dates never change:** they can't be added, changed or removed, including through repeats.
  Removing or editing a repeat affects today onward: the old repeat ends on its last date before
  today and stays as history. An edited repeat continues as a new entry.
- **Closed dates are skipped, not blocking:** if some dates of a repeat or a date range are closed,
  adding, editing or removing skips those and applies to the rest, and the employee is told which
  dates were skipped. If every date is closed, the change is refused.
- **Edit** (employee): each entry in the list has Edit, which loads it into the form.
- **Confirming:** each employee presses **Confirm availability for [period dates]** by the due date,
  even with nothing to mark. A reminder shows on every tab until they do. Confirming after the due
  date is allowed, even when changes are closed, and is marked **Late**. Later changes don't undo it.
  Stored as `employee.confirmations`: `[{ periodStart, confirmedOn, late }]`.
- Any entry can have a short **note** (e.g. "out of town"), shown only to the manager and the
  employee who wrote it. The form asks people not to include medical details.
- Stored as `employee.unavailable`, one entry per day (or per weekly repeat):
  `{ date: "YYYY-MM-DD", start: "HH:MM" or null, end: "HH:MM" or null, late: true/false,
  repeatUntil: "YYYY-MM-DD" or null, note: "", skipDates: [] }`. For a weekly repeat, `date` is the
  first day and `skipDates` lists the weeks it leaves out.
  `start` and `end` are both `null` for a whole day. Preferred times are stored the same way in a
  separate list, `employee.preferred`, and follow the same due date, Late and Closed rules.
- **The newest entry wins.** The same time can't be both unavailable and preferred, so saving an
  entry adjusts the older ones on the same days:
  - **Other type:** the new time is cut out, which trims or splits the older entry. E.g. unavailable
    1–5 PM, plus preferred 11 AM–2 PM, gives preferred 11–2 and unavailable 2–5. Times that only
    touch aren't cut. A whole day replaces everything of the other type that day.
  - **Same type:** overlapping or touching times become one entry. E.g. unavailable 1–5, plus
    unavailable 3–6, gives unavailable 1–6. Marking a time that's already covered adds nothing.
  - **Cutting a whole day** leaves the time before and after, stored as `00:00`–`13:00` and
    `17:00`–`23:59` and shown as "before 1:00 PM" and "after 5:00 PM".
  - **Repeats:** if only some dates are affected, the repeat skips those dates and what's left on each
    becomes a one-day entry. If every date that can still change is affected, the repeat itself gets
    the new time. Past and closed dates keep the old time.
  - **Notes:** joined entries keep both notes ("Class; Dentist"). Marking exactly the same time again
    replaces its note. Trimmed entries keep their note.
  - **Late:** a trimmed entry keeps its label. A joined entry is Late if any part of it is.
- **Preview:** adding or editing first shows every change, e.g. "Your Unavailable 1:00–5:00 PM on Tue,
  Jan 12 becomes 2:00–5:00 PM.", and any dates skipped because they're closed. Nothing changes until
  the employee confirms. Remove has no preview.
- **Period and due date:** employees confirm availability for `upcomingPeriod`, the first unpublished
  period starting after today (or the next one due, if it isn't started). The manager sets `dueDaysBefore`; the due date is the period start minus
  that many days. Employees and the manager see the due date in a banner.
- **After the due date** the manager chooses, with a toggle (`allowLateChanges`):
  - On: changes are still saved, and new entries are marked **Late** for the manager.
  - Off: dates inside the period are closed and don't change (see above).
  - Changes on the due date itself are on time. The same rule covers every period whose due date has
    passed, including published ones, so publishing doesn't reopen closed dates. Dates in no period
    are never late or closed. Past dates can't be marked.
- The manager sees a warning when placing someone who is unavailable, and an unavailable employee
  can't claim the shift (see Shift rules).
- Marking a date unavailable does not remove a shift already assigned. The employee must drop it
  using the normal rules, and My Availability tells them so (on the selected days and in their
  list of unavailable times).
- Rules in `js/shifts.js` written by the user: `checkUnavailableEntry`, `addUnavailable`,
  `removeUnavailable`, `isUnavailableFor`, `entryCoversDate`, `entriesOverlap`, `preferenceFor`
  (`off`, `preferred` or `none`), `splitDates` (past, closed and open dates), `subtractTime` (trim or
  split) and `mergeTimes` (join). For the Schedule Builder: `canWork` (can this person take this spot?).
- Written by Claude: the weekly repeat, note, trim and merge changes to the first four,
  `confirmationStatus` (`confirmed`, `late` or `missing`), `cutFromList`, `mergeIntoList`,
  `planAvailability` (works out a change on a copy), `applyPlan` (saves it), `availabilityChanges`
  (what the preview lists), `entryDates`, `partOfEntry`, `checkRepeat`, `lastMarkableDate`,
  `isEntryLate`, `confirmAvailability`, `checkPreferredEntry`, `addPreferred`, `removePreferred`,
  `availabilityDueDate`, `periodEndDate`, `isInPeriod`, `isPastDue`, `isLateChange`,
  `isAvailabilityClosed`.

## Screens
Everyone:
1. **Schedule**: toggle between calendar view and list view (date, time, role, who is working).
   Shifts that need cover stand out with both a color and a label.
   - **Drop form**: Drop opens a panel on the page (a bottom sheet on iPhone, a centered dialog on
     laptop), never a browser pop-up. It shows the shift's date, time and role; a required reason
     box; a "This is sickness or an emergency" checkbox with a note not to include medical details;
     a message about what happens next that changes with the checkbox (a normal drop stays your
     responsibility until covered; an emergency drop alerts the manager); and "Drop shift" and
     "Keep my shift" buttons. Errors appear inside the form.
   - **Cancel drop**: a button on shifts the current user dropped that nobody has claimed yet.
   - **Drop details** (manager only): on `offered`, `open` and `pending` shifts the manager sees who
     dropped it, the reason, and Emergency or Regular drop. Other employees never see the reason.
   - **Add, Edit, Remove shifts** (manager only): an Add shift button, and Edit and Remove on every
     shift. Add has From/To dates and weekday checkboxes, start, end, role, number of people needed
     and one dropdown per person (see Shift rules). Edit changes one shift: date, times, role and
     one person. Clicking a day in the calendar opens Add with that date filled in. Remove asks for
     confirmation on the page and names the assigned person, if there is one, then offers Undo. A
     shift with nobody assigned is `open`. The top of the Add panel shows that day's shifts and
     who is working, preferred, off or has no preference.
   - **Person dropdowns** (Add and Edit) list preferred people first, then no preference, then
     unavailable, with labels such as "Amy (preferred)" and "Ben (off 9–12)".
   - **Grouped shifts**: shifts with the same date, times and role show as one card, e.g.
     "Kitchen 10:30 AM – 3:30 PM · 2 of 3 filled" ("filled" means someone is assigned). It is
     collapsed, with "Needs cover" if any spot needs it, and opens to show each person with their
     own buttons. It starts open if it involves you. Available Shifts still lists each spot.
2. **Available Shifts**: a separate tab with every dropped or open shift and a Claim button.
3. **My Availability** (employees only): a **List / Month** toggle, with the form below both.
   - **Month** (the default): the upcoming period and days with a shift are marked. Unavailable days
     have a red outline and preferred days a green one; a day with both is red. Text on the day
     gives the full time, e.g. "✕ Off all day", "✕ Off 1:25–3:00 PM" or
     "✓ Prefers 9:00 AM–1:00 PM". Selected days have a filled background and say "Selected".
   - **List**: upcoming unavailable and preferred times, each with Edit and Remove (or a Closed
     label) and a Late label if late.
   - **Confirm**: a box at the top with the Confirm button, or the day they confirmed.
   - **Form**: an **Unavailable / Preferred** toggle; tapped days or From/To dates (using one clears
     the other); All day or Part of the day; Repeat weekly until a date; a note; then
     **Mark unavailable** or **Mark preferred**. Errors appear inside the form.
   - **Preview**: a panel listing every change, with **Go back** (keeps the form filled in) and
     **Confirm changes**. If nothing would change, it says so and has no Confirm button.

Manager only:
4. **Schedule Builder**: a grid of one week, people down the side and days across, with each person's
   shifts and availability in their row, on iPhone and laptop.
   - An **Open** row at the top counts unfilled spots. It and the day headers stay pinned while scrolling.
   - On iPhone, cells use short codes and symbols. A legend under the grid explains every one.
   - Tapping an open spot lists everyone with the role: preferred, then no preference, then off, with
     their hours in the period. One tap assigns.
   - The page also starts periods, runs Auto-fill and publishes (see Schedule periods).
5. **Team Availability** (in place of My Availability): each day's shifts next to its people, grouped
   as **Working / Preferred / Off / No preference**, so the manager can staff a day without switching
   pages.
   - **Confirmed** box: who hasn't confirmed yet, who confirmed late and who confirmed on time.
     It lists everyone, whatever the filters say.
   - Filters: a checkbox per role and per person. Ticking or unticking a role ticks or unticks
     everyone with it; only the people checkboxes decide who shows. Shifts always show.
   - Each shift shows "2 of 3 filled". Days with unfilled spots are highlighted, with a text label.
   - Toggle between **List** (each day of the period, then other upcoming dates with a shift or an
     entry) and **Month** (shifts and names on laptop, counts on iPhone). Preferred people have a ✓
     and a green outline, unavailable people a ✕ and a red one.
   - Tapping a day opens Add shift with that date filled in. In Month on iPhone it opens a list of
     the day instead, with an Add shift button. Tapping a shift opens Edit; if it has several spots,
     the day's list opens so the manager can pick one.
   - Late entries show a Late label and color. Notes show here.
6. **Manage**: one tab holding the manager-only pages:
   - **Staff**: the Staff panel above.
   - **Requests**: claims and swaps waiting for approval, each with Approve and Decline.
   - **Settings**: period length, availability due date and "Allow changes after the due date",
     schedule release date, shift templates, role names (add, rename, remove), approval on/off.
     Renaming a role updates employees, shifts and templates. A role can't be removed while an employee,
     a template or an upcoming shift uses it.

## Notifications (phone and email)
| Event | Who is told |
|---|---|
| Schedule published | Each employee, one notification each (not one per shift) |
| Published period edited | The affected employees |
| Shift dropped, offered or open | Manager and eligible employees |
| Sick or emergency call-off | Manager, immediately |
| Sick or emergency drop cancelled | Manager (assumed) |
| Claim or swap requested, approved or declined | Manager and the employees involved |
| Shift removed by the manager (after the Undo window) | The employee who was assigned |
| Invite (phase 5) | The new employee, by email |

Phase 6 also adds a **Changed** label on a shift that was edited after its period was published, shown
to the affected people. (To decide in phase 6: when the label goes away.)

## Design
- Never rely on color alone: preferred has a ✓, unavailable a ✕, and every calendar has a legend.
- Each page keeps its last view (e.g. List or Month) while the app is open.
- Clean, simple and easy to navigate, with large tap targets.
- iPhone: bottom tabs, at most 5, with list view as the default, except My Availability, which opens
  in Month. (assumed)
- Laptop: full calendar as the default. (assumed)

## Build order
1. Shift rules in `js/shifts.js`
2. Schedule page with sample data: calendar and list views, Available Shifts tab
3. Working Drop, Claim and Approve buttons
4. Availability and Schedule Builder
5. Database and logins, with permissions enforced in the database as well as on screen; invite
   emails and account linking
6. Email, then phone notifications
7. AI assistant: turns a message like "I'm out of town from 3/2 to 3/9" into an availability
   change, and shows the dates for the employee to confirm before saving

Only build the phase I ask for. Do not start later phases early.

## How we work together
- I'm relearning JavaScript and want to write about half the code.
- I write: shift rules and button click handlers. Leave these as TODOs with hints.
- Claude Code writes: page layout, styling, setup, database connection.
- Use plain HTML, CSS and JavaScript for phases 1-3. Keep it beginner-readable and explain new ideas.
