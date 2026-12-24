# Schedule Builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the manager go from an empty period to a filled, checked and published schedule, on iPhone and laptop.

**Architecture:** Drafts stay in the one `shifts` list; `periods` says which dates are published, and every employee view goes through `visibleShifts`. New rules are pure functions in `js/schedule.js`, tested in Node. The Builder page is a new `js/builder.js`, so the 2,800-line `js/app.js` only gains small changes and the click handlers.

**Tech Stack:** Plain HTML, CSS and JavaScript; Node for tests; no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-schedule-builder-design.md` and `docs/SPEC.md`

## Global Constraints

- **Claude does not write `canWork`.** It stays a TODO with hints and tests. Claude writes everything else, including click handlers (the user's request for this feature, overriding CLAUDE.md).
- Beginner-readable code with short comments explaining new ideas, matching the existing files.
- Text typed by people (names, roles, notes) goes in with `textContent`, never `innerHTML`.
- Role names are never written into page code; read them from `roles`.
- Rules take `todayText` as an argument and never read the clock.
- Check everything first, then change data, so an error changes nothing.
- No `alert()` or browser pop-ups in new code: errors show in the panel or the page.
- Works at 375px and 1200px wide. Never color alone. At most 5 tabs.
- All existing tests keep passing. Only tests labeled `YOUR TURN (canWork)` may fail.
- Test command: `for t in shifts staff labels schedule; do node tests/$t.test.js; done`

## Review Focus

1. Undo toast showing when a period is started or cleared: the removed shift's id must not be reused, and Undo must not bring a shift back into a cleared draft (Task 4).
2. Two overlapping open spots in one Auto-fill run: the same person must not get both (Task 6).
3. A period crossing the clock change (Mar 14, 2027) or a year end: no day skipped or doubled (Task 2).
4. One role name being the start of another ("cook", "cook lead"): codes stay different (Task 5).
5. Copying a past period that uses a role since removed: those shifts are left out and the manager is told (Task 2).

## Files

| File | Responsibility |
| --- | --- |
| `js/shifts.js` | `visibleShifts`, `hasOverlap`, `declineClaim`, overlap check in `claimShift`, **`canWork` TODO** |
| `js/schedule.js` (new) | Periods, templates, copying, hours, auto-fill, checklist, publishing, reminder |
| `js/staff.js` | Add, rename and remove roles |
| `js/labels.js` | `roleCodes`, `weekdaysText` |
| `js/builder.js` (new) | Builder page: state, grid, person list, start options, checklist |
| `js/app.js` | Filtered views, tab, reminder banner, Settings page code, click handlers |
| `js/sample-data.js` | `periods`, `templates`, `scheduleSettings`; `upcomingPeriod` goes |
| `tests/schedule.test.js` (new) | Tests for `js/schedule.js` |

Script order: `shifts, staff, labels, schedule, sample-data, builder, app`. `builder.js` loads before `app.js` because `app.js` draws the page as it loads; `builder.js` must not call `app.js` functions while loading. In Node, `schedule.js` starts with `if (typeof module !== "undefined") Object.assign(globalThis, require("./shifts.js"));`, so it can use those functions as it does in the browser.

---

## Stage 1: Periods, templates and visibility

### Task 1: Rules in shifts.js, and the canWork TODO

**Files:** Modify `js/shifts.js`, `tests/shifts.test.js`, `docs/SPEC.md`

**Produces:**
- `visibleShifts(shiftList, periods) -> shift[]`: shifts dated in a period with status `"published"`.
- `hasOverlap(name, shift, shiftList) -> boolean`: is `name` assigned to another shift (different `id`) on that date with overlapping times? Touching times don't overlap.
- `declineClaim(shift)`
- `canWork(person, shift, shiftList) -> boolean`: placeholder.
- `claimShift(shift, employee, employees, shiftList = [])`: the new last argument is optional, so existing calls still work. Refuses overlaps with "You already work at that time".

- [ ] **Step 1:** Update `docs/SPEC.md` to match the design: periods, templates, the three ways to start, Auto-fill, Builder, publish checklist, Decline, Settings. Remove "still to write" from the `subtractTime`/`mergeTimes` line. List `canWork` as the user's.
- [ ] **Step 2:** Write failing tests:
  - `visibleShifts`: keeps a published date, including the period's first and last day; hides a draft date and a date in no period; `[]` for no periods.
  - `hasOverlap`: true for 10:30–15:30 against 15:00–18:00; false for 15:30–18:00, another date, another person, and the shift itself.
  - `claimShift`: throws `/already work/` on an overlap and leaves `status` and `claimedBy` unchanged.
  - `declineClaim`: pending with `assignedTo: "Eli"` becomes `offered`; with `null` becomes `open`; `claimedBy` is `null`; `dropReason`, `droppedBy` and `dropWasEmergency` are kept; a scheduled shift throws "No claim to decline".
- [ ] **Step 3:** Run `node tests/shifts.test.js`. Expected: the new tests FAIL.
- [ ] **Step 4:** Implement them.
- [ ] **Step 5:** Add the placeholder under a `YOUR TURN` heading:

```js
// Could this person take this spot? Returns true or false. Auto-fill asks this for every person.
// canWork(ben, openSpot, shifts) → true
// Hints:
//   1. The role: person.roles is a list. Which list method tells you if it holds shift.role?
//   2. Availability: isUnavailableFor(person, shift) is yours already. You want the opposite.
//   3. Overlaps: hasOverlap(person.name, shift, shiftList) is true if they're already busy.
//   All three must be OK. You can return false early, or join them with &&.
function canWork(person, shift, shiftList) {
  throw new Error("Write canWork in js/shifts.js to use Auto-fill");
}
```

- [ ] **Step 6:** Add tests, each name starting `YOUR TURN (canWork):` — right role and free is true; wrong role false; off all day false; off for part of the shift false; off at another time that day true; overlapping shift false; a shift that only touches true; preferred makes no difference.
- [ ] **Step 7:** Run the tests. Expected: only the `YOUR TURN (canWork)` tests fail. Commit "Add shift visibility, overlap and decline rules, with canWork as a TODO".

### Task 2: Period and template rules

**Files:** Create `js/schedule.js`, `tests/schedule.test.js`. Modify `README.md` (test command).

**Produces:**
- `nextPeriod(periods, settings) -> period`: the draft that would come next, `{ start, days, status: "draft", publishedOn: null }`. Not added to the list.
- `findUpcomingPeriod(periods, settings, todayText) -> period`: the first draft with `start > todayText`, otherwise `nextPeriod`.
- `periodForDate(periods, dateText) -> period | null`
- `shiftsInPeriod(shiftList, period) -> shift[]`
- `checkTemplate(template, employees, roles)`, `addTemplate(templates, template, employees, roles) -> template` (gives it an id), `updateTemplate(templates, id, template, employees, roles)`, `removeTemplate(templates, id)`
- `shiftsFromTemplates(period, templates, employees) -> { details, lostRole }`
- `copyDetails(fromPeriod, toPeriod, shiftList, employees, roles) -> { details, lostRole, missingRoles }`
- `startPeriod(periods, shiftList, how, data) -> { period, lostRole, missingRoles }`: `how` is `"copy"`, `"templates"` or `"empty"`; `data` is `{ templates, employees, roles, settings }`.
- `startOver(periods, shiftList, period)`
- `setPeriodSettings(settings, { weeks, releaseDaysBefore })`

`details` items have the shape `addShift` takes. `lostRole` items are `{ name, role, date }`. `missingRoles` is a list of role names.

- [ ] **Step 1:** Write failing tests:
  - `nextPeriod`: after `{ start: "2026-12-28", days: 14 }` starts `2027-01-11`; uses `settings.periodDays`.
  - `findUpcomingPeriod`: on Dec 23 gives Jan 11 (Dec 28 is published); on Jan 11 with nothing later gives a projected Jan 25.
  - `shiftsFromTemplates`: Mon–Fri with `usualPeople: ["Amy", null]` over 14 days from Mon, Jan 11 gives 10 items, each `assignedTo: ["Amy", null]`, none at a weekend; weekend templates use their own times; a usual person who is off is kept; one without the role becomes `null` and is in `lostRole`.
  - `copyDetails`: Dec 28 (Mon) copies to Jan 11 (Mon); 14 → 28 days repeats the weeks; 14 → 7 keeps only the first; `offered` copies as assigned; `pending` copies the person assigned, not the claimer; an open spot stays open; someone off is kept; someone without the role becomes `null` and is in `lostRole`.
  - `copyDetails`: a shift whose role isn't in `roles` is left out and listed once in `missingRoles`.
  - Clock change and year end: a 14-day period from `2027-03-08` covers Mar 8–21 with every date once; `nextPeriod` after it starts `2027-03-22`; one from `2026-12-28` includes `2027-01-01` once.
  - `startPeriod`: adds a draft; new shifts have status `scheduled` or `open`, no drop or claim; shifts already on those dates are kept; `"empty"` adds none; `"templates"` with no templates throws "Add a template first" and changes nothing.
  - `startOver`: removes that period's shifts only; throws for a published period, and for one that isn't the last (it would leave a gap).
  - `checkTemplate`: errors for no weekday, end not after start, unknown role, no people, the same usual person twice, a usual person without the role.
  - `setPeriodSettings`: refuses 0, 9 and 1.5 weeks, and negative or fractional release days; 2 weeks stores 14.
- [ ] **Step 2:** Run `node tests/schedule.test.js`. Expected: FAIL.
- [ ] **Step 3:** Implement. Get dates with `dateFromText`/`textFromDate` and day arithmetic, never by adding milliseconds. Copy by day offset: `sourceOffset = offset % fromPeriod.days`; both lengths are whole weeks, so weekdays match. `startPeriod` runs `checkShiftDetails` on every item before the first `addShift`.
- [ ] **Step 4:** Run all tests. Commit "Add schedule period and template rules".

### Task 3: Sample data, and hiding drafts

**Files:** Modify `js/sample-data.js`, `js/app.js`, `index.html` (script tags)

**Consumes:** `visibleShifts`, `findUpcomingPeriod`, `periodForDate`
**Produces:** `shiftsForViewer() -> shift[]` in `app.js`: all shifts for the manager, `visibleShifts(shifts, periods)` for employees.

- [ ] **Step 1:** In sample data, replace `upcomingPeriod` with:
  - `periods`: Dec 14 and Dec 28 published, Jan 11 draft; 14 days each.
  - `templates`: kitchen Mon–Fri 10:30–15:30 `["Amy", null]`; cashier Mon–Fri 10:30–15:30 `["Carla"]`; kitchen Sat–Sun 09:00–14:00 `["Dev"]`; cashier Sat–Sun 09:00–14:00 `[null]`.
  - `scheduleSettings`: `{ periodDays: 14, releaseDaysBefore: 5, claimsNeedApproval: true }`.
- [ ] **Step 2:** In `app.js`, make `upcomingPeriod` a `let` set from `findUpcomingPeriod`, and set it again at the start of `render()`.
- [ ] **Step 3:** Use `shiftsForViewer()` in `shiftsOn`, `renderList`, `renderAvailable` and the Available Shifts count. Then run `grep -n "\bshifts\b" js/app.js` and check every other use is manager-only, or changes data by id.
- [ ] **Step 4:** For the manager, add a **Draft** tag to days in a draft period (list heading, week heading, month cell). In the Add/Edit panel show "Employees won't see this until the period is published" when the date isn't in a published period.
- [ ] **Step 5:** Pass `shifts` to `claimShift` in `handleClaimClick`. On Available Shifts, show "You already work at that time" instead of Claim when `hasOverlap` is true.
- [ ] **Step 6:** Check in Chrome: Amy sees nothing on Jan 12 in any Schedule view or on My Availability; the manager sees 3 spots marked Draft; Dec 21 week is unchanged; no console errors. Commit "Hide draft shifts from employees".

### Task 4: Builder tab, starting a period, template settings

**Files:** Create `js/builder.js`. Modify `index.html`, `js/app.js`, `css/styles.css`, `js/labels.js`, `tests/labels.test.js`

**Produces:**
- `weekdaysText(weekdays) -> string` in `labels.js`: `[1,2,3,4,5]` → "Mon–Fri", `[6,0]` → "Sat–Sun", `[1,3]` → "Mon, Wed".
- In `builder.js`: state `builderPeriodStart` (which period is showing) and `builderWeek` (0 for the first); `renderBuilder()`, `setUpBuilder()`, `showBuilderMessage(text)`, `showBuilderError(text)`.
- In `app.js`: `finishPendingRemoval()`, `handleStartPeriodClick()`, `handleStartOverConfirm()`, `handleTemplateSubmit()`, `handleRemoveTemplateClick(id)`, `handlePeriodSettingsChange()`.

- [ ] **Step 1:** Write failing `weekdaysText` tests with the values above, then implement it.
- [ ] **Step 2:** Add the Builder tab and section between Team Availability and Manage. Only the manager sees it. If "Viewing as" changes to an employee while it's open, go to Schedule. Shorten labels at 375px if five don't fit on one line each.
- [ ] **Step 3:** Build the period picker, status, release date and the start panel: three radio choices, **Copy the last period** ticked, then **Start period**. The panel shows when "Start next period" is pressed, or after Start over.
- [ ] **Step 4:** Move the "finalize a removal still waiting for Undo" lines from `openAddShiftForm` into `finishPendingRemoval()`, and call it there, in `handleStartPeriodClick` and in `handleStartOverConfirm`.
- [ ] **Step 5:** `handleStartPeriodClick` calls `startPeriod`, shows the new period, and reports `lostRole` and `missingRoles`, e.g. "Amy no longer works kitchen, so 3 spots are open."
- [ ] **Step 6:** **Start over** shows only on the last period, if it's a draft. Its panel says how many shifts will be removed; buttons "Keep draft" and "Clear draft".
- [ ] **Step 7:** In Manage → Settings add period length in weeks, release days, and templates (list with Edit and Remove; a panel with weekday checkboxes, times, role, people needed, one usual-person dropdown per person). Show a note if the release date is before availability is due.
- [ ] **Step 8:** Check in Chrome at both widths: start a period each of the three ways; Start over; add, edit and remove a template. Also: remove a shift, start a period while Undo shows, and confirm the toast is gone and all shift ids are unique. Commit "Add Builder tab, starting periods, and template settings".

---

## Stage 2: The Builder grid and Auto-fill

### Task 5: The grid

**Files:** Modify `js/labels.js`, `tests/labels.test.js`, `js/schedule.js`, `tests/schedule.test.js`, `js/builder.js`, `css/styles.css`, `index.html`

**Produces:**
- `roleCodes(roles) -> { [role]: code }` in `labels.js`
- `hoursInPeriod(name, shiftList, period) -> number` in `schedule.js`
- `shiftProblems(shift, shiftList, employees) -> string[]` in `schedule.js`: the texts from `shiftWarnings`, plus "Amy doesn't work kitchen". `[]` for an open spot.

- [ ] **Step 1:** Write failing tests:

```js
assert.deepStrictEqual(roleCodes(["kitchen", "cashier"]), { kitchen: "K", cashier: "C" });
assert.deepStrictEqual(roleCodes(["cashier", "cook"]), { cashier: "CA", cook: "CO" });
assert.deepStrictEqual(roleCodes(["cook", "cook lead"]), { cook: "COOK", "cook lead": "COOK L" });
```

  - `hoursInPeriod`: 10:30–15:30 twice is 10; 09:00–13:30 adds 4.5; shifts outside the period, open spots and other people don't count.
  - `shiftProblems`: off, overlapping and wrong role each give one text; a normal shift gives `[]`.
- [ ] **Step 2:** Run them (FAIL), implement, run again (PASS). A code is the shortest start of the name, ignoring capitals, that no other role starts with and that does not end in a space; if there is none, the whole name.
- [ ] **Step 3:** Build the grid as a `<table>` with real row and column headers. Columns: name, then 7 days. Rows: Open, then all staff. Each cell is a button with an `aria-label` in words, e.g. "Amy, Tue, Jan 12: kitchen 10:30 AM–3:30 PM, prefers all day".
- [ ] **Step 4:** Cell contents: one line per shift (code on phone, times and role on laptop) with `⚠` when `shiftProblems` finds something; then `✓`, `✕` or `◪`. Below each name, hours in the period; `?` after invited names.
- [ ] **Step 5:** Pin the day headers and Open row with `position: sticky`. No parent may have `overflow` set, or sticky stops working. Use `table-layout: fixed` so the week fits at 375px; rows at least 44px tall.
- [ ] **Step 6:** Add the legend under the grid: every role code from `roleCodes(roles)`, then every symbol in the design.
- [ ] **Step 7:** Taps: a cell with one shift opens Edit; any other person cell opens the existing day list. The day list and Edit panel must refresh the grid after saving.
- [ ] **Step 8:** Check in Chrome at both widths: Jan 12 matches the data (Amy K✓, Dev K, one open); no sideways scroll at 375px; headers and Open row stay visible when scrolled. Commit "Add the Builder grid".

### Task 6: Filling spots, by hand and with Auto-fill

**Files:** Modify `js/schedule.js`, `tests/schedule.test.js`, `js/builder.js`, `js/app.js`, `index.html`, `css/styles.css`

**Consumes:** `canWork`, `hasOverlap`, `preferenceFor`, `sortedPeople`, `hoursInPeriod`, `editShift`
**Produces:**
- `pickForSpot(shift, people, shiftList, period, isAble) -> name | null`
- `autoFill(shiftList, period, employees, todayText, isAble) -> { filled, openCount }`: `filled` items are copies `{ id, name, date, start, end, role }`; `openCount` is how many spots were open before.
- `isStillAutoFilled(shift, filledItem) -> boolean`: same person, date, times and role, and still `scheduled`.
- `undoAutoFill(shiftList, filled)`
- `handleAutoFillClick()`, `handleUndoAutoFillClick()`, `handlePickPersonClick(shiftId, name)` in `app.js`

`isAble` is the page's `canWork`. Passing it in lets these tests use a simple stand-in, so they pass before `canWork` is written.

- [ ] **Step 1:** Write failing tests with a stand-in `isAble`:
  - `pickForSpot`: prefers someone who marked the time preferred even with more hours; then fewest hours; then name; `null` when nobody is able.
  - `autoFill`: the spot with one possible person goes first, so Ben (the only cashier) isn't used up on kitchen; people already placed don't change; past dates are skipped; nobody able leaves the spot open; filled shifts are `scheduled`.
  - Two overlapping open spots and one person, with `isAble = (p, s, list) => !hasOverlap(p.name, s, list)`: exactly one is filled.
  - Four spots on four different days, same times, and two people with equal hours: two each.
  - `isAble` that throws: `autoFill` throws and no shift changes.
  - `undoAutoFill`: reopens unedited spots; leaves one whose person or time was changed since.
  - `YOUR TURN (canWork): Auto-fill with your rule` passes the real `canWork` and checks that nobody off, without the role or double-booked is used.
- [ ] **Step 2:** Run (FAIL), implement, run again. Count the possible people for each open spot, take the lowest (ties: date, start, id), fill it, then count again. Expected: only `YOUR TURN` tests fail.
- [ ] **Step 3:** Person list panel: open count → that day's open spots (skipped when there's only one) → people with the role from `sortedPeople`, each a button with availability, hours, and "already works 10:30 AM–3:30 PM" if so. On laptop each open spot is its own button. Picking calls `editShift`, then closes and redraws.
- [ ] **Step 4:** **Auto-fill open spots** shows on drafts only. Message: "Filled 9 of 11 open spots." with **Undo auto-fill**. Mark spots with `*` while `isStillAutoFilled`. Before `canWork` is written, the page shows its error text and nothing changes.
- [ ] **Step 5:** Check in Chrome at both widths: fill a spot by hand, including with someone who's off (gets `⚠`); Auto-fill shows the TODO message. To test the full flow, replace `canWork` from the browser console only; never put an answer in the project files. Commit "Fill open spots by hand and with Auto-fill".

---

## Stage 3: Publishing and Settings

### Task 7: Checklist, publishing and reminder

**Files:** Modify `js/schedule.js`, `tests/schedule.test.js`, `js/builder.js`, `js/app.js`, `index.html`, `css/styles.css`

**Produces:**
- `publishChecklist(period, shiftList, staff) -> { openSpots, problems, unconfirmed }`: shifts; `{ shift, text }` items; names.
- `publishPeriod(period, todayText)`
- `releaseDate(period, settings) -> "YYYY-MM-DD"`
- `publishReminder(periods, settings, todayText) -> null | { period, dueOn, daysLate, started }`: the earliest unpublished period, including one not started yet, once `todayText >= dueOn`.
- `handlePublishClick()`

- [ ] **Step 1:** Write failing tests:
  - `releaseDate` for Jan 11 and 5 days: `2027-01-06`.
  - `publishReminder`: `null` on Jan 5; `daysLate: 0` on Jan 6; `daysLate: 2` on Jan 8; `null` on Jan 8 if published; `started: false` when the due period isn't in the list.
  - `publishChecklist`: lists an open spot, someone off, someone double-booked, someone without the role and someone who hasn't confirmed; all three lists are empty for a clean period.
  - `publishPeriod`: sets `status` and `publishedOn`; a second call throws "This period is already published". `visibleShifts` includes its shifts afterwards.
- [ ] **Step 2:** Run (FAIL), implement, run again (PASS).
- [ ] **Step 3:** Checklist panel: grouped lists; tapping a spot opens the person list or Edit on top, and the checklist refreshes afterwards. The main button says **Publish**, or **Publish anyway** when anything is listed; **Go back** changes nothing.
- [ ] **Step 4:** `handlePublishClick` publishes, closes, clears the auto-fill marks and redraws. Beside it: `// TODO (phase 6): send each person ONE notification for the period, not one per shift.` In the Edit handler: `// TODO (phase 6): if the period is published, notify the affected people and label the shift "Changed".`
- [ ] **Step 5:** Reminder banner above every manager tab, with **Open Builder**: "is due out today" or "was due out 2 days ago".
- [ ] **Step 6:** Check in Chrome at both widths: publish with an open spot; Amy then sees Jan 12; the manager can still edit. Check the banner by changing `releaseDaysBefore` to 19 in Settings (due Dec 23). Commit "Publish periods with a checklist and reminder".

### Task 8: Role names, claim approval and Decline

**Files:** Modify `js/staff.js`, `tests/staff.test.js`, `js/app.js`, `index.html`, `css/styles.css`

**Consumes:** `declineClaim`, `scheduleSettings.claimsNeedApproval`
**Produces:**
- `addRole(roles, name)`, `renameRole(roles, oldName, newName, employees, shifts, templates)`, `removeRole(roles, name, employees, shifts, templates, todayText)`: all change the lists in place.
- `handleAddRoleClick()`, `handleRenameRoleClick(role)`, `handleRemoveRoleClick(role)`, `handleApprovalSettingChange()`, `handleDeclineClick(shiftId)`

- [ ] **Step 1:** Write failing tests:
  - `addRole`: trims; refuses "" and "Kitchen" when "kitchen" exists.
  - `renameRole`: updates `roles` (same position), employees, shifts and templates; refuses a name another role has; allows changing only capitals; an error changes nothing.
  - `removeRole`: refuses while an employee, a template, or a shift dated today or later uses it, and the message names which; allows it when only past shifts do; refuses the last role with "Keep at least one role".
- [ ] **Step 2:** Run (FAIL), implement, run again (PASS).
- [ ] **Step 3:** Settings → Roles: each role with Rename (edits in place, Save and Cancel) and Remove, plus an Add box. Errors show under the list.
- [ ] **Step 4:** Settings → a checkbox, **Claims need my approval**. When off, `handleClaimClick` calls `approveClaim(shift)` straight after `claimShift`. Claims already pending stay in Requests.
- [ ] **Step 5:** Add **Decline** next to Approve in `shiftCard`, manager only. It appears on Schedule, Available Shifts and Requests.
- [ ] **Step 6:** Check in Chrome at both widths: rename cashier, and confirm cards, dropdowns, grid codes, legend and templates all follow; decline shift 19 (returns to Needs cover, Eli still assigned) and shift 32 (returns to Open); turn approval off and claim as an employee (assigned at once). Commit "Add role settings, claim approval setting and Decline".

### Task 9: Final check

- [ ] **Step 1:** Run all four test files. Expected: only `YOUR TURN (canWork)` tests fail. List them by name.
- [ ] **Step 2:** In Chrome at 375px and 1200px, go through one full story: start a period by copying, fill a spot, publish, then view it as an employee. No console errors.
- [ ] **Step 3:** Compare the result with the design and `docs/SPEC.md`; fix differences. Add `js/builder.js` and `js/schedule.js` to the README if it names files. Commit "Finish the Schedule Builder".
