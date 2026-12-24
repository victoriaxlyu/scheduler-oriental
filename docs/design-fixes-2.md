# Design fixes, round 2

Work through every item, tick each box when done, and say if one can't be done as written.
DESIGN.md is already updated to match this file. If anything here disagrees with DESIGN.md,
this file wins; update DESIGN.md to match.

Don't write or change these functions; they're mine and already done: `dayBarSegments` in
js/hours.js, `rankForShift` and `groupFor` in js/schedule.js. Wire them in, don't rewrite them.

## 1. Colors
- [x] **No stripes anywhere.** Can't work is plain light red (#FDF3F1) with a red ✕ on the manager
      grid, and a red piece on the availability bar.
- [x] **Open spots and needs cover are orange,** not red: #C2410C text and outline, #FFF1E8 fill.
      Covers manager grid cells ("1!"), the Open row, "Needs cover" and "Open" tags, open-shift
      cards, and the dots on My schedule Month. Notification count badges stay red (#B5443A).
- [x] Red now means only "Can't work" and count badges. Search the CSS for any other red use and fix it.

## 2. Availability calendar (employee, and the manager's Availability view)
- [ ] **One bar per day, and only when there's something on it.** The cream track is that day's
      hours (dayBarSpan). Pieces sit on it at their real times, from my dayBarSegments:
      red Can't work, blue Prefer, purple Time off (dashed outline while pending), green You work.
      *Done except time off: it isn't built yet (round 1, Part B), and `dayBarSegments` draws only off,
      preferred and work. The purple and dashed styles are ready.*
- [x] **A day with nothing (no entries, no shift) has no bar at all.** Don't draw an empty track.
- [x] **Shifts go on the bar.** Pass the employee's shifts that day as `entries.work`
      (each `{ start, end }`). My function puts "work" last, so it draws on top of a preference.
      Add `.bar-work` in the accent green (#3F6212).
- [x] **Remove the separate green "You work" underline** under the date. That's what was making
      the cells too tall.
- [x] **Shorter cells:** size each cell to the date plus the bar (when there is one). No empty
      reserved space. Every row in a month should be the same height.
- [x] An all-day entry still fills the bar and tints the cell. A part-day entry only colors its piece.
- [x] Legend: Can't work (red), Prefer (blue), Time off (purple, dashed = waiting for approval),
      You work (green). All four as short bar swatches. Keep the one-line note under it.
- [x] Add a test in tests/hours.test.js: a work piece that overlaps a preferred piece comes after it.
- [x] Check with real examples: can't work 9–12 colors only the start of the bar, prefer 4–8:30 PM
      only the end, and a 12–4 shift on a day with prefer 4–8:30 PM shows green then blue.

## 3. Employee My schedule
- [x] **Everyone view on phone (under 768px): Week only.** No Month, no List, no week strip, and no
      sideways scrolling. Show a vertical list you scroll down: one heading per day, Monday to
      Sunday ("Today · Thu, Dec 24", "Fri, Dec 25"), then that day's shift cards (time, role chip,
      name, status tag), or "No shifts". Prev/next week arrows and a Today button at the top.
- [x] Laptop Everyone keeps List, Week (7 columns) and Month.
- [x] My shifts on phone keeps Week and Month.
- [x] **A legend on every view** (My shifts and Everyone; List, Week, Month), showing only what that
      view uses. Month dots: green Kitchen, gold Cashier, orange Needs cover / Open. One or two
      short lines.
- [x] Privacy check: in Everyone, employees never see drop reasons, sick notes or time-off reasons.

## 4. Today, everywhere
- [x] Every view with dates marks today, following "Today" in DESIGN.md:
  - Month views: today's number green and bold, with a gold (#E6CF8F) ring
  - Week views and the manager grid: today's column tinted #FFFBEF with a gold border, green date
  - List views and the phone day list: today's heading reads "Today · Thu, Dec 24"
  - A "Today" button wherever you can move between weeks or months

## 5. Manager schedule
- [x] Part-day Can't work shows its times in the cell on laptop ("✕ 9–12"). On phone keep ✕, and
      the bottom sheet shows the times.
- [x] Legend: show "Dashed = draft" only when the grid has draft shifts, like Auto-filled and
      Invite pending.
- [x] Suggested workers in the Edit/Add panel use my rankForShift: best match first, with a short
      label per group (Prefers this time / Available / Already working then / Can't work). Busy and
      Can't work can still be picked, with the existing warning. Remove the old ordering code it
      replaces.

## 6. Other tabs
- [x] Open shifts, Requests and Settings: anywhere a color or symbol carries meaning gets a short
      legend, and today is marked on any dates.
- [x] Look for anything else that doesn't match DESIGN.md (spacing, colors, labels, tap targets
      under 44px on phone) and fix it. List what you changed in your summary.

## 7. Housekeeping
- [x] Move the round 1 checklist and the reference images out of `Design/` into `docs/`:
      `git mv Design/design-fixes.md docs/design-fixes.md`, and `git mv` each PNG into
      `docs/design/`. Then remove the empty `Design/` folder.
- [x] Run every test file (`node tests/<name>.test.js`). All must pass.
- [x] Check every tab at 375px and 1280px wide.
- [x] Commit in small steps with "Area: what changed" messages (e.g. "Availability: draw shifts on the day bar").
