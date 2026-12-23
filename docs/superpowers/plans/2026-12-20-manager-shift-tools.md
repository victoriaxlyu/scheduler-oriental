# Manager Shift Tools Implementation Plan

> **Superseded in part (2026-12-20)** by `2026-12-20-roles-staff-groups.md`: employees now have several roles (`roles` array), `details.assignedTo` is an array (no `peopleNeeded`), Add can cover several days, multi-person shifts show as grouped cards, and Remove offers Undo. This plan is kept as the record of what was built first.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> When execution starts, copy this file to `docs/superpowers/plans/2026-12-20-manager-shift-tools.md` (plan mode allowed only this path).

## Context
The manager can't yet see why shifts were dropped, and can't add, edit or remove shifts. This plan adds two manager-only features to the existing plain HTML, CSS and JS page, using the same patterns as the drop panel:
1. **Drop details:** who dropped a shift, why, and whether it was an emergency.
2. **Add, Edit and Remove shifts.**

`CLAUDE.md` applies, even when using Superpowers: the user writes shift rules and button handlers, which stay as TODOs with hints. The user has said they will write `addShift`, `removeShift` and their handlers. Claude builds the forms, the remove confirmation panel, the edit feature (`editShift` and its submit), and the tests.

**Goal:** The manager can see drop details, and can add, edit and remove shifts from on-page panels.
**Architecture:**
- Rules go in `js/shifts.js`. They are pure functions that take the data as arguments so Node can test them.
- The UI goes in `js/app.js`, `index.html` and `css/styles.css`, and reuses the `.sheet` dialog pattern from the drop panel.
- Every state change ends with `render()`.

**Tech Stack:** plain HTML, CSS and JS; Node's built-in `node:assert` for tests; no dependencies.
**Spec:** `docs/SPEC.md`. Task 1 updates it.

## Decisions (from the user)
- **Emergency flag:** a new field, `dropWasEmergency` (true/false).
  - The user adds `shift.dropWasEmergency = isEmergency;` to `dropShift`.
  - The user clears it in `cancelDrop`.
  - Claude leaves TODO 6 in `js/shifts.js` for both.
- **People needed = N separate shifts.** The chosen employee goes on the first shift, and the rest are `open`. The Edit form leaves out "people needed".
- **Tests:** Claude writes failing tests for `addShift` and `removeShift`, and the user makes them pass.
- **Commits:** Claude commits after each task. The user commits their own TODO work.

## Global Constraints
- Use plain HTML, CSS and JS, and keep it beginner-readable. Explain new ideas in comments.
- Role names are not hardcoded. Read them from `roles` in `js/sample-data.js`.
- Each employee has exactly one role. An assigned employee must match the shift's role.
- Manager-only UI shows only when `currentUser === "Manager"`. Employees never see a drop reason.
- No browser pop-ups in the new features. Errors show inside the panel.
- Bottom sheet on iPhone, centered dialog on laptop, and tap targets at least 44px. Reuse the `.sheet` styles.
- User-typed text (drop reasons) goes in with `textContent`, never `innerHTML`.

## Review Focus
1. A drop reason containing `<`, `&` or quotes shows exactly as typed on the manager's card. Task 1 checks this in the browser with a reason of `<b>Car</b> & "flat"`.
2. Changing the role in the shift form while an employee of the old role is picked resets the employee to "Nobody yet", so a mismatched pair can't be submitted. Task 4 checks this in the browser.
3. An end time at or before the start time gives an in-form error and saves nothing. Task 2 tests this, and so does an `addShift` test.
4. Changing a pending shift's role to one the claimer doesn't have clears the claim, and the status goes back to `offered` or `open`. Task 2 tests this.
5. New ids come from the highest id + 1, never from `length + 1`, so removing and then adding never makes a duplicate. Task 3 tests this.

---

### Task 1: SPEC, emergency field data, and drop details for the manager

**Files:** Modify `docs/SPEC.md`, `js/sample-data.js`, `js/shifts.js` (TODO comments only), `js/app.js` (`shiftCard`), `css/styles.css`.

**Interfaces:**
- Produces: shift field `dropWasEmergency: boolean`.
- Produces: `dropDetails(shift) -> HTMLElement | null` in `js/app.js`.

- [ ] **Step 1: Copy this plan** to `docs/superpowers/plans/2026-12-20-manager-shift-tools.md`.
- [ ] **Step 2: Update docs/SPEC.md.**
  - Shift rules: "Each drop also records whether it was an emergency (`dropWasEmergency`)."
  - Screens, Schedule section, a manager-only bullet: "On `offered`, `open` and `pending` shifts the manager sees who dropped it, the reason, and Emergency or Regular drop. Other employees never see the reason."
  - A manager-only bullet: "**Add, Edit, Remove shifts**: an Add shift button, and Edit and Remove on every shift. The form has date, start, end, role, number of people needed (Add only; N people makes N separate shifts, the chosen employee on the first) and an optional employee with the matching role. Clicking a day in the calendar opens Add with that date filled in. Remove asks for confirmation on the page and names the assigned person, if there is one. A shift with nobody assigned is `open`."
  - Shift rules: "**Edit**: changing the assigned employee clears any drop or claim; the shift becomes `scheduled`, or `open` if nobody. If a role change means a pending claimer no longer matches, the claim is cleared."
- [ ] **Step 3: Update `js/sample-data.js`.** Add `dropWasEmergency: false` to every shift, and set it to `true` on ids 17, 29 and 32. Update the shape comment.
- [ ] **Step 4: Add TODO 6 comments to `js/shifts.js`.** Don't write the code:
  - In `dropShift`: `// TODO 6: remember the checkbox: shift.dropWasEmergency = isEmergency;`
  - In `cancelDrop`: `// TODO 6: also reset shift.dropWasEmergency = false;`
- [ ] **Step 5: Add `dropDetails(shift)` to `js/app.js`.**
  - It returns `null` unless `currentUser === "Manager"`, `shift.droppedBy` is set, and the status is `offered`, `open` or `pending`.
  - Otherwise it returns `<div class="drop-info">`, built with `createElement` and `textContent`, containing:
    - "Dropped by {droppedBy}"
    - a tag: "Emergency" (`.tag-emergency`, red) or "Regular drop" (`.tag-regular`)
    - "Reason: {dropReason}"
  - `shiftCard` appends it before `.card-actions`.
- [ ] **Step 6: Check in the browser.**
  - As Manager, the Dec 22 shift shows "Dropped by Amy · Regular drop · Reason: Family event", and the Dec 23 shift shows Emergency.
  - As Amy, no reasons appear.
  - Drop a shift with the reason `<b>Car</b> & "flat"`, then view as Manager: the text shows exactly as typed. This needs the user's TODO 6, which only affects the tag.
  - `node tests/shifts.test.js` still passes.
- [ ] **Step 7: Commit** with the message `Show drop details to the manager; spec for manager shift tools`.

### Task 2: `checkShiftDetails` and `editShift` (Claude's rules, test-first)

**Files:** Modify `js/shifts.js`, `tests/shifts.test.js`.

**Interfaces:**
- Produces: `checkShiftDetails(details, employees, roles)`. It returns nothing and throws an `Error` when something is wrong. `details` is `{ date, start, end, role, assignedTo }` with `assignedTo` a name or `null`.
- Produces: `editShift(shift, details, employees, roles)`. It changes the shift and throws on invalid details. Both are exported through `module.exports`.
- Error messages, copied exactly:
  - "Pick a date"
  - "Pick a start and end time"
  - "End time must be after start time"
  - "Pick a role"
  - "{name} works {theirRole}, not {role}"

- [ ] **Step 1: Restructure the tests.** Add a small runner at the top of `tests/shifts.test.js` and keep the user's three console lines as they are.
  ```js
  const assert = require("node:assert");
  let failures = 0;
  function test(name, fn) {
    try { fn(); console.log("PASS", name); }
    catch (error) { failures++; console.log("FAIL", name, "-", error.message); }
  }
  // ... tests ...
  process.exitCode = failures > 0 ? 1 : 0;
  ```
  - Add `makeTestData()`. It returns fresh `{ roles, employees, shiftList }` with roles kitchen and cashier, and employees Amy (kitchen), Ben (kitchen) and Carla (cashier). It has 3 kitchen shifts:
    - id 1: scheduled, Amy
    - id 2: offered, Amy, dropped by Amy
    - id 3: pending, `assignedTo: null`, claimed by Ben, emergency drop by Amy
  - Destructure all the exported functions in the `require` line.
- [ ] **Step 2: Write the failing tests.**
  - `editShift changes date, times and role`: assert the new values.
  - `editShift rejects end before start`: `assert.throws(fn, /End time must be after start time/)`, and the shift is unchanged.
  - `editShift rejects an employee with the wrong role`: matches `/Amy works kitchen, not cashier/`.
  - `checkShiftDetails rejects an unknown role`: matches `/Pick a role/`.
  - `editShift assigning someone to an open shift makes it scheduled and clears the drop`: status `"scheduled"`; `droppedBy`, `dropReason` and `claimedBy` are `null`; `dropWasEmergency` is `false`.
  - `editShift removing the employee makes it open with no drop record`: status `"open"`, `droppedBy` is `null`.
  - `editShift keeps an offered shift offered when only the time changes`.
  - `editShift clears a pending claim when the claimer no longer matches the role`: on shift 3, change the role to cashier with `assignedTo: null`. The status goes back to `"open"`, `claimedBy` is `null`, and `droppedBy` stays "Amy".
- [ ] **Step 3: Run the tests.** `node tests/shifts.test.js` should show FAIL "editShift is not a function" and the original three lines unchanged.
- [ ] **Step 4: Implement both functions in `js/shifts.js`.**
  - Times compare as `"HH:MM"` text.
  - An assignment change means `details.assignedTo !== shift.assignedTo`. When it happens, reset the drop and claim fields and set the status from `assignedTo`.
  - If there's a claimer whose role differs from the new role, clear `claimedBy` and set the status to `offered` if someone is assigned, otherwise `open`.
- [ ] **Step 5: Run the tests.** Everything should PASS and the exit code should be 0.
- [ ] **Step 6: Commit** with the message `Add editShift and checkShiftDetails with tests`.

### Task 3: Failing tests and TODO stubs for the user's `addShift` and `removeShift`

**Files:** Modify `tests/shifts.test.js`, and `js/shifts.js` (stubs and hints only).

**Interfaces:**
- Produces `addShift(shiftList, details, employees, roles)`, which returns an array of the new shifts. `details` adds `peopleNeeded` (a number).
- Produces `removeShift(shiftList, shiftId)`, which returns the removed shift.
- Both are exported. Messages: "People needed must be at least 1" and "Shift not found".

- [ ] **Step 1: Add stubs to `js/shifts.js`.** Each stub body is `throw new Error("addShift isn't written yet");` (or `removeShift`). Each gets a TODO with hints:
  - call `checkShiftDetails` first
  - the next id is `Math.max(...shiftList.map(s => s.id)) + 1`
  - make `peopleNeeded` shifts, with the employee on the first one only
  - `status` is `"scheduled"` if someone is assigned, otherwise `"open"`; drop and claim fields are `null`, and `dropWasEmergency` is `false`
  - `push` each new shift and return them
  - for remove: `findIndex`, then `splice(index, 1)`, and explain that `splice` changes the array in place
- [ ] **Step 2: Write the tests, which fail on the stubs.**
  - `addShift with 1 person and an employee adds one scheduled shift`: the result has length 1, the list grows by 1, `assignedTo` is "Amy", and `dropWasEmergency` is `false`.
  - `addShift with 3 people makes 3 shifts, only the first assigned`: statuses are `["scheduled","open","open"]`.
  - `addShift with nobody makes open shifts`.
  - `addShift gives new ids above the highest id, even after a removal`: remove the highest id, add one, and assert every id is unique.
  - `addShift rejects 0 people`: matches `/People needed must be at least 1/`.
  - `addShift uses the same checks as edit`: matches `/End time must be after start time/`.
  - `removeShift takes the shift out and returns it`.
  - `removeShift throws for an unknown id`: matches `/Shift not found/`.
- [ ] **Step 3: Run the tests.** The Task 2 tests should PASS, these 8 should FAIL with "isn't written yet", and the exit code should be 1. That's expected until the user writes the functions.
- [ ] **Step 4: Commit** with the message `Tests and TODO stubs for addShift and removeShift`.

### Task 4: Shift form (Add and Edit), manager buttons, and day click

**Files:** Modify `index.html`, `css/styles.css`, `js/app.js`.

**Interfaces:**
- Consumes `editShift` and `checkShiftDetails` from Task 2, and `addShift` from Task 3.
- Produces these functions in `js/app.js`:
  - `openAddShiftForm(dateText)`
  - `openEditShiftForm(shiftId)`
  - `closeShiftForm()`
  - `readShiftForm() -> { date, start, end, role, peopleNeeded, assignedTo }`, where `assignedTo` is `null` when the choice is "Nobody yet" and `peopleNeeded` is a `Number`
  - `showShiftFormError(message)`
  - `fillEmployeeOptions(role, selectedName)`
- Produces state: `shiftFormMode` (`"add"` or `"edit"`) and `shiftIdBeingEdited`.
- Produces the user's TODO `handleAddShiftSubmit()`. Claude's `handleShiftFormSubmit(event)` calls it in add mode.

- [ ] **Step 1: Add `<dialog id="shift-dialog" class="sheet">` to `index.html`.**
  - Title: "Add shift" or "Edit shift".
  - `<input type="date">`, two `<input type="time">`, and a role `<select>` filled from `roles`.
  - "People needed" as `<input type="number" min="1" value="1">` in a wrapper that's hidden in edit mode.
  - An employee `<select>` whose first option is "Nobody yet".
  - An error box (`role="alert"`, hidden).
  - Buttons "Cancel" and a submit button, "Add shift" or "Save changes".
  - The form uses `novalidate`.
- [ ] **Step 2: Add the styles.** Reuse `.sheet`, `.field-label`, `.form-error` and `.sheet-actions`. Lay out the date and time fields in a 2-column grid on laptop and stacked on phone. All inputs are 16px or more, at least 44px tall, and full width.
- [ ] **Step 3: Write the panel logic in `js/app.js`.**
  - `fillEmployeeOptions` lists only `employees` whose role is the chosen one. If the selected person no longer matches, it resets to "Nobody yet".
  - The role `change` event calls it.
  - Closing follows the drop panel: Cancel, the backdrop and Esc.
  - `handleShiftFormSubmit`: `preventDefault()`. In edit mode it runs `try { editShift(findShift(shiftIdBeingEdited), readShiftForm(), employees, roles); closeShiftForm(); render(); } catch (e) { showShiftFormError(e.message); }`. In add mode it calls `handleAddShiftSubmit()`.
- [ ] **Step 4: Add the manager entry points**, visible only when `currentUser === "Manager"`:
  - an "Add shift" button in `.controls` that opens `openAddShiftForm(toDateText(focusDate))`
  - "Edit" and "Remove" buttons on every card (Remove is wired in Task 5)
  - a "+ Add" button under each week-view day heading
  - month-day clicks open `openAddShiftForm(dateText)` instead of jumping to List view
- [ ] **Step 5: Add the user's TODO** `handleAddShiftSubmit()` in the "YOUR TURN" section. Hints: `const details = readShiftForm();`, then `try { addShift(shifts, details, employees, roles); closeShiftForm(); render(); } catch (error) { showShiftFormError(error.message); }`.
- [ ] **Step 6: Check in the browser** at iPhone and laptop sizes.
  - Edit Dec 22 to 11:00–16:00 and the card updates.
  - An end time before the start time gives an in-form error.
  - Switching the role from kitchen to cashier with Amy picked resets the employee to "Nobody yet".
  - Clicking a month day opens Add with that date filled in. Pressing Add shows "addShift isn't written yet" inside the form until the user writes it.
  - As Amy, there are no Add, Edit or Remove buttons.
- [ ] **Step 7: Commit** with the message `Add and edit shift form for the manager`.

### Task 5: Remove confirmation panel

**Files:** Modify `index.html`, `js/app.js` (and `css/styles.css` only if needed).

**Interfaces:**
- Consumes `removeShift` from Task 3.
- Produces these functions in `js/app.js`:
  - `openRemovePanel(shiftId)`
  - `closeRemovePanel()`
  - `showRemoveError(message)`
- Produces state: `shiftIdBeingRemoved`.
- Produces the user's TODO `handleRemoveConfirm()`.

- [ ] **Step 1: Add `<dialog id="remove-dialog" class="sheet">`.**
  - Title: "Remove this shift?"
  - A preview of the date, time and role, like the drop panel.
  - A message `<p>`, an error box, and the buttons "Keep shift" and "Remove shift" (`.btn-danger`, `type="button"`).
- [ ] **Step 2: Write `openRemovePanel`.** It fills the preview and sets the message with `textContent`:
  - if someone is assigned: "{name} is assigned to this shift and will no longer have it."
  - if nobody is assigned: "Nobody is assigned to this shift."
  - add " {claimedBy}'s claim will be cancelled too." when there's a claim
  - It closes the same way as the drop panel. The card's Remove button calls it.
- [ ] **Step 3: Add the user's TODO** `handleRemoveConfirm()`, wired to "Remove shift". Hints: `try { removeShift(shifts, shiftIdBeingRemoved); closeRemovePanel(); render(); } catch (error) { showRemoveError(error.message); }`.
- [ ] **Step 4: Check in the browser.**
  - Remove on Dec 22 names Amy.
  - Remove on the Dec 23 open shift says "Nobody is assigned".
  - The pending Dec 24 shift mentions Carla's claim.
  - "Remove shift" shows "removeShift isn't written yet" inside the panel.
  - Laptop and phone layouts match the drop panel.
- [ ] **Step 5: Commit** with the message `Remove shift confirmation panel`.

## Execution
Recommended: **Native** (superpowers:executing-plans). There are 5 small tasks in one session that share state names closely, and each task has its own test and browser check. After that, one reviewer checks the whole change. Say if you'd rather use subagent-driven.

## Final verification
- `node tests/shifts.test.js`: the Task 2 tests pass, and only the 8 `addShift`/`removeShift` tests fail, until the user writes them.
- After the user's TODOs, everything should pass.
- A full click-through as Manager, Amy and Ben at phone and laptop sizes, with no console errors.
