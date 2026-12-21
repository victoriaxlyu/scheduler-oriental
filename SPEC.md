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
- The manager sets how many days before a period starts the schedule comes out. The app reminds
  the manager when it is due; the manager still presses Publish. (assumed: reminder, not automatic)
- There is no weekly hours limit.

## Shift templates
- A template has: days of the week, start time, end time, role, number of people needed.
- The manager can apply one template to several days at once (e.g. Mon-Fri 10:30-3:30).
- Weekends can have different times.
- Times and number of people needed can be changed for each period.
- A new period is filled from the templates. The manager can then add, edit or remove single shifts.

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
  several days at once and give them the same choice: all day, or a From/To time window.
- Stored as `employee.unavailable`, one entry per day:
  `{ date: "YYYY-MM-DD", start: "HH:MM" or null, end: "HH:MM" or null, late: true/false }`.
  `start` and `end` are both `null` for a whole day.
- **Period and due date:** until real periods exist, sample data has one `upcomingPeriod`
  (`{ start, days }`). The manager sets `dueDaysBefore`; the due date is the period start minus
  that many days. Employees and the manager see the due date in a banner.
- **After the due date** the manager chooses, with a toggle (`allowLateChanges`):
  - On: changes are still saved, and new entries are marked **Late** for the manager.
  - Off: adding or removing entries on dates inside the period is refused ("closed").
  - Changes on the due date itself are on time. Dates outside the upcoming period are never late
    or closed. Past dates can't be marked.
- The manager sees a warning when placing someone who is unavailable, and an unavailable employee
  can't claim the shift (see Shift rules).
- Marking a date unavailable does not remove a shift already assigned. The employee must drop it
  using the normal rules, and My Availability tells them so (on the selected days and in their
  list of unavailable times).
- Rules in `shifts.js` (written by the user): `checkUnavailableEntry`, `addUnavailable`,
  `removeUnavailable`, `isUnavailableFor`. Helpers (Claude): `availabilityDueDate`,
  `periodEndDate`, `isInPeriod`, `isPastDue`, `isLateChange`, `isAvailabilityClosed`.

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
     shift with nobody assigned is `open`.
   - **Grouped shifts**: shifts with the same date, times and role show as one card, e.g.
     "Kitchen 10:30 AM – 3:30 PM · 2 of 3 filled" ("filled" means someone is assigned). It is
     collapsed, with "Needs cover" if any spot needs it, and opens to show each person with their
     own buttons. It starts open if it involves you. Available Shifts still lists each spot.
2. **Available Shifts**: a separate tab with every dropped or open shift and a Claim button.
3. **My Availability** (employees only): a month calendar of the days they can't work, with the
   upcoming period marked and a mark on days they have a shift. Tap days to select several, choose
   All day or Part of the day (From/To), then **Mark unavailable**. Errors appear inside the form.
   Below: "My unavailable times", each with Remove (or a Closed label) and a Late label if late.

Manager only:
4. **Schedule Builder**: calendar of the period, unfilled spots highlighted, and a list of
   available staff with the right role for the selected shift.
5. **Team Availability** (in place of My Availability): everyone's unavailable times.
   - An availability settings box: due days before the period, and "Allow changes after the due
     date". (It moves to Settings once that screen exists.)
   - Filters: a checkbox per role and per person. Ticking or unticking a role ticks or unticks
     everyone with it; only the people checkboxes decide who shows.
   - Toggle between **List** (each day of the period with who is off, then other upcoming dates)
     and **Month** (names on each day on laptop, a count on iPhone; tap a day to list it).
   - Late entries show a Late label and color.
6. **Requests**: claims and swaps waiting for approval.
7. **Settings**: period length, availability due date and late changes on/off (for now on Team
   Availability), schedule release date, shift templates, staff (the Staff panel above), role
   names (add, rename, remove), approval on/off.

## Notifications (phone and email)
| Event | Who is told |
|---|---|
| Schedule published or changed | Affected employees |
| Shift dropped, offered or open | Manager and eligible employees |
| Sick or emergency call-off | Manager, immediately |
| Sick or emergency drop cancelled | Manager (assumed) |
| Claim or swap requested, approved or declined | Manager and the employees involved |
| Shift removed by the manager (after the Undo window) | The employee who was assigned |
| Invite (phase 5) | The new employee, by email |

## Design
- Clean, simple and easy to navigate, with large tap targets.
- iPhone: bottom tabs, with list view as the default. (assumed)
- Laptop: full calendar as the default. (assumed)

## Build order
1. Shift rules in `shifts.js`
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
