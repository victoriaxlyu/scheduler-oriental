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
- A manager-only **Staff** page lists every employee with their roles and a status: **Invited** (no
  account yet), **Active**, or **Inactive** (left the cafe, listed last).
  - **Add employee**: name, email and roles. Saving creates the employee as Invited and shows an invite
    link with a Copy button. The manager sends it themselves, by text or email. The app doesn't email it.
  - **Invite links** work once and expire after 7 days. **New link** replaces a lost or expired one (the old
    link stops working) and can correct the email while the person is still Invited.
  - Opening the link shows the person's name and email and asks for a password. That creates their account,
    links it to their employee record and makes them Active. Nobody can sign up without a link.
  - **Edit**: changes roles. The name can't be changed. If a removed role still has shifts assigned, a
    warning lists them; saving is still allowed.
  - **Deactivate** (asks first): the person can't see or do anything any more, even if still signed in. Their
    roles are cleared, their upcoming shifts become open, their claims are cancelled and their template
    spots become open. Past shifts keep their name. **Reactivate** asks for their roles again.
  - Invited employees can be assigned shifts. Their shifts show an **Invite pending** label.
  - Nobody can be named "Manager", because the app uses that word.
- There is one manager account, the cafe owner. The manager isn't scheduled for shifts.

## Accounts, privacy and saving
- Supabase holds the data and logins, on its **Free** plan. Sign-in is email and password, with **Forgot
  password** (the reset email is sent through the cafe's Gmail).
  The reset link works once, for one hour, and is used up only when the new password is saved, so an email
  scanner that opens it can't spoil it.
- **Privacy is enforced in the database** (Row Level Security), not only on screen:

  | | Not signed in | Employee | Manager |
  |---|---|---|---|
  | Names, roles, status | – | Read | Read, change |
  | Emails | – | Own | Read, change |
  | Settings | – | Read | Read, change |
  | Periods | – | Published | Read, change |
  | Shifts | – | In published periods | Read, change |
  | Drop reason, who dropped, sick or not | – | Own drops only | Read |
  | Availability, notes, confirmations | – | Own | Read |
  | Templates | – | – | Read, change |

  Employees also get a draft's start date and length, because they confirm availability for it, but
  not its shifts.
- Employees can't write to tables. Drop, cancel drop, claim, save availability and confirm are database
  functions that check the rules again. The manager's changes are saved all or nothing.
- **A save either succeeds or shows an error.** The form stays open with what was typed. If something changed
  on another device since it was loaded, nothing is saved and the person is told.
- Removed shifts are only marked as removed, so they can be recovered.
- "Today" is the date in the cafe's time zone, taken from the manager's device on the first run.
- **Demo:** "Try the demo" on the sign-in page loads sample data in the browser only. Nothing is saved or sent,
  and "Viewing as" switches between the manager and employees. Real accounts don't have "Viewing as".
- **Keys:** only the project URL and the publishable key may be in the code. Secret keys, the database password,
  the Gmail app password and the backup passphrase never go in the repo.
- The rule files (`js/shifts.js`, `js/schedule.js`, `js/hours.js`) make no database calls. Database code is in `js/db.js`.
- Rules written by the user: `whatEmployeeSees` (`js/privacy.js`, what one employee may see) and
  `changesBetween` (`js/changes.js`, what a save has to send).

## Backups
- The Free plan has no backups of its own and pauses a project after about a week with little activity.
- A daily GitHub Action uses the database so it isn't paused. This makes a pause unlikely, not impossible.
- A weekly GitHub Action saves an encrypted copy of all the data, kept 90 days. It can also be run by hand.
  Its passwords are in GitHub Secrets. Losing the database could lose changes since the last backup.

## Opening hours
- Set in Settings, per weekday, with a **Closed** option. Sample data: Monday to Saturday
  10:30 AM–8:30 PM, Sunday 11:30 AM–8:30 PM.
- **First run:** while no hours are set, the manager must enter them before anything else. The panel
  can't be closed until they're saved. It also asks when the first schedule period starts (next Monday
  unless changed), because later periods follow on from it. Picking another day means the Monday of that
  week, shown under the field. "Copy to all days" gives every day Monday's times.
- Stored as `cafeSettings.openingHours`: `null` until set, then one item per weekday (0 is Sunday):
  `{ open: "HH:MM", close: "HH:MM" }`, or `null` for closed.
- Staff may work before opening or after closing. Shifts outside opening hours never show a warning.
- **Day bar:** one thin bar on each day of Availability that has something on it, with a colored piece
  for each marked time and each shift. It runs
  from opening time or the earliest shift start, whichever is earlier, to closing time or the latest
  shift end, whichever is later. Until hours are set, the bar is the whole day. A closed day has no bar, even if someone works it. An employee's bar
  ignores draft shifts, so it can't hint at an unpublished schedule.
- **Later:** special dates in Settings (closed, or different hours, for a single date), with a warning
  when adding a shift on a closed day.

## Schedule periods
- Default length is 2 weeks. The manager can change it.
- A period is a **draft** until the manager publishes it. Employees only see published periods. (assumed)
- Publishing notifies all employees.
- The manager sets how many days before a period starts the schedule comes out. From that day until
  it's published, a banner on every manager page reminds them; the manager still presses Publish.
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
  that time unavailable (`isUnavailableFor`). On Open shifts, such a shift says
  why instead of showing a Claim button.
- **Approval setting** (manager chooses):
  - On: a claim becomes `pending` until the manager approves or declines it. If declined, the shift
    goes back to `offered` (someone is still assigned) or `open` (nobody is).
  - Off: the claim is confirmed immediately and the manager is notified.
- **Edit** (manager): changing the assigned employee clears any drop or claim; the shift becomes
  `scheduled`, or `open` if nobody. If a role change means a pending claimer no longer matches, the
  claim is cleared.
- **Add** (manager): a list of the employees with that role, best matches first. For one person, pick a
  name or "Leave open". For several, tick up to that many; the rest stay open. `details.assignedTo` is an array, with `null` for each open spot; the same person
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
- Employees mark days, or times within days, they can't work, ahead of time. They pick
  a date, or a date range with To date (at most 92 days; an empty To date means one day), and choose
  all day or a start and end time.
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
  even with nothing to mark. A reminder shows on every page until they do. Confirming after the due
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
    `17:00`–`23:59` and shown as "before 1 PM" and "after 5 PM".
  - **Repeats:** if only some dates are affected, the repeat skips those dates and what's left on each
    becomes a one-day entry. If every date that can still change is affected, the repeat itself gets
    the new time. Past and closed dates keep the old time.
  - **Notes:** joined entries keep both notes ("Class; Dentist"). Marking exactly the same time again
    replaces its note. Trimmed entries keep their note.
  - **Late:** a trimmed entry keeps its label. A joined entry is Late if any part of it is.
- **Preview:** adding or editing first shows every change, e.g. "Your Unavailable 1–5 PM on Tue,
  Jan 12 becomes 2–5 PM.", and any dates skipped because they're closed. Nothing changes until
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
  using the normal rules, and Availability tells them so (in the form and in their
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
The look (colors, sizes, components and copy) is in [DESIGN.md](DESIGN.md).

Everyone:
- **Sign in**: email, password, Forgot password and Try the demo. **Set your password** opens from an invite
  link, and **New password** from a reset email. A used, expired or unknown link says so and what to do.
- Signed in, the person's name and **Sign out** are in the top bar, or under More on a phone.

Employees:
1. **Schedule**: a switch between **My shifts** and **Everyone**.
   - **My shifts**: the week, a **Next shift** card with Drop shift, and the week's shifts. On laptop, a
     sidebar also has open shifts to claim and the availability reminder.
   - **My shifts** on a phone is **Week** or **Month** (a dot per shift; tapping a day shows its week).
   - **Everyone**: the whole team's published shifts (date, time, role, who is working). Laptop has
     List, Week (a column per day with a card per shift) and Month. A phone has only the week, as a
     list of days to scroll down.
   - Tapping an open or dropped shift in Everyone shows **Claim shift** if you can take it, or why not
     ("Kitchen only", "You already work then", "You marked this time as Can't work"). Your own
     waiting claim is tagged "Waiting for approval".
   - Every view has a short legend of the colors it uses. Shifts that need cover
     stand out with both a color and a label.
   - **What coworkers can't see**: drop reasons, that a shift was a sick call, and who called in sick.
     The database doesn't send these to them.
   - **Drop form**: Drop opens a panel on the page (a bottom sheet on iPhone, a centered dialog on
     laptop), never a browser pop-up. It shows the shift's date, time and role; a required reason
     box; an "I'm sick or it's an emergency" checkbox with a note that no medical details are needed;
     a message about what happens next that changes with the checkbox (a normal drop stays your
     responsibility until covered; an emergency drop alerts the manager); and "Drop shift" and
     "Keep my shift" buttons. Errors appear inside the form.
   - **Cancel drop**: a button on shifts the current user dropped that nobody has claimed yet.
   - **Grouped shifts**: in Everyone's List, shifts with the same date, times and role show as one card, e.g.
     "Kitchen 10:30 AM – 3:30 PM · 2 of 3 filled" ("filled" means someone is assigned). It is
     collapsed, with "Needs cover" if any spot needs it, and opens to show each person.
2. **Open shifts**: upcoming dropped or open shifts that match the employee's roles, each with Claim, or
   the reason they can't claim it. Their own claims waiting for approval are listed below.
3. **Availability**: a **Month / List** toggle.
   - No separate time off. A day someone must have off is an all-day Can't work, added before the availability due date.
   - **Month** (the default) shows what they've marked in any month up to a year ahead, not just the next period: a day bar on each day. Can't work is red, prefer is blue, and your shift is
     a green piece on the same bar. A day with nothing has no bar. Tapping a day shows it under the calendar, with its
     large bar, its entries and **+ Add preference**, which opens the form for that day.
   - **List**: a card for each day from today on that has something marked, under its month: weekday,
     date; a row per type (✕ Can't work, then ✓ Prefer) with its times; the day bar; "You have a shift" if
     they do; and a quiet line with "Repeats every [weekday]" and "Late" where they apply. Tapping a card
     opens the day (large bar, entries, **+ Add preference**) with a **‹ All days** button back. The legend and the
     note about the bar are under the list.
   - **Times:** short ("3 PM", "3–5 PM", "11 AM–2:30 PM") and worded inside that day's cafe hours: "Until
     3 PM", "After 5 PM", "All day". A time wholly outside the hours isn't listed on the card; the opened day
     still lists it, marked "outside opening hours", so it can be changed or removed.
   - Each entry in an opened day has a ⋯ menu for Edit and Remove (or a Closed label), and shows
     "Every [weekday] until [date]" or "Just this day", its note, and Late if late.
   - **Confirm**: a box with the Confirm button until they confirm, then a pill by the title.
   - **Form** (+ Add preference): **Can't work / Prefer**; a date and an optional To date; All day or a start
     and end time (quarter hours, starting at that day's opening and closing); repeat weekly until a date; a note. Errors appear inside the form.
   - **Preview**: a panel listing every change, with **Go back** (keeps the form filled in) and
     **Confirm changes**. If nothing would change, it says so and has no Confirm button.

Manager:
1. **Schedule**: a **Week / Availability** toggle.
   - **Week**: a grid with people down the side and days across, with each person's shifts and
     availability in their row, on iPhone and laptop.
     - An **Open** row at the top shows spots to fill, including shifts that need cover. On laptop it
       and the day headers stay pinned while scrolling. The last row totals hours and open spots.
     - On iPhone, cells use short codes and symbols. A short legend under the grid explains them.
     - The action buttons (Add shift, Publish, Auto-fill, start a period) are under the grid.
     - Tapping an open spot lists everyone with the role, best matches first, with their hours in the
       period. One tap assigns. Tapping a shift opens Edit. Tapping an empty cell opens Add with
       that date and person filled in.
     - It also starts periods, runs Auto-fill and publishes (see Schedule periods).
   - **Availability** (Team Availability): each day's shifts next to its people, grouped as
     **Working / Preferred / Can't work / No preference**.
     - **Confirmed** box: who hasn't confirmed yet, who confirmed late and who confirmed on time.
       It lists everyone, whatever the filters say.
     - Filters: a checkbox per role and per person. Ticking or unticking a role ticks or unticks
       everyone with it; only the people checkboxes decide who shows. Shifts always show.
     - Each shift shows "2 of 3 filled". Days with unfilled spots are highlighted, with a text label.
     - Toggle between **List** and **Month**. Month shows the shifts and ✕ / ✓ counts on each day.
       With exactly one person shown, the day has their bar (and names and times on laptop) instead of
       only counts.
     - Tapping a day in Month lists who marked what, with **+ Add shift**. In List, tapping a day
       heading opens Add shift with that date filled in.
     - Late entries show a Late label. Notes show here.
   - **Add and Edit** open in a side panel on laptop and a bottom sheet on iPhone. Add has a date, an
     optional To date with weekday checkboxes, start, end, role, number of people and the person list.
     Edit changes one shift. Tapping an open shift in Week shows the suggested people, then the same date, time and role boxes with Save and Remove. A claim waiting for approval has its own block in the grid, tagged "Claim · [name]" in gold. Availability in a cell is a short summary, with the detail and notes in the side panel. Remove asks for confirmation and names the assigned person, if there is
     one, then offers Undo.
   - **Best matches first** (`rankForShift`): whoever is on the shift now, then people who prefer the
     time, then available, then already working, then can't work. Within a group, fewest hours in the
     period first. Adding to several days at once lists preferred, then available, then can't work.
   - **Drop details**: in Edit and in Requests, the manager sees who dropped a shift, the reason, and
     Emergency or Regular drop.
2. **Requests**: claims waiting for approval (later also swaps), each with Approve and Decline.
3. **Staff**: the Staff page above.
4. **Settings**: opening hours, period length, availability due date and "Allow changes after the due
   date", schedule release date, shift templates, role names (add, rename, remove) and approval
   on/off. Renaming a role updates employees, shifts and templates. A role can't be removed while
   an employee, a template or an upcoming shift uses it.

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

Phase 6 also adds a **Changed** label on a shift that was edited after its period was published, shown
to the affected people. (To decide in phase 6: when the label goes away.)

## Design
- Follow [DESIGN.md](DESIGN.md). Its colors, text sizes and corners are CSS variables in `css/styles.css`.
- Never rely on color alone: preferred is blue with a ✓, unavailable red with a ✕ (the Availability
  calendar uses bars and a legend instead of symbols). Shifts that need someone are orange. Red means
  only can't work and notification counts.
- Each page keeps its last view (e.g. List or Month) while the app is open.
- Clean, simple and easy to navigate, with large tap targets.
- iPhone (under 768px): bottom tabs, at most 4, the last being **More**, which holds Sign out ("Viewing as" in the
  demo) and, for the manager, Settings.
- Laptop: the same pages in a top bar, without More.

## Build order
1. Shift rules in `js/shifts.js`
2. Schedule page with sample data: calendar and list views, Open shifts tab
3. Working Drop, Claim and Approve buttons
4. Availability and Schedule Builder
5. Database and logins, with permissions enforced in the database as well as on screen; invite
   links, demo mode and backups
6. Email, then phone notifications
7. AI assistant: turns a message like "I'm out of town from 3/2 to 3/9" into an availability
   change, and shows the dates for the employee to confirm before saving

Only build the phase I ask for. Do not start later phases early.

## How we work together
- I'm relearning JavaScript.
- Claude Code writes the code, including rules and click handlers, except for at most 1–2 rule functions
  per round that best teach how the app works. Those involve real logic, not boilerplate. Claude says
  why it picked them, leaves them as TODOs with hints, and briefly explains the main new code.
- Mine this round: `whatEmployeeSees` (`js/privacy.js`) and `changesBetween` (`js/changes.js`).
- Use plain HTML, CSS and JavaScript for phases 1-3. Keep it beginner-readable and explain new ideas.
