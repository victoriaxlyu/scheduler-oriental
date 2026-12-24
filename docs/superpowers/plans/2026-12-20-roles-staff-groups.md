# Roles, Staff, Grouped Shifts and Undo: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (the user chose Native last round) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.
> When execution starts, copy this file to `docs/superpowers/plans/2026-12-20-roles-staff-groups.md`, and add a "Superseded" note to `docs/superpowers/plans/2026-12-20-manager-shift-tools.md` (Task 1).

## Context
The manager tools from the last plan assumed one role per employee, one person per Add, a single date per Add, and no employee management. The user has new decisions:
- employees can have several roles
- multi-person shifts show as grouped cards
- the Add form has one dropdown per person and can cover several days
- warnings for unavailable or double-booked people
- Undo after Remove
- a role check in `claimShift`
- a small Staff panel built around invites (phase 5 sends them)

This plan updates the spec, the data, the rules and the UI to match.

**Goal:** All of the decisions above work on the page with sample data. The user's TODOs are updated, and nothing is sent anywhere.
**Architecture:**
- Rules are pure functions, tested in Node: shift rules in `js/shifts.js`, and employee rules in a new `js/staff.js`.
- The UI goes in `js/app.js`, `index.html` and `css/styles.css`, reusing the `.sheet` panels, the `closeOnBackdropClick` helper and textContent-built elements.
**Tech Stack:** plain HTML, CSS and JS; `node:assert` tests; no dependencies.
**Spec:** `docs/SPEC.md`. Task 1 updates it.
**Test command:** `node tests/shifts.test.js; node tests/staff.test.js`

## Decisions (from the user)
- **Roles:** `employee.roles` is an array, chosen in a roles multi-select. A checkbox group gives large tap targets.
- **Grouped cards:** shifts with the same date, start, end and role show as one grouped card, e.g. "Kitchen 10:30 AM – 3:30 PM · 2 of 3 filled". They stay separate shifts in the data.
  - "Filled" means `assignedTo !== null`.
  - The card is collapsed by default, with a "Needs cover" label if any spot needs it. It starts open if the current user is assigned to it, has claimed it, or dropped it.
  - Available Shifts keeps one card per spot.
- **Add form:**
  - One dropdown per person needed. Each lists only employees with that role, plus "Leave open".
  - `details.assignedTo` is an array, with `null` for each open spot.
  - From/To dates plus Mon–Sun checkboxes add the shift to several days. `addShift` is called once per date.
- **Warnings:** assigning someone who is unavailable (`employee.unavailableDates`, sample data for now, filled in by phase 4) or who already has an overlapping shift shows a warning, but the manager can still save.
- **Remove:**
  - The assigned employee is notified. That's a TODO until phase 6.
  - An Undo appears for 6 seconds, using the shift `removeShift` returns.
- **Staff panel (manager only):**
  - A list showing each employee's status (Invited or Active), with "Add employee" and Edit.
  - Add takes a name, email and roles. It creates `status: "invited"` and shows a placeholder invite link with Copy. Nothing is sent.
  - Edit changes roles.
  - Sample employees are `"active"`.
  - Invited employees can be assigned shifts, and show an "Invite pending" label.
- **The user's TODOs:**
  - `claimShift` role check (TODO 9)
  - `addShift` and `removeShift` hints updated (TODO 7, TODO 8)
  - `handleAddShiftSubmit`, `handleRemoveConfirm`, `handleAddEmployeeSubmit`, `handleEditEmployeeSubmit` and `handleUndoRemove` stay TODOs with hints
  - Claude writes everything else, with tests

## Rulings made while planning
- **People needed:** `details.peopleNeeded` is removed. The number box only sets how many dropdowns appear, clamped to whole numbers 1–20, and `addShift` makes one shift per `assignedTo` entry.
  - The user's in-progress `peopleNeeded` check in `addShift` becomes obsolete.
  - It also has a bug: `num` is undefined, and the check is the wrong way round. This goes in the summary as a review note; Claude doesn't change the user's code lines.
- **Edit uses the same shape:** `assignedTo: [name | null]` with exactly one entry, and `editShift` reads `[0]`.
- **Role error message:** `"{name} doesn't work {role}"`, since multi-role makes "works X, not Y" awkward.
- **`claimShift(shift, employeeName, employees)`** gets a third argument. The user's phase 1 console lines in `tests/shifts.test.js` gain that argument, so they keep working once TODO 9 is written. TODO 9's hint also tells the user to pass `employees` in `handleClaimClick`.
- **Claim button:** the UI hides it from employees without the role, so the screen matches the rule.
- **Edit employee changes roles only.** Name and email are read-only, because shifts refer to employees by name.
- **"Viewing as"** lists only Active employees plus Manager. Invited people have no account yet.
- **Notification timing:** the placeholder removal notification fires when the Undo window closes without Undo, so an undone removal never notifies anyone. If a second removal happens while the toast is still showing, the first one is finalized at once.
- **Invite link:** a clearly fake placeholder: `{page URL}#invite={token}`, labelled "Placeholder: not sent and doesn't work yet". The token comes from `crypto.randomUUID()`, falling back to a random string if that isn't available.

## Global Constraints
- Plain HTML, CSS and JS, beginner-readable, with comments explaining new ideas.
- No hardcoded role names. Roles come from `roles` in `js/sample-data.js`.
- Manager-only UI only when `currentUser === "Manager"`. Employees never see drop reasons.
- No browser pop-ups in new features. Errors show inside panels, and warnings never block saving.
- Bottom sheet on iPhone, centered on laptop, tap targets at least 44px, inputs at least 16px.
- Anything a person typed (names, emails, reasons) goes in with `textContent`. That includes names and roles in the grouped cards, chips, the Staff list and toasts.
- Nothing is sent: invite emails and notifications are TODO comments only.
- Never commit the user's uncommitted work. When `js/shifts.js` has the user's edits, commit only Claude's hunks by writing the staged version from `HEAD` plus Claude's change. This is the same technique as last round.

## Review Focus
1. **An open grouped card stays open after any action** (Drop, Edit, Undo) re-renders the page. `openGroupKeys` remembers it. Task 5 checks this in the browser.
2. **The same person picked in two dropdowns** gives "Amy is picked twice" inside the form, and nothing is added. Task 2 tests this.
3. **Bad date ranges** give an error in the form and add nothing: To before From, or no picked weekday in the range. A range over 92 days is also refused. Task 4 tests this through `datesInRange`.
4. **Two removals inside the Undo window:**
   - the first is finalized, and its notify placeholder runs exactly once
   - Undo then restores the second shift
   - restoring an id that already exists throws "That shift is already back"
   Task 6 tests this and checks it in the browser.
5. **Removing a role from an employee who still has shifts in it** shows "Amy still has 3 kitchen shifts" in Edit employee, and saving is still allowed. Task 3 tests this through `shiftsOutsideRoles`.

---

### Task 1: docs/SPEC.md and plan documents
**Files:** `docs/SPEC.md`, `docs/superpowers/plans/` (copy the new plan in; add a superseded note to the old one).
- [ ] **People:** replace "exactly one role" with "one or more roles (`roles` array), picked by the manager from a multi-select when adding or editing an employee".
- [ ] **New section, "Staff and invites":**
  - Today: the Staff panel, the Invited/Active status, the placeholder link and Copy, the "Invite pending" label, and that invited employees can be assigned shifts.
  - Phase 5: the manager sends the invite link by email. The employee opens it, creates an account and signs in, and the account is linked to the employee record, so the manager controls their roles and shifts. Links expire and work only once.
  - Mark which parts are TODO.
- [ ] **Shift rules:**
  - Claim requires the matching role.
  - Add: one dropdown per person; several days via From/To and weekdays; one shift per person in the data.
  - Grouped display.
  - Warnings for unavailable or overlapping assignments, which never block saving.
  - Remove notifies the assigned employee once the Undo window passes, and Undo lasts 6 seconds.
- [ ] **Screens:**
  - the grouped card wording
  - Settings: "staff" now points to the Staff panel
  - Availability: `unavailableDates`, with sample data until phase 4
- [ ] **Build order:** phase 5 adds "invite emails and account linking".
- [ ] Commit `Spec: multi-role staff, invites, grouped shifts, undo`.

### Task 2: Multi-role data and rules, claim TODO, updated add/remove TODOs
**Files:** `js/sample-data.js`, `js/shifts.js`, `tests/shifts.test.js`, `js/app.js` (role filters only).
**Interfaces:**
- **Produces employee shape:** `{ name, email, roles: string[], status: "active"|"invited", inviteToken: string|null, unavailableDates: string[] }`.
- **Produces `checkShiftDetails(details, employees, roles)`**, where `details` is `{ date, start, end, role, assignedTo: (string|null)[] }`. New messages:
  - "Add at least one person" (empty array)
  - "{name} doesn't work {role}"
  - "{name} is picked twice"
  - "Pick a date", "Pick a start and end time", "End time must be after start time" and "Pick a role" are unchanged.
- **Produces `editShift(shift, details, employees, roles)`**, which requires `assignedTo.length === 1` and throws "Edit changes one person at a time" otherwise.
- **The user's TODO stubs:**
  - `addShift(shiftList, details, employees, roles)` → array of new shifts, one per `assignedTo` entry
  - `removeShift(shiftList, shiftId)` → removed shift
  - `claimShift(shift, employeeName, employees)`
- [ ] **Sample data:**
  - roles arrays: Ben `["kitchen","cashier"]`, everyone else keeps their one role, Manager `[]`
  - emails `name@example.com`, `status: "active"`, `inviteToken: null`
  - `unavailableDates`: Dev `["2026-12-24"]`, Carla `["2026-12-31"]`, Amy `["2027-01-06"]`
  - update the comments
- [ ] **Tests first.** Update `makeTestData` (Ben with both roles) and `detailsFrom` (array `assignedTo`). Add:
  - `checkShiftDetails accepts a multi-role employee for either role`
  - `checkShiftDetails rejects a person picked twice`
  - `checkShiftDetails rejects an empty person list`
  - the existing role test now expects `/Amy doesn't work cashier/`
  - `editShift rejects more than one person`
  - `claimShift refuses an employee without the shift's role`: Amy claiming a cashier shift, `/Amy doesn't work cashier/`
  - `claimShift lets a multi-role employee claim`: Ben, cashier
- [ ] **Rewrite the addShift tests for the array shape:**
  - `["Amy"]` → 1 scheduled shift
  - `["Ben", null, null]` → statuses `["scheduled","open","open"]`
  - `[null, null]` → open
  - the ids test
  - `[]` → `/Add at least one person/`
  - end before start
  - The two old `peopleNeeded` tests are replaced by the empty-list one.
- [ ] **Run.** The new `checkShiftDetails`/`editShift` tests and the "refuses" claim test fail. The "lets" test passes already (it's a guard for when TODO 9 is written; note that in the ledger). The user's tests fail with "isn't written yet".
- [ ] **Implement** `checkShiftDetails` and `editShift` (in `editShift`, the claimer check uses `roles.includes`). Update the TODO 7 and TODO 8 hint comments and add TODO 9 in `claimShift`, keeping the user's code lines as they are. Update the phase 1 console lines to pass `employees`.
- [ ] **`js/app.js`:**
  - `fillEmployeeOptions` filters with `e.roles.includes(role)`
  - Claim is shown only if the current user has the role
  - Edit sends `assignedTo: [value || null]`
- [ ] **Run.** Claude's tests pass, the user's fail as expected, and the browser still works (edit Dec 22). Commit only Claude's hunks: `Multi-role employees; role checks; updated add/remove TODOs`.

### Task 3: `js/staff.js` rules and the Staff panel
**Files:** new `js/staff.js` and `tests/staff.test.js`; `index.html` (script tag before `js/app.js`, Staff dialog); `js/app.js`; `css/styles.css`.
**Interfaces (js/staff.js, exported for Node):**
- `addEmployee(employeeList, details, allRoles)`, where `details` is `{ name, email, roles, inviteToken }`.
  - It returns the new employee, with `status: "invited"` and `unavailableDates: []`.
  - Messages: "Enter a name", "Enter an email address", "Enter a valid email address" (one `@` and a `.` after it), "Pick at least one role", "Pick roles from the list", "That name is already used", "That email is already used". Names and emails are compared trimmed and case-insensitive.
- `setEmployeeRoles(employee, newRoles, allRoles)`: "Pick at least one role", "Pick roles from the list".
- `shiftsOutsideRoles(employeeName, newRoles, shiftList)` returns the shifts assigned to the person whose role isn't in `newRoles`.
- In `js/app.js`:
  - `openStaffPanel()`, `showStaffList()`, `showAddEmployeeForm()`, `showEditEmployeeForm(name)`, `readEmployeeForm()`
  - `showStaffError(message)`, `showInviteLink(employee)`, `makeInviteToken()`
  - state `employeeBeingEdited`
- The user's TODOs in `js/app.js`: `handleAddEmployeeSubmit()` and `handleEditEmployeeSubmit()`. Hints:
  - `addEmployee(employees, readEmployeeForm(), roles)`, then `showInviteLink(newEmployee)`, then `render()`
  - `setEmployeeRoles(...)`, then `showStaffList()`, then `render()`
  - errors go to `showStaffError`
- [ ] **Tests first**, one per message above, plus:
  - `addEmployee creates an invited employee with the token`
  - `setEmployeeRoles replaces the roles`
  - `shiftsOutsideRoles finds kitchen shifts when kitchen is removed`
- [ ] Run (red), implement, run (green).
- [ ] **UI:**
  - A "Staff" button next to "+ Add shift" (manager only).
  - The Staff dialog has three views in one `.sheet`:
    - **List:** name, roles, and an Invited/Active tag, with Edit and "Add employee".
    - **Form:** name, email and a role checkbox group from `roles`. In edit mode, name and email are shown read-only, and a live warning comes from `shiftsOutsideRoles`.
    - **Invite link:** a read-only input, a Copy button (`navigator.clipboard`, falling back to select-and-copy, with "Copied" or "Select and copy the link" feedback in the panel) and a note.
  - Comments mark `// TODO (phase 5): email the invite link`, expiring one-time links, and account linking.
  - "Viewing as" lists only Active employees.
  - Placeholder handler bodies show "…isn't written yet" in the panel.
- [ ] **Check in the browser:** list statuses; Add shows the placeholder error; Edit Amy's roles shows the warning when kitchen is unticked; Amy sees no Staff button; phone and laptop.
- [ ] Commit `Staff panel and employee rules`.

### Task 4: Add form with dropdowns per person, several days, and warnings
**Files:** `js/shifts.js` (Claude's section), `tests/shifts.test.js`, `index.html`, `js/app.js`, `css/styles.css`.
**Interfaces:**
- `datesInRange(fromText, toText, weekdays)` → array of `"YYYY-MM-DD"`.
  - `weekdays` holds numbers 0–6, as from `getDay`. An empty `toText` means only `fromText`, with weekdays ignored.
  - Messages: "Pick a start date", "End date must be on or after start date", "Pick a range of 92 days or less", "None of the picked weekdays fall in that range".
  - Dates are parsed with `new Date(y, m - 1, d)`.
- `shiftWarnings(details, shiftList, employees, ignoreShiftId)` → string[], for one date.
  - `"{name} is unavailable on {date}"`
  - `"{name} already works {start}–{end} on {date}"`, where overlap means `start < otherEnd && otherStart < end`, for shifts where `assignedTo === name`, excluding `ignoreShiftId`.
- In `js/app.js`:
  - `readShiftForm()` → `{ date, start, end, role, assignedTo: [] }` for the first date
  - `readShiftDates()` → `datesInRange(...)` in add mode, or `[the shift's date]` in edit mode
  - `renderPersonDropdowns(count, role, keepNames)` and `updateShiftWarnings()`
- The user's TODO `handleAddShiftSubmit` hint becomes:
  ```
  try { const dates = readShiftDates(); const base = readShiftForm();
    for each date: checkShiftDetails({ ...base, date }, employees, roles)   // check them all first
    for each date: addShift(shifts, { ...base, date }, employees, roles)
    closeShiftForm(); render(); }
  catch (error) { showShiftFormError(error.message); }
  ```
- [ ] **Tests first:**
  - `datesInRange` cases: one day; Mon–Fri over 2 weeks → 10 dates; To before From; no matching weekday; 93 days
  - `shiftWarnings` cases: unavailable; overlap; no overlap when touching (10:30–15:30 vs 15:30–18:00); ignores the shift being edited; null spots give no warning
  - Red, implement, green.
- [ ] **Form:**
  - The "People needed" box drives N dropdowns ("Leave open" plus employees with the role, invited ones labelled "(invite pending)"). Changing the role refills them all, keeping names that still match.
  - In add mode only: "From" (the old date field), "To (optional)" and Mon–Sun checkboxes, defaulting to the From date's weekday.
  - Edit mode shows one date and one dropdown.
  - A live `.form-warning` box (amber, `role="status"`) lists `shiftWarnings` for every date. Saving is never blocked.
- [ ] **Check in the browser:**
  - 3 dropdowns, kitchen only
  - picking Amy twice gives an in-form error (once the user's handler exists; until then, the stub message)
  - Dev on Dec 24 warns
  - Mon–Fri Dec 21–Jan 1 lists 10 dates in the warning or preview
  - Edit warns for overlaps and still saves
- [ ] Commit `Add form: a dropdown per person, several days, warnings`.

### Task 5: Grouped cards and the "Invite pending" label
**Files:** `js/shifts.js` (Claude's section), `tests/shifts.test.js`, `js/app.js`, `css/styles.css`.
**Interfaces:**
- `groupShifts(list)` → `[{ key, shifts }]` in time order, where `key` is `date|start|end|role`.
- `filledCount(group)` → the number with `assignedTo !== null`.
- In `js/app.js`: `shiftGroupCard(group)` and the state `openGroupKeys` (a Set).
- [ ] **Tests first:**
  - groups same date, time and role, and keeps different roles apart
  - order is by date, then start
  - `filledCount` counts offered as filled and open as not
- [ ] **UI:**
  - List and Week views use `groupShifts`. Groups of 1 render as today's card. Groups of 2 or more render as `<details class="shift-group">`:
    - `<summary>`: role, time, "· X of N filled", and a "Needs cover" badge if any spot needs it
    - inside: each spot's normal card, so its buttons work
    - opening or closing it updates `openGroupKeys`
    - it starts open as described in Decisions
  - Month chips are grouped: "10:30 AM Kitchen 2/3".
  - Every card for an assignee with `status === "invited"` shows an "Invite pending" tag, built with textContent.
- [ ] **Check in the browser:**
  - add a 3-person kitchen shift through `addShift` from the console (or sample data if the user's `addShift` isn't written yet) and confirm the grouped summary
  - an open group stays open after Drop or Edit and `render()`
  - phone and laptop
- [ ] Commit `Grouped shift cards and invite-pending label`.

### Task 6: Undo after Remove, and the notification TODO
**Files:** `js/shifts.js` (Claude's section), `tests/shifts.test.js`, `index.html`, `js/app.js`, `css/styles.css`.
**Interfaces:**
- `restoreShift(shiftList, shift)` pushes the shift back, and throws "That shift is already back" if its id is already in the list.
- In `js/app.js`:
  - `showUndoToast(removedShift)`: a toast for 6 s with "Removed {role} {day} {time}" and an Undo button. Showing a new toast finalizes the old one first.
  - `hideUndoToast()`
  - `finalizeRemoval(shift)` calls `notifyShiftRemoved(shift)` once
  - `notifyShiftRemoved(shift)`: `// TODO (phase 6): tell shift.assignedTo their shift was removed`. It does nothing yet, and nothing at all if nobody was assigned.
- The user's TODOs:
  - **`handleRemoveConfirm` hint:** `const removed = removeShift(shifts, shiftIdBeingRemoved); closeRemovePanel(); render(); showUndoToast(removed);`
  - **New `handleUndoRemove(shift)`, wired to Undo:** `try { restoreShift(shifts, shift); hideUndoToast(); render(); } catch (error) { …show in toast… }`
- [ ] **Tests first:** `restoreShift puts it back`; `restoreShift refuses a duplicate id`. Red, implement, green.
- [ ] **UI:**
  - Toast `role="status"`, fixed above the bottom tabs on phone (`bottom: calc(72px + env(safe-area-inset-bottom))`), bottom-centered on laptop, with a 44px Undo button.
  - A timer (`setTimeout`, with an explanatory comment) runs `finalizeRemoval`. Undo cancels it with `clearTimeout`.
- [ ] **Check in the browser** with a temporary console stand-in for the user's handlers:
  - the toast appears and disappears after 6 s
  - Undo restores the shift and doesn't notify
  - two quick removals: the first finalizes once, and the second can still be undone
- [ ] Commit `Undo after remove; notification placeholder`.

## Execution
Native (superpowers:executing-plans), as last round:
- the ledger in `.superpowers/sdd/`
- TDD for every Claude rule
- a fresh reviewer at the end, with fixes made in one pass

The user's TODO tests are expected to stay red until they write them, so those tasks are recorded by hand, as before.

## Final verification
- `node tests/shifts.test.js; node tests/staff.test.js`: all of Claude's tests pass. Only the user's TODO tests fail (`addShift`, `removeShift`, and the `claimShift` role check).
- A full click-through as Manager, Amy and Ben (multi-role: he can be picked for cashier and kitchen, and sees Claim on both) at phone and laptop sizes, with no console errors.
- Summary for the user: the updated TODO list, and a review note on their in-progress `addShift` line (`num` undefined; `peopleNeeded` is gone, so the line can go).
