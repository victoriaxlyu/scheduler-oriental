# Availability: trim, merge and preview

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native, recommended) or superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

## Context
Today, marking a time that clashes with an entry of the other type is refused: "already marked preferred. Remove that first." The employee has to fix it by hand. After this change the newest entry wins. The app trims, splits or merges older entries, shows every change first, and saves only after the employee confirms.

**Goal:** Saving availability resolves clashes itself, after a preview the employee confirms.

**Architecture:** `planAvailability` works out the result on copies and returns it with a list of changes. The preview draws that list. Confirm calls `applyPlan`, which saves exactly what was previewed.

**Tech stack:** Plain HTML, CSS and JavaScript. Tests run with `node`. No dependencies.

**Spec:** `docs/SPEC.md` and the Design section below.

## Your three TODOs
Suggested order:
1. **`handleConfirmPreviewClick()`** in `js/app.js`: the Confirm button. **Until you write it, nothing on the form can be saved**, not even simple days. The preview opens, and Confirm says what's missing.
2. **`subtractTime(time, cut)`** in `js/shifts.js`: the trim and split rule.
3. **`mergeTimes(a, b)`** in `js/shifts.js`: the merge rule.

Claude writes everything else, including the four older TODOs. Tests that need 2 or 3 fail until you write them. That is expected, and they are labeled.

## Design

**Approach (the one sensible way):** plan on copies, preview, then save the plan. Working it out again on Confirm could save something the preview didn't show. Saving first and offering Undo breaks "nothing changes until they confirm".

**Rules**
- **Other type:** cut the new time out of older entries. Times that only touch aren't cut. A new whole day leaves nothing of the other type that day.
- **Same type:** join overlapping or touching times into one. This can chain: 1–3 and 5–7, plus 3–5, gives 1–7.
- **Cutting a whole day:** treat it as 00:00–23:59. All day minus 1–5 PM leaves 00:00–13:00 and 17:00–23:59, shown as "before 1:00 PM" and "after 5:00 PM". A result of 00:00–23:59 is stored as a whole day (`null`, `null`).
- **Repeats, some dates affected:** the repeat leaves those dates out, and what's left on each becomes a one-day entry. Use `partOfEntry`, never a direct push to `skipDates`: `entryDates` always includes the first date, so leaving out the first week must move `date` instead.
- **Repeats, every date affected:** the repeat itself gets the new time. "Every date" means every date that can still change. Past and closed dates stay behind as an entry with the old time.
- **A new repeat that merges:** it stays a repeat on the dates where its time is unchanged. If the joined time is the same on all its dates, it stays one repeat with that time. Other dates become one-day entries.
- **Notes:** a merge keeps both, as "Class; Dentist", with doubles dropped. Marking exactly the same time again replaces the note; no new note keeps the old one. Trimmed pieces keep their note.
- **Late:** trimmed pieces keep their old label. A merged entry is Late if the new part or any joined part is.
- **Past and closed dates** never change (`splitDates`). The preview lists closed dates as skipped, and the message after saving does too. If every date is closed, saving is refused as now.
- **Edit** removes the old entry from today on, then adds the new ones, in one plan. **Remove** works as it does now, without a preview.

**Preview**
```
Check your changes
  ✓ Preferred 11:00 AM–2:00 PM is added on Tue, Jan 12.
  ✕ Your Unavailable 1:00–5:00 PM on Tue, Jan 12 becomes 2:00–5:00 PM.
Skipped, because availability is closed: Mon, Jan 11.
Nothing is saved until you confirm.
              [ Go back ]  [ Confirm changes ]
```
- It opens on every add and edit. Go back keeps the form filled in.
- It compares each day before and after, then groups days with the same change. A range of days that edits one repeat several times still shows only the final result.
- If nothing would change: "These times are already marked, so nothing would change.", with no Confirm button.

## Global constraints
- `subtractTime`, `mergeTimes` and `handleConfirmPreviewClick` stay as placeholders with hints. Hints explain the idea and never contain the finished code. Working versions for checking live only in the scratchpad.
- Beginner-readable code, with comments on new ideas.
- Preferred never blocks a claim or shows a warning. Marking a time never changes a shift.
- Show notes with `textContent`, never `innerHTML`. Never use color alone (✓ and ✕). Tap targets at least 44px.
- Missing `preferred`, `unavailable`, `note`, `skipDates` or `repeatUntil` must not crash.
- Work on the current branch, `phase-4-preferred`. Approving this plan includes one commit per task; nothing is pushed.

## Review focus
1. The affected date is a repeat's first or last week: it really disappears from the repeat. (Task 3)
2. Several days in one save hit the same repeat: all are applied, and the preview shows no in-between steps. (Task 4)
3. A repeat that started in the past: its past weeks keep the old time. (Task 3)
4. A time touching one entry on each side: all three join. (Task 3)
5. Go back, or an error partway: the employee's lists are exactly as before. (Task 4)

## Files
| File | Change |
|---|---|
| `js/shifts.js` | New rules; the clash refusal, `overlapMessage`, `alreadyCovers`, `addEntry`, `saveAvailability` and `replaceAvailability` go |
| `js/labels.js` | "before" / "after" times, and `changeText` |
| `js/app.js`, `index.html`, `css/styles.css` | Preview panel, older handlers, your Confirm TODO |
| `tests/shifts.test.js`, `tests/labels.test.js` | New tests; tests of the old refusal are rewritten |
| `docs/SPEC.md`, `docs/superpowers/` | Updated rules; copies of this design and plan |

---

### Task 1: Finish the four older TODOs
**Files:** `js/shifts.js`, `js/app.js`, `docs/superpowers/specs/2026-12-22-availability-merge-design.md`, `docs/superpowers/plans/2026-12-22-availability-merge.md`

- [ ] Save the Design section and this plan to the two `docs/superpowers/` files.
- [ ] Run `node tests/shifts.test.js`. Expected: only "confirmationStatus: missing, confirmed or late" fails.
- [ ] Write `confirmationStatus(employee, period)` → `"confirmed"`, `"late"` or `"missing"`. Run again: all PASS.
- [ ] Write `handleConfirmAvailabilityClick()` (calls `confirmAvailability`, then `render`) and `handleTeamShiftClick(shiftIds)` (one id: `openEditShiftForm`; several: `openDayList` with their date).
- [ ] Finish `handleMarkAvailabilitySubmit()` with the existing `saveAvailability`, following its hints. Task 5 changes it to open the preview.
- [ ] Remove the finished TODO comments. Commit.

### Task 2: Time helpers and two of your TODOs
**Files:** `js/shifts.js`, `tests/shifts.test.js`

**Produces:**
- `subtractTime(time, cut)` → list of 0, 1 or 2 `{ start, end }`. **USER**
- `mergeTimes(a, b)` → one `{ start, end }`, or `null` if they neither overlap nor touch. **USER**
- `realTimes(entry)` → `{ start, end }`, with a whole day as `00:00`–`23:59`
- `tidyTimes(time)` → `{ start, end }`, with `00:00`–`23:59` as `null`, `null`
- `joinNotes(a, b)` → string

Both USER functions always get real times, so they never handle `null`. Each placeholder throws, e.g. `Write subtractTime in js/shifts.js to use this`, so a clash can't be saved wrongly.

- [ ] Write tests under "YOUR TURN", with `t(start, end)` as a small helper:

```js
subtractTime(t("13:00","17:00"), t("11:00","14:00")) // [14:00–17:00]  cuts the start
subtractTime(t("13:00","17:00"), t("16:00","18:00")) // [13:00–16:00]  cuts the end
subtractTime(t("09:00","17:00"), t("12:00","13:00")) // [09:00–12:00, 13:00–17:00]  splits
subtractTime(t("13:00","17:00"), t("13:00","17:00")) // []  same time
subtractTime(t("13:00","17:00"), t("09:00","18:00")) // []  covered
subtractTime(t("13:00","17:00"), t("17:00","18:00")) // [13:00–17:00]  only touches
mergeTimes(t("13:00","17:00"), t("15:00","18:00"))   // 13:00–18:00, same with a and b swapped
mergeTimes(t("13:00","15:00"), t("15:00","17:00"))   // 13:00–17:00  touches
mergeTimes(t("09:00","17:00"), t("12:00","13:00"))   // 09:00–17:00  one inside the other
mergeTimes(t("09:00","10:00"), t("11:00","12:00"))   // null
```
- [ ] Write tests for the helpers: both directions of whole day; `joinNotes("Class","Dentist")` is `"Class; Dentist"`; `joinNotes("Class","Class")` and `joinNotes("Class","")` are `"Class"`; `joinNotes("Class; Dentist","Dentist")` is `"Class; Dentist"`.
- [ ] Write the three helpers and two placeholders with hints (draw both times on a line; what's left before the cut, what's left after; times compare as text). Export all five.
- [ ] Copy the project to the scratchpad and write working versions of the USER functions there. From now on, "full run" means tests against that copy, with the latest project files.
- [ ] Project: only the `subtractTime` and `mergeTimes` tests fail. Full run: all PASS. Commit.

### Task 3: Trim, split and merge entries
**Files:** `js/shifts.js`, `tests/shifts.test.js`

**Produces:**
- `cutFromList(list, entry, dates, period, settings, todayText)` → new list for the other type
- `mergeIntoList(list, entry, dates, period, settings, todayText)` → new list for the same type
- `addUnavailable` / `addPreferred`: same signatures, still return the closed dates. They check, then use the two functions above. They replace the lists and never change an old entry object.
- `checkUnavailableEntry` loses its clash check. `checkPreferredEntry` just calls it, since they're now the same.

`dates` is always the `open` list from `splitDates(entry, ...)`.

**`cutFromList`,** for each old entry: `hit` = its dates that are in `dates`, if the times overlap.
1. No hits: keep it.
2. Work out `pieces` with `subtractTime`, once, since the time is the same every week.
3. Hits are all its open dates: keep `partOfEntry(old, past + closed)` if there are any, plus one `partOfEntry(old, hit)` per piece with the piece's time.
4. Otherwise: keep `partOfEntry(old, the other dates)`, plus a one-day entry per hit and piece.

**`mergeIntoList`:**
1. For each date, start from the new time and keep joining same-day entries with `mergeTimes` until nothing more joins. Remember which entries joined, and the note.
2. If a date's result equals the one entry already there, including its note, leave that date alone.
3. Take the remaining dates out of the entries that joined, with `partOfEntry`. Drop entries with no dates left.
4. Store the results. If they're all the same, one entry or repeat. Otherwise: the new repeat keeps the dates where its time and note are unchanged; an old repeat whose open dates all changed to one same result stays a repeat; every other date is a one-day entry.

- [ ] Write the tests. All use `person`, `tuesdays` (9–12, Jan 12 – Mar 30) and `allDay`, and check dates with `entryDates`. Those needing a USER function go under a "needs subtractTime / mergeTimes" heading.

| Test | Expected |
|---|---|
| Unavailable 13–17, add preferred 11–14 | preferred 11–14, unavailable 14–17 |
| The reverse types | same result, swapped |
| Unavailable 9–17, add preferred 12–13 | unavailable 9–12 and 13–17, both with the old note and Late label |
| Preferred 13–17, add unavailable 17–18 | preferred unchanged |
| Unavailable 9–10 and 13–17, add preferred all day | no unavailable that day; other days unchanged |
| Preferred all day, add unavailable 13–17 | preferred 00:00–13:00 and 17:00–23:59 |
| Those pieces, then remove unavailable and add preferred 13–17 | preferred is one whole day again |
| Unavailable 13–17, add 15–18 | one entry, 13–18 |
| Unavailable 13–15 and 17–19, add 15–17 | one entry, 13–19 |
| Unavailable 9–10, add 11–12 | two entries |
| Unavailable 13–17, add all day | one whole-day entry |
| Unavailable 9–12, add 10–11 with no note | unchanged |
| Notes "Class" 13–17 + "Dentist" 15–18 | "Class; Dentist" |
| Same time again with a new note / no note | replaced / kept |
| `tuesdays` unavailable, add preferred 11–14 on Jan 19 | repeat has `skipDates: ["2027-01-19"]`; one-day unavailable 9–11 |
| Same, on Jan 12 (first) and on Mar 30 (last) | repeat starts Jan 19 / its last date is Mar 23; the one-day piece is there |
| `tuesdays`, add preferred all day on Jan 19 | date skipped, no leftover entry |
| `tuesdays`, add unavailable 11–14 on Jan 19 | date skipped; one-day unavailable 9–14 |
| `tuesdays` with a skipped Jan 19, add preferred 9–12 on Jan 19 | repeat unchanged |
| `tuesdays` unavailable, add preferred 11–14 every Tuesday Jan 12 – Mar 30 | one unavailable repeat 9–11, same dates, no one-day entries |
| Same, old repeat has `skipDates: ["2027-02-02"]` | still one repeat 9–11, Feb 2 still skipped |
| `tuesdays`, add preferred 10–11 on every date | two unavailable repeats, 9–10 and 11–12 |
| `tuesdays`, preferred repeat only Jan 12 – Feb 2 | repeat continues from Feb 9; four one-day entries 9–11 |
| `tuesdays`, unavailable repeat 11–14 on the same dates | one repeat 9–14 |
| `tuesdays`, longer unavailable repeat 11–14, Jan 12 – Apr 13 | repeat 9–14 to Mar 30, repeat 11–14 for Apr 6 and 13 |
| One-day unavailable 11–14 on Jan 19, add `tuesdays` | repeat skips Jan 19; one-day 9–14 |
| Wednesday repeat added over `tuesdays` | both unchanged |
| `longRepeat`, `closeLate`, on Jan 8, add preferred 11–14 every Tuesday Jan 12 – Feb 2 | returns Jan 12 and 19; old entry keeps 9–12 on Dec 29 – Jan 19; repeat 9–11 for Jan 26 and Feb 2 |
| `tuesdays`, on Feb 10, add preferred 11–14 on all later Tuesdays | 9–12 up to Feb 9; 9–11 from Feb 16 |
| An employee with no lists at all | adds without crashing |

- [ ] Rewrite the tests that change on purpose: "entriesOverlap stops a time being both…" (now trims); "marking a day a repeat already covers…" (a longer time now merges); "two repeats on the same weekday…" (check the dates covered, not entry order); "a new note on a covered day…". Name each one in the commit message.
- [ ] Run and see the new tests fail. Write the functions. Remove `overlapMessage`, `alreadyCovers` and `addEntry`.
- [ ] Full run: all PASS. Project: only tests under the two "needs" headings and the Task 2 USER tests fail. Commit.

### Task 4: The plan and its list of changes
**Files:** `js/shifts.js`, `tests/shifts.test.js`, `js/labels.js`, `tests/labels.test.js`

**Produces:**
- `planAvailability(employee, kind, entries, replacing, period, settings, todayText)` → `{ unavailable, preferred, changes, skipped }`. `replacing` is `{ kind, entry }` for an edit, or `null`. Throws the same errors as today and never changes `employee`.
- `applyPlan(employee, plan)` puts the plan's two lists on the employee. Returns nothing.
- `availabilityChanges(before, after)` → list of `{ kind, dates, from, to }`. `from` and `to` are lists of `{ start, end, note, late }`. An empty `from` means added; an empty `to` means removed.
- `changeText(change, dayText)` in `js/labels.js` → string. `dayText` is the page's function that turns a date into "Tue, Jan 12".

`availabilityChanges` compares each date for each type, drops times that are identical on both sides, then groups dates with the same type, `from` and `to`. Late alone isn't a change.

- [ ] Write the tests in `tests/shifts.test.js`:
  - Planning changes nothing: `employee` deep-equals a copy taken before, for an add, an edit and an error on the second entry. `applyPlan` then gives exactly the plan's lists.
  - The 13–17 / 11–14 example gives two changes: unavailable `from` 13–17 `to` 14–17, and preferred added.
  - A three-day range over three whole-day preferred days gives one "removed" change with three dates.
  - Jan 12, 19 and 26 tapped in one save, over `tuesdays`: every date is right, and no change shows an in-between time.
  - A time already covered gives `changes: []`. A note-only change is listed.
  - An edit from 9–12 to 10–13 is one change, not a removal plus an addition.
  - Closed dates are in `skipped`, sorted without doubles, and in no change. All closed throws `/closed/`.
  - The existing `saveAvailability` and `replaceAvailability` tests, moved to `planAvailability` + `applyPlan`.
- [ ] Write the tests in `tests/labels.test.js`:

```js
entryTimeText({ start: "00:00", end: "13:00" }) // "before 1:00 PM"
entryTimeText({ start: "17:00", end: "23:59" }) // "after 5:00 PM"
shortTimeRange("00:00", "13:00")                // "before 1 PM"
shortTimeRange("17:00", "23:59")                // "after 5 PM"
// changeText:
"Your Unavailable 1:00–5:00 PM on Tue, Jan 12 becomes 2:00–5:00 PM."
"Your Preferred all day on Tue, Jan 12 becomes before 1:00 PM and after 5:00 PM."
"Preferred 11:00 AM–2:00 PM is added on Tue, Jan 12."
"Your Preferred all day on Tue, Jan 12 is removed."
"Your Unavailable 1:00–3:00 PM and 5:00–7:00 PM on Tue, Jan 12 become 1:00–7:00 PM."
"The note on your Unavailable 1:00–5:00 PM on Tue, Jan 12 becomes \"Dentist\"."
// Days: up to 5 are listed with "; ". More: "12 days from Tue, Jan 12 to Tue, Mar 30".
// A changed or new note adds: Note: "Class; Dentist".   A late result adds: Marked late.
```
- [ ] See them fail, then write the functions. Remove `saveAvailability` and `replaceAvailability` from `js/shifts.js` once Task 5 no longer uses them.
- [ ] Full run of both test files: all PASS. Commit.

### Task 5: The preview panel and your Confirm TODO
**Files:** `index.html`, `css/styles.css`, `js/app.js`, `js/shifts.js`

**Produces:**
- `<dialog id="preview-dialog" class="sheet">` next to `remove-dialog`, with `preview-list`, `preview-skipped`, `preview-error`, `preview-back`, `preview-confirm`
- `let availabilityPlan = null`: the plan the preview is showing
- `openPreview(plan)`, `closePreview()` (also clears `availabilityPlan`), `showPreviewError(message)`
- `finishAvailabilityForm()`: resets after an edit, or clears after an add
- `handleConfirmPreviewClick()`. **USER**

- [ ] Add the panel. Lines are built with `textContent` and start with ✕ or ✓. `closeOnBackdropClick` and Escape act like Go back.
- [ ] `handleMarkAvailabilitySubmit` and `handleEditAvailabilitySubmit` read the form, call `planAvailability` and then `openPreview`. Errors still show in the form.
- [ ] Write the USER placeholder. It calls `showPreviewError("Finish handleConfirmPreviewClick in js/app.js to save")`. Hints: which function saves a plan and what it needs; keep `skipped` in a `const` before closing, because closing clears the plan; then close, finish the form, `render()`, and `showSkippedDates` last; `try`/`catch` as in the other handlers.
- [ ] `friendlyWarning`: turn `00:00–13:00` into "before 1:00 PM" and `17:00–23:59` into "after 5:00 PM", before its general time rule.
- [ ] Remove `saveAvailability` and `replaceAvailability`. Search all files for leftover uses of every removed function.
- [ ] Commit.

### Task 6: Spec, full check and explanation
**Files:** `docs/SPEC.md`, `docs/superpowers/specs/2026-12-22-preferred-and-team-day-design.md`

- [ ] `docs/SPEC.md`, Availability: replace the "can't be both… refused" bullet with the rules above. Add the preview, notes and whole-day splitting. Update the list of who wrote which rule, and add the preview to the My Availability screen.
- [ ] In the older design doc, add one line pointing to the new one for overlaps.
- [ ] Do the verification below, then commit.
- [ ] Explain the main rule functions in plain language, each with one worked example: `splitDates`, `partOfEntry`, `cutFromList`, `mergeIntoList`, `planAvailability` and `applyPlan`. For your TODOs, explain the job and where it's called, not the answer.

## Verification
1. **Project:** `node tests/shifts.test.js`, `node tests/labels.test.js`, `node tests/staff.test.js`. Only tests labeled as needing your TODOs fail. Report them by name.
2. **Scratchpad copy** with all three TODOs filled in: every test passes.
3. **Browser**, scratchpad copy, at 375px and 1280px wide:
   - Amy is Preferred all day on Jan 12. Mark Unavailable 1–5 PM: check the preview, Go back (nothing changed, form still filled), then Confirm, and check Month and List.
   - Ben has class on Tuesdays 9–12. Mark Preferred 11–2 on Jan 19, then as a repeat over every Tuesday.
   - Edit an entry; add a note containing `<b>hi</b>`, which must show as typed.
   - Closed dates: set the due days high enough that the period is past due and turn late changes off. A range across the period's end lists the skipped dates in the preview and after saving.
   - Manager: Confirmed list, tapping a shift on Team Availability, and "before 1 PM" in the person dropdowns.
4. **Browser, project itself:** the page loads with no console errors, the preview opens, and Confirm shows the "Finish handleConfirmPreviewClick" message.

## How it gets built
Native: I do the tasks in order in this session, then review the whole branch. I recommend it because the tasks share the same few functions. If you'd rather have a fresh subagent per task, say so when you review this plan.
