# Design fixes, round 3

Work through every item, tick each box when done, and say if one can't be done as written.
DESIGN.md is updated for "Today". Update DESIGN.md and SPEC.md for everything else here.
Don't change my functions (dayBarSegments, rankForShift, groupFor, and the rules in js/shifts.js);
call them.

## 1. Today marker (phone and laptop)
- [x] Remove the ring around today's number. Instead the whole day cell gets a 2px #E6CF8F outline,
      and the number stays accent green and bold. Applies to every month and availability calendar.
- [x] If today's cell also has a Can't work / Prefer outline, keep that colored border
      and add the gold outline just outside it (outline-offset: 2px), so both show.

## 2. Availability List view (match the canvas, "Availability" artboard)
- [x] One card per day that has something marked, in date order, only from today on. No single
      "All my times" box.
- [x] Each card: a left column with the short weekday ("Wed") over the big date number ("6");
      then a one-line summary ("✕ All day", "✓ 4 PM – 8:30 PM", joined
      with " · " when there are several); then that day's bar under the summary (same pieces as
      Month, including your green shift piece); a chevron on the right.
- [x] Tapping a card opens that day: the big bar with its start/middle/end times, each entry as a
      row (colored icon, "Can't work · All day", detail like "Every Tuesday · Class", a ⋯ menu),
      and the Add preference form. A "‹ All days" back button returns to the list.
- [x] Keep the "+ Add preference" button at the top of the list.
- [x] Keep the conflict warning ("You still work 10:30 AM–3:30 PM ... Use Drop shift"): show it
      inside the day view, and as a short line on the day card ("⚠ You have a shift").
- [x] Add the same legend as Month under the list: Can't work, Prefer, You work. Plus the note about the bar.
- [x] Empty state: "Nothing marked. You're available every day." with the Add preference button.

## 3. My schedule Month on phone (employee)
- [x] Day cells are too tall. Make them about 48px: the date number plus one row of dots, with
      small padding. Same height for every row.

## 3b. My schedule Week on phone (employee)
- [x] The week strip (M-S) no longer selects a day. Remove the green filled "selected day"
      style and the tap handler, since every shift in the week is listed below anyway. The strip
      just shows the dates, the "you work" dots, and today's gold outline.
- [x] The segmented controls show a blue focus ring after a tap (see Week). Show the focus ring
      only for keyboard use (:focus-visible), not after a tap or click.

## 3c. No time off feature
- [x] Time off is dropped for good: Can't work covers it. Remove "Time off" from every legend,
      form, summary, filter (the Requests "Time off" filter) and example, plus any purple styles
      and code for it. Legends show only: Can't work, Prefer, You work.
- [x] In SPEC.md and DESIGN.md, remove time off and add one line: "No separate time off. A day
      someone must have off is an all-day Can't work, added before the availability due date."

## 4. Claim from the Everyone view
- [x] In My schedule > Everyone (phone day list, laptop List and Week), an open shift card can be
      tapped to open it, like your own shift opens to Drop / Cancel drop.
- [x] If the shift's role is one of mine: show a "Claim shift" button that uses claimShift (and
      the manager-approval setting, so it may show "Waiting for approval").
- [x] If I can't take it, say why instead of a button: "Kitchen only", "You already work then",
      or "You marked this time as Can't work". Use the same rules as claimShift / canWork.
- [x] After claiming, the card updates right away and the Open shifts badge count goes down.

## 5. Manager Staff
- [ ] Put the "Active" / "Invited" tag on the same line as the name, right after it
      ("Ben  Active"), with the role chips on the line below. Edit stays on the right, vertically
      centered. Long names wrap without pushing the tag onto its own line.

## 6. Manager Schedule: no Month view
- [ ] Remove the Month option from the manager Schedule tab on phone and laptop. Keep Week (and the
      Availability view). Remove the code, CSS and legend that only Month used.
- [ ] The manager Availability month on laptop: when more than one person is shown, don't merge
      everyone into one bar (you can't tell whose time it is). Show counts instead ("✕ 2", "✓ 1"),
      and show the bar only when one person is selected. Tapping a day lists who marked what.

## 7. Finish
- [ ] Run every test file. All must pass.
- [ ] Check every tab at 375px and 1280px.
- [ ] Commit after each section with "Area: what changed" messages.
