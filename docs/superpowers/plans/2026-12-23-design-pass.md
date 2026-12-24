# Design Pass, Round 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every existing screen match `docs/DESIGN.md` and `docs/design/` on phone and laptop, and add opening hours for the day bar.

**Architecture:** New rules are pure functions in `js/hours.js` and `js/schedule.js`, tested in Node. The page keeps its pattern: a click changes state, then `render()` redraws. The two employee pages that change most move to a new `js/my-pages.js`, so `js/app.js` doesn't grow. `css/styles.css` is rebuilt on tokens, one screen at a time.

**Tech Stack:** Plain HTML, CSS and JavaScript; Inter from Google Fonts; Node for tests; no dependencies in the repo.

**Spec:** `docs/superpowers/specs/2026-12-23-design-pass-design.md`, `docs/DESIGN.md`, `docs/SPEC.md`

## Global Constraints

- **Claude does not write `dayBarSegments` or `rankForShift`.** They stay TODOs with hints and `YOUR TURN` tests. Claude writes everything else, including click handlers.
- Existing functions in `js/shifts.js` don't change. Existing click handlers keep their logic; new controls get new handlers.
- Skipped this round: time off, combined request card, request filters, Mark as seen, the redesigned Review & publish dialog, Add to calendar, notification bell, Remind, CI, special dates.
- Colors, radii and font sizes come only from CSS variables in `:root`, with DESIGN.md's exact values. No other hex colors in the stylesheet.
- Phone layout under 768px with bottom tabs (at most 4); top nav at 768px and wider.
- Touch targets at least 44px, body text at least 13px (tab labels 11px), contrast at least 4.5:1, never color alone.
- Wide tables scroll inside their own box, never the page.
- Text typed by people goes in with `textContent`, never `innerHTML`. Role names are read from `roles`, never typed in page code.
- Rules take `todayText` as an argument and never read the clock. No new `alert()`.
- Beginner-readable code with short comments explaining new ideas.
- Commit titles: `Area: what changed`, imperative, under 72 characters, no AI attribution. Never stage Victoria's own `CLAUDE.md` edit.
- Test command: `for t in shifts staff labels schedule hours; do node tests/$t.test.js; done`. Only `YOUR TURN (dayBarSegments)` and `YOUR TURN (rankForShift)` may fail.

## Review Focus

1. Pressing Escape twice on the first-run hours panel: Chrome lets the second one close a dialog. The panel must come back until hours are saved (Task 5).
2. A coworker viewing a sick call, including one with a claim waiting: nothing on screen or in an `aria-label` says who dropped it or why (Tasks 3 and 6).
3. A draft shift starting before opening: it must not widen an employee's day bar, or they learn about an unpublished shift (Tasks 2 and 8).
4. Raising People needed to 3, picking 3 people, then lowering it to 1: no extra person is saved (Task 10).
5. Rotating or resizing across 768px: the layout switches without a reload and keeps the current page (Task 4).

## Files

| File | Responsibility |
| --- | --- |
| `js/hours.js` (new) | Opening hours rules, `dayBarSpan`, **`dayBarSegments` TODO** |
| `js/schedule.js` | `nextShiftFor`, `openShiftsFor`, `droppedByFor`, `hoursOnDate`, **`rankForShift` TODO** |
| `js/my-pages.js` (new) | Draws My schedule and Open shifts |
| `js/app.js` | Navigation, Everyone view, Availability, Add/Edit panel, Staff, Requests |
| `js/builder.js` | Manager's Schedule toolbar, grid, legend, Settings including opening hours |
| `js/sample-data.js` | `cafeSettings` |
| `css/styles.css` | Tokens, components, then one section per screen |
| `index.html` | Page structure, fonts, icons as inline SVG |
| `tests/hours.test.js` (new), `tests/schedule.test.js` | Tests for the new rules |

---

### Task 1: Before screenshots

**Files:** none in the repo. The capture script and images live in the session scratchpad.

**Interfaces:**
- Produces: `capture.js <folder of the site> <output folder>`, reused in Task 13.

- [ ] **Step 1:** Export `main` to a scratchpad folder with `git archive main`.
- [ ] **Step 2:** Write `capture.js`: headless Chrome through `puppeteer-core`, installed in the scratchpad only. It visits every page for Amy and for the manager, plus the Drop, Add, Edit, spot, staff and publish panels, at 375x812 and 1280x800. For each it saves a PNG and records console errors, whether `document.documentElement.scrollWidth` exceeds the window, and visible controls under 44px tall.
- [ ] **Step 3:** Run it on `main`. Expected: a PNG for every screen at both sizes.

### Task 2: Opening hours and day bar rules

**Files:**
- Create: `js/hours.js`, `tests/hours.test.js`
- Modify: `js/sample-data.js`, `README.md` (add the new test command)

**Interfaces:**
- Consumes: `dateFromText` (`js/shifts.js`), `hoursFromTime` (`js/schedule.js`, add it to the exports).
- Produces:
  - `cafeSettings = { openingHours }`, where `openingHours` is `null` or an object keyed 0 to 6 (Sunday 0) of `{ open, close }` or `null` for Closed
  - `setOpeningHours(settings, hours)`: checks, then saves a copy
  - `dayBarSpan(openingHours, dateText, dayShifts)`: `{ start, end }`, or `null` for no bar
  - `dayBarSegments(entries, span)`: `[{ kind, left, width }]`, with `kind` `"off"` or `"preferred"` and percents from 0 to 100. The TODO returns `[]`.

- [ ] **Step 1: Write the failing tests**

```js
// setOpeningHours
assert.throws(() => setOpeningHours({}, week({ 1: { open: "10:30", close: "" } })), /Enter opening and closing times for Monday, or mark it closed/);
assert.throws(() => setOpeningHours({}, week({ 1: { open: "20:30", close: "10:30" } })), /Monday must close after it opens/);
assert.throws(() => setOpeningHours({}, allClosed()), /Open at least one day/);
// A bad day changes nothing: settings.openingHours is still the old value afterwards.

// dayBarSpan. Monday is 10:30 to 20:30; Sunday is closed in this data.
assert.deepStrictEqual(dayBarSpan(hours, "2027-01-11", []), { start: "10:30", end: "20:30" });
assert.deepStrictEqual(dayBarSpan(hours, "2027-01-11", [at("09:00", "14:00"), at("16:00", "22:00")]), { start: "09:00", end: "22:00" });
assert.deepStrictEqual(dayBarSpan(hours, "2027-01-11", [at("12:00", "15:00")]), { start: "10:30", end: "20:30" });
assert.strictEqual(dayBarSpan(hours, "2027-01-17", [at("09:00", "14:00")]), null); // closed, even with a shift
assert.strictEqual(dayBarSpan(null, "2027-01-11", []), null);                      // not set yet

// YOUR TURN (dayBarSegments), span 10:00 to 20:00, compared to within 0.001:
// off 12:00-15:00       -> [{ kind: "off", left: 20, width: 30 }]
// off 09:00-12:00       -> [{ kind: "off", left: 0, width: 20 }]       (cut at the start)
// preferred 17:00-23:59 -> [{ kind: "preferred", left: 70, width: 30 }] (cut at the end)
// off, null times       -> [{ kind: "off", left: 0, width: 100 }]
// off 06:00-10:00       -> []                                          (only touches)
// off 10:00-12:00 and preferred 17:00-20:00 -> off first, then preferred
```

- [ ] **Step 2:** Run `node tests/hours.test.js`. Expected: fails, because `js/hours.js` doesn't exist.
- [ ] **Step 3:** Write `setOpeningHours` and `dayBarSpan`. "HH:MM" text compares correctly with `<`, as elsewhere in the app.
- [ ] **Step 4:** Leave `dayBarSegments` as a TODO returning `[]`, with these hints: treat null times as the whole span; clip with the later start and the earlier end; skip it if nothing is left; use `hoursFromTime` to get numbers; `left` is hours after the span's start divided by the span's length, times 100.
- [ ] **Step 5:** Add the sample hours: Monday to Saturday `10:30`–`20:30`, Sunday `11:30`–`20:30`, with a comment on setting `openingHours` to `null` to see the first-run panel.
- [ ] **Step 6:** Run the test command. Expected: only `YOUR TURN (dayBarSegments)` fails.
- [ ] **Step 7:** Commit: `Availability: add opening hours and day bar rules`

### Task 3: Rules for the new layouts

**Files:**
- Modify: `js/schedule.js`, `tests/schedule.test.js`

**Interfaces:**
- Produces:
  - `nextShiftFor(name, shiftList, todayText, nowTime)`: the person's earliest shift that hasn't ended, or `null`
  - `openShiftsFor(person, shiftList, todayText)`: `[{ shift, reason }]` in date order, with `reason` `null`, `"unavailable"` or `"busy"`
  - `droppedByFor(shift, viewer)`: the name this viewer may see, or `null`
  - `hoursOnDate(shiftList, dateText)`: hours of assigned shifts that day
  - `rankForShift(people, shift, shiftList, period)`: `[{ person, group, hours }]`, best first, with `group` `"current"`, `"preferred"`, `"available"`, `"busy"` or `"off"`. The TODO returns `null`.

- [ ] **Step 1: Write the failing tests**
  - `nextShiftFor`: a shift today 10:30–15:30 is returned at `"12:00"` and skipped at `"15:30"`; an `offered` shift still counts; `null` when there are none.
  - `openShiftsFor`: includes `offered` and `open` shifts with a matching role from today on. Leaves out other roles, past dates, `pending`, shifts you're assigned to and shifts you dropped. `reason` is `"unavailable"` before `"busy"`.
  - `droppedByFor`:

```js
const sick = { status: "open", assignedTo: null, droppedBy: "Carla", dropWasEmergency: true, claimedBy: null };
assert.strictEqual(droppedByFor(sick, "Amy"), null);
assert.strictEqual(droppedByFor({ ...sick, status: "pending", claimedBy: "Eli" }, "Amy"), null);
assert.strictEqual(droppedByFor(sick, "Manager"), "Carla");
assert.strictEqual(droppedByFor(sick, "Carla"), "Carla");
assert.strictEqual(droppedByFor({ ...sick, status: "offered", assignedTo: "Ben", droppedBy: "Ben", dropWasEmergency: false }, "Amy"), "Ben");
```

  - `hoursOnDate`: two assigned 5-hour shifts and one open one give `10`.
  - `YOUR TURN (rankForShift)`: one person per group comes back in the order current, preferred, available, busy, off; someone both busy and off is `"off"`; within a group, fewest hours first, then by name; the list passed in isn't reordered.
- [ ] **Step 2:** Run `node tests/schedule.test.js`. Expected: the new tests fail.
- [ ] **Step 3:** Write the four Claude rules.
- [ ] **Step 4:** Leave `rankForShift` as a TODO returning `null`, with these hints: `.map()` each person to a row; test current, then `preferenceFor` being off, then `hasOverlap`, then preferred; get hours from `hoursInPeriod`; put the group names in a list and sort by `indexOf`, then hours, then `localeCompare`, as `pickForSpot` does.
- [ ] **Step 5:** Run the test command. Expected: only the two `YOUR TURN` groups fail.
- [ ] **Step 6:** Commit: `Shifts: add rules for next shift, open shifts and best matches`

### Task 4: Tokens, components and navigation

**Files:**
- Modify: `css/styles.css`, `index.html`, `js/app.js` (`render`, `setUp`, `isLaptop`, `renderManage`), `js/builder.js` (`openDuePeriod`)

**Interfaces:**
- Produces:
  - Tabs: `"schedule"`, `"open-shifts"`, `"my-availability"`, `"staff"`, `"requests"`, `"settings"`, `"more"`
  - `let isLaptop`, kept up to date by the media query's `change` event, which also calls `render()`
  - `let managerView = "week"` (`"week"`, `"month"` or `"availability"`)
  - `roleChip(role)`, `initialsBadge(name)`, `openMenu(items)`
  - `roleClass(role)`: `role-kitchen`, `role-cashier`, or `role-other-1` to `role-other-3` in list order
  - CSS: `.card`, `.segmented`, `.role-chip`, `.pill`, `.section-label`, `.sheet`, `.side-panel`, `.note`

- [ ] **Step 1:** Put every DESIGN.md token and meaning color in `:root`: `--accent`, `--page`, `--card`, `--border`, `--border-strong`, `--tint`, `--text`, `--text-muted`, `--today-bg`, `--today-ring`, then bg/text/border sets for kitchen, cashier, need, off, prefer, timeoff, note and three other-role colors, plus radii and font sizes. Replace the old variables everywhere.
- [ ] **Step 2:** Load Inter 400, 500, 600 and 700 with `font-display: swap`, falling back to `system-ui`.
- [ ] **Step 3:** Build the components listed above. Panels are bottom sheets with 22px top corners and a grab handle on phone, and dialogs up to 600px wide on laptop. `.side-panel` is 380px from the right.
- [ ] **Step 4:** Rebuild the navigation to match the design's table. Phone tabs have a 24px icon, an 11px label and a red count. Laptop shows ORIENTAL CAFE, links with a tint pill on the active one, and Viewing as on the right. On phone, Viewing as moves into More.
- [ ] **Step 5:** Split Manage into Staff, Requests and Settings pages. Team Availability moves inside Schedule as the third `managerView`. If the viewer or screen size changes and a tab no longer exists for them, go to `"schedule"`; `"more"` on laptop also goes there.
- [ ] **Step 6:** Counts: `openShiftsFor` rows with no `reason` for employees, and `pending` shifts for the manager.
- [ ] **Step 7:** In the browser at 375px and 1280px, every tab opens in both roles. Resize from 1280 to 375 and back while on Staff: the nav switches with no reload, and Staff stays open.
- [ ] **Step 8:** Run the test command, then commit: `Design: add color tokens, shared components and new navigation`

### Task 5: Opening hours in Settings and on first run

**Files:**
- Modify: `index.html`, `js/builder.js`, `js/app.js`, `css/styles.css`

**Interfaces:**
- Consumes: `cafeSettings`, `setOpeningHours` (Task 2).
- Produces: `fillHoursRows(box, hours)`, `readHoursRows(box)`, `handleOpeningHoursSubmit(event)`, `askForOpeningHours()` (called from `render()`).

- [ ] **Step 1:** Add an Opening hours card, first in Settings: Monday to Sunday, each with open and close times and a Closed checkbox that hides that day's times. Save shows errors inside the card and "Saved" when it works.
- [ ] **Step 2:** Add `#hours-dialog` with the same rows. It opens when `isManager()` and `openingHours` is `null`. Prevent the `cancel` event, don't add `closeOnBackdropClick`, and reopen it on `close` if hours are still `null`.
- [ ] **Step 3:** Check with `openingHours` set to `null`: switching to Manager opens the panel; Escape twice leaves it open; a tap outside does nothing; saving valid hours closes it and Settings shows the same times. As an employee, no panel opens and nothing errors.
- [ ] **Step 4:** Commit: `Availability: ask the manager for opening hours`

### Task 6: My schedule and Everyone

**Files:**
- Create: `js/my-pages.js`
- Modify: `index.html`, `js/app.js` (`whoText`, `shiftCard`, `shiftGroupCard`, `render`), `css/styles.css`

**Interfaces:**
- Consumes: `nextShiftFor`, `openShiftsFor`, `droppedByFor`, `roleChip`.
- Produces: `renderMySchedule()`, `let scheduleScope = "mine"` (`"mine"` or `"everyone"`), `let selectedDay`.

- [ ] **Step 1:** Phone, matching `employee-my-schedule-phone.png`: week strip with arrows (selected day in accent, gold dot under days you work), Next shift card with Drop shift, This week list, and the open shifts card. No bell and no Add to calendar. Tapping a day in the strip selects it and scrolls to that day's shift, if there is one.
- [ ] **Step 2:** Laptop, matching `employee-my-schedule-laptop.png`: seven day columns with today ringed, "15 hours this week · 3 shifts" under them, and a sidebar with next shift, up to 3 open shifts with Claim, and availability status.
- [ ] **Step 3:** If you have no upcoming shift, the card says "No upcoming shifts". A dropped shift keeps its place, with a "Needs cover" tag and Cancel drop.
- [ ] **Step 4:** Add the **My shifts / Everyone** control. Everyone holds the current List, Week and Month in the new style.
- [ ] **Step 5:** Make `whoText` use `droppedByFor(shift, currentUser)`, so coworkers see just "Nobody assigned" for a sick call. `dropDetails` stays manager-only.
- [ ] **Step 6:** As Amy, search the whole page's HTML, `aria-label`s included, in all three Everyone views. Expected: no "Sick or emergency", no "Reason:", and no "dropped by Carla", "dropped by Eli" or "dropped by Dev".
- [ ] **Step 7:** Drop and cancel a shift from both sizes. Commit: `Shifts: add My schedule and an Everyone view`

### Task 7: Open shifts and the Drop form

**Files:**
- Modify: `js/my-pages.js`, `js/app.js` (`fillShiftPreview`, `updateDropNextStep`), `index.html`, `css/styles.css`

**Interfaces:**
- Consumes: `openShiftsFor`, `droppedByFor`, `handleClaimClick`, `handleCancelDropClick`.
- Produces: `renderOpenShifts()`, replacing `renderAvailable()`.

- [ ] **Step 1:** One card per row of `openShiftsFor`: date, time, role chip, "Needs cover" (filled red) or "Open spot" (red outline), then "Dropped by Ben" when `droppedByFor` allows it, or "1 of 2 filled". Then Claim shift, or a gray "✕ You marked this time unavailable" or "You already work at that time".
- [ ] **Step 2:** Below: **Waiting for approval** (your claims) and **Your drops** (with Cancel drop, and "Waiting for cover · still your shift" or, after a sick call, "Waiting for cover"). Empty sections are hidden.
- [ ] **Step 3:** Restyle the Drop panel to match `employee-drop-shift-phone.png`, with its labels: "Why are you dropping it?", "I'm sick or it's an emergency", "No medical details needed." and "What happens next". The two next-step messages keep their meaning.
- [ ] **Step 4:** Claim a shift, cancel a drop, and submit an empty reason (the error shows inside the form). Commit: `Shifts: restyle Open shifts and the Drop form`

### Task 8: Availability with day bars

**Files:**
- Modify: `js/app.js` (My Availability section), `index.html`, `css/styles.css`

**Interfaces:**
- Consumes: `dayBarSpan`, `dayBarSegments`, `entriesOn`, `shiftsForViewer`.
- Produces: `dayBar(dateText, entries, isLarge)` returning an element or `null`; `let availDay = null`; `let isAvailFormOpen = false`. `selectedDays` and `clearDaySelection` are removed.

- [ ] **Step 1:** Write `dayBar`. Shifts for the span come from `shiftsOn(dateText)`, which already leaves drafts out for employees.
- [ ] **Step 2:** Month, matching `employee-availability-phone.png`: day bars, all-day cells shaded with their ✕ or ✓, past days faded, today ringed, days you work marked with a small dot that's explained in the legend. Legend text: "The bar is that day's opening hours, or longer if someone works earlier or later. A shaded day means all day."
- [ ] **Step 3:** Tapping a day sets `availDay` and opens List. The day card has the large bar with its start and end times, or "Closed" and no bar; its entries; and **+ Add time**. "All my times" is listed below.
- [ ] **Step 4:** Each entry has a ⋯ menu with Edit and Remove calling the existing handlers, or a Closed label.
- [ ] **Step 5:** The form opens from + Add time or Edit, with From filled in from `availDay`. It has ✕ Can't work / ✓ Prefer, times, All day, To date, "Every [weekday]" with Until, a note, and Save. It closes after the preview is confirmed.
- [ ] **Step 6:** Status pill: "✓ Jan 11–24 confirmed" or "Due Jan 4". The Confirm button shows until confirmed.
- [ ] **Step 7:** Check: mark, edit and remove a time, once with a weekly repeat; a Sunday bar starts at 11:30 AM; with a draft shift added at 7:00 AM on Jan 12, Amy's bar for that day still starts at 10:30 AM.
- [ ] **Step 8:** Commit: `Availability: add day bars and open one day at a time`

### Task 9: Manager's Schedule

**Files:**
- Modify: `js/builder.js`, `js/app.js` (`renderMonth` takes the element to draw into), `index.html`, `css/styles.css`

**Interfaces:**
- Consumes: `hoursOnDate`, `roleClass`, `initialsBadge`, `managerView`.
- Produces: `stepBuilderWeek(step)`; `openSpotsOn(date)` now also returns `offered` shifts.

- [ ] **Step 1:** Toolbar: ‹ ›, date range, Draft or Published pill, **Week / Month / Availability**, + Add shift, Auto-fill open spots, Publish, Start next period, Undo auto-fill and Start over, each hidden by the same rules as today. In Availability, only the toggle and Team Availability's own controls show.
- [ ] **Step 2:** `stepBuilderWeek` moves a week and crosses into the next or previous period. Arrows are disabled at the first and last week. The period menu is removed.
- [ ] **Step 3:** Laptop grid, matching `manager-schedule-builder-laptop.png`: Open shifts row, then initials, name, hours and roles per person, role-colored blocks (dashed in a draft), blue "✓ Prefers", striped "✕ Off", faint "Available", today's column tinted, "+ Add" when hovering or focusing an empty cell, and a footer with hours and open spots per day.
- [ ] **Step 4:** Clicking an empty cell opens Add with that date and that person already picked. A cell with one shift opens Edit. A cell with several opens the day list, as now.
- [ ] **Step 5:** Phone grid, matching `manager-schedule-phone.png`: codes, ✕, ✓, "1!", first column fixed, legend below. Tapping an open spot opens the person sheet.
- [ ] **Step 6:** Warnings (⚠) and auto-fill marks (*) stay visible in the new blocks. The grid scrolls inside its own box, and the header rows stay in view.
- [ ] **Step 7:** Run auto-fill, undo it, assign someone to an offered shift, publish, and start the next period. Commit: `Builder: match the new schedule layout and merge the two tabs`

### Task 10: Add/Edit panel and the person list

**Files:**
- Modify: `js/app.js` (Add / Edit section), `js/builder.js` (`openPersonList`), `index.html`, `css/styles.css`

**Interfaces:**
- Consumes: `rankForShift`, `sortedPeople`, `personLabel`.
- Produces: `rankedPeople(people, details, dates)`, which uses `rankForShift` for one date and falls back to `sortedPeople` for several dates, missing times, or while the TODO returns `null`. `renderPersonList(count, role, keepNames)` replaces `renderPersonDropdowns`. `openAddShiftForm(dateText, name = null)`.

- [ ] **Step 1:** Side panel on laptop, bottom sheet on phone, with a ✕ button and labels from the screenshot. Edit has Remove, which opens the existing confirmation, and shows `dropDetails` at the top.
- [ ] **Step 2:** "Who's working · best matches first": rows with initials, name, a reason line and hours. One person needed: radio buttons plus Leave open. Several: checkboxes and "Pick up to 3. The rest stay open.", with the unpicked rows disabled once full.
- [ ] **Step 3:** `readPersonPicks()` still returns one entry per person needed, with `null` for open spots, so the save handlers don't change. When People needed drops, keep only the first picks that fit.
- [ ] **Step 4:** Conflicts show the warning and "Save anyway". No warning mentions opening hours.
- [ ] **Step 5:** The spot sheet uses the same rows. One tap still assigns.
- [ ] **Step 6:** Check: add a shift for 3 people with one spot open, and three shifts are saved, one of them open. Pick 3, lower to 1, save, and exactly one shift is added. Edit a person, remove a shift and undo it. Add a 7:00 AM shift: no opening hours warning.
- [ ] **Step 7:** Commit: `Builder: list the best matches in the Add and Edit panel`

### Task 11: Staff, Requests, Settings, Team Availability and remaining panels

**Files:**
- Modify: `js/app.js`, `js/builder.js`, `index.html`, `css/styles.css`

- [ ] **Step 1:** Staff page: a card per person with initials, role chips, Active or Invited, and Edit, plus + Add employee. The add, edit and invite views stay in the panel, without its list view.
- [ ] **Step 2:** Requests: a card per claim with date, time, role chip, who claimed it, the drop details, then Decline and Approve [name].
- [ ] **Step 3:** Settings cards, templates, roles, Team Availability, day list, preview, start, start over, remove and publish panels use the shared components. Their contents and actions stay the same.
- [ ] **Step 4:** Remove styles and HTML nothing uses any more. Search `css/styles.css` for hex colors: they appear only in `:root`.
- [ ] **Step 5:** Add an employee, rename a role, edit a template, approve and decline a claim. Commit: `Design: restyle Staff, Requests, Settings and the panels`

### Task 12: SPEC.md, CLAUDE.md and README

**Files:**
- Modify: `docs/SPEC.md`, `CLAUDE.md`, `README.md`

- [ ] **Step 1:** SPEC.md: opening hours, first run and day bar; tabs (at most 4); gray and blue availability; the changed screens; what employees can't see about drops; no warning outside opening hours; and the new split in "How we work together".
- [ ] **Step 2:** SPEC.md, for later: special dates in Settings (closed or different hours for a single date), with a warning when adding a shift on a closed day; and time-off reasons are hidden from coworkers once time off exists.
- [ ] **Step 3:** CLAUDE.md: replace the "write about half the code" instructions with the new arrangement. Stage only that paragraph, so Victoria's Commits section stays uncommitted.
- [ ] **Step 4:** Commit twice: `Spec: add opening hours, new tabs and design updates` and `Docs: update who writes which code`

### Task 13: Final check and screenshots

- [ ] **Step 1:** Run the test command. Expected: only the two `YOUR TURN` groups fail.
- [ ] **Step 2:** Copy the branch to the scratchpad and add working versions of the two TODO rules there only. Run the tests against the copy. Expected: everything passes, which shows the `YOUR TURN` tests can be passed.
- [ ] **Step 3:** Run `capture.js` on that copy, and on the real branch for Availability and the Add panel, to show how they look before the TODOs are written. Also capture the first-run panel.
- [ ] **Step 4:** Compare each screen with its screenshot in `docs/design/`, and fix differences that aren't in the design doc. Expected from the script: no console errors, no sideways page scroll, no control under 44px. Check contrast for every text and background token pair: at least 4.5:1.
- [ ] **Step 5:** Confirm `git diff main -- js/shifts.js` is empty and the two TODO rules are still TODOs.
- [ ] **Step 6:** Show before-and-after pairs, labeled as using the temporary rules, with the skipped list and a short explanation of the main new code.
