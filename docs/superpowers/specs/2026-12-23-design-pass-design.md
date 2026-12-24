# Design pass, round 1: design

Status: approved by Victoria on 2026-12-23, with the changes marked "Added at approval".

"Decided" means Victoria said it. "Call" means Claude filled it in, and it can be changed.

## Intent
Make the screens that exist match `docs/DESIGN.md` and the screenshots in `docs/design/`, on phone
(under 768px) and laptop, without changing the existing shift rules. Add one feature: opening hours,
because the day bar needs them.

## Not in this round
Time off, the combined sick-call and claim card, request filters, Mark as seen, the redesigned
Review & publish dialog, Add to calendar, the notification bell, Remind, and CI. The existing publish
checklist stays and gets the new colors, buttons and dialog shape only.

## Approaches
- **A. New look, same layout.** Mostly CSS. Smallest diff, but several screens don't match.
- **B. Match the layouts with data and actions the app has.** Decided. Bigger diff, because the HTML
  and the drawing functions change too.

## Opening hours (decided, except calls)
- Stored as `cafeSettings.openingHours`: `null` until set, then one entry per weekday, numbered like
  `getDay()` (Sunday 0): `{ open: "10:30", close: "20:30" }`, or `null` for Closed.
- Sample data: Monday to Saturday 10:30 AM–8:30 PM, Sunday 11:30 AM–8:30 PM.
- Settings gets an **Opening hours** card, first on the page: a row per weekday with open and close
  times and a Closed checkbox.
- **First run:** if a manager opens the app and no hours are set, a panel asks for them. It can't be
  closed with Escape or a tap outside, and nothing else can be used until they're saved. It uses the
  same rows as Settings.
- Call: closing must be after opening on the same day, and at least one day must be open.
- Call: the sample data has hours, so the panel never shows by default. A comment in
  `js/sample-data.js` says to set `openingHours` to `null` to see it.
- Call: if hours aren't set, employees see availability as text with no bars.
- Added at approval: staff may work before opening or after closing, so shifts outside opening hours
  never show a warning.
- Added at approval, for later (SPEC.md only, not built now): special dates in Settings, closed or with
  different hours for a single date, and a warning when adding a shift on a closed day.

## Day bar
- One thin bar per day. Closed days have no bar, even if someone works then.
- Added at approval: the bar runs from opening time or that day's earliest shift start, whichever is
  earlier, to closing time or that day's latest shift end, whichever is later.
- Call: it counts everyone's shifts that day, but only ones the viewer may see. An employee's bar never
  changes because of a draft.
- Gray for can't work and blue for prefers. Call: blue is included, because preferred times already
  exist in the app. Purple (time off) is not.
- Time outside the bar's span is cut off. An entry entirely outside it draws nothing on the bar, but
  still shows as text in the day's list.
- An all-day entry fills the bar and shades the whole cell, with ✕ or ✓ so it never relies on color.

## Tokens
Every token and meaning color in DESIGN.md becomes a CSS variable in `:root`, and the rest of the
stylesheet uses only those. Inter loads from Google Fonts and falls back to `system-ui`.

Where the design disagrees with itself (calls):
- DESIGN.md says gold is only for Cashier, Draft and Late, but the screenshots also use it for the
  "What happens next" box and "Already working". Follow the screenshots, with a separate `--note` color.
- Weekday cells on the laptop grid are gray in the screenshot, which no token covers. Use white.
- Other roles get colors in order from a soft set (teal, rose, slate) that avoids the meaning colors.

## Navigation
| | Phone, bottom tabs | Laptop, top nav |
|---|---|---|
| Employee | Schedule, Open shifts, Availability, More | My schedule, Open shifts, Availability |
| Manager | Schedule, Requests, Staff, More | Schedule, Staff, Requests, Settings |

- **More** (phone) holds Viewing as and, for the manager, Settings. On laptop, Viewing as sits at the
  right of the top nav.
- Added at approval: Team Availability is inside the manager's Schedule tab, as a **Week / Month /
  Availability** toggle. Claude chose this over Staff, because the manager needs it while filling
  shifts. The laptop screenshot's separate Availability link is left out.
- The manager's old Schedule and Builder tabs become one **Schedule** tab. Manage is split into
  Staff, Requests and Settings. The manager has no Open shifts tab: the grid's Open row covers it.
- Red counts: open shifts the employee can claim, and claims waiting for the manager.

## Screens
1. **My schedule.** Phone: week strip, Next shift card with Drop shift, This week, and a card linking to
   open shifts. Laptop: seven day columns, and a sidebar with next shift, open shifts to claim, and
   availability status.
   Call: a **My shifts / Everyone** control keeps the current List / Week / Month of everyone's
   shifts, because SPEC.md says employees can see all shifts. It isn't in the screenshots.
   Added at approval: employees never see a coworker's drop reason, sick note or (later) time-off reason.
   Call: "Nobody assigned (dropped by Carla)" only happens after a sick or emergency drop, so coworkers
   see just "Nobody assigned", here and in Open shifts. The manager still sees everything. Until phase 5
   this only hides it on screen; the data is still in the page.
2. **Open shifts.** One card per shift matching your roles, then Your drops with Cancel drop. Shifts
   you've claimed that are waiting for approval stay visible.
   Call: shifts for other roles no longer show here. They're still under Everyone.
3. **Availability.** Status pill, Month / List, calendar with day bars, legend.
   - Tapping a day opens it in List view: a large day bar, its entries with a ⋯ menu (Edit, Remove), and
     **+ Add time**. The form appears only after that.
   - The form has two choices, ✕ Can't work and ✓ Prefer. The preview before saving stays.
   - **This changes how it works today:** tapping no longer selects several days at once. Several days
     in a row use the To date in the form. Scattered days are added one at a time.
   - The Confirm button stays until the employee confirms, then only the pill shows.
4. **Drop shift.** Bottom sheet on phone, centered dialog on laptop, same fields.
5. **Schedule (manager), laptop.** Toolbar, Open row, a row per person, footer with hours and open spots,
   and the Add/Edit side panel (380px).
   - Arrows move by week and cross into the next or previous period, replacing the period menu.
   - Week shows the grid. Month shows the existing month calendar.
   - Start next period (copy, templates or empty), Undo auto-fill and Start over stay as buttons, because
     Copy last period alone would lose the other two ways to start.
   - The Open row also shows dropped shifts that still have someone assigned, as "Needs cover".
6. **Add/Edit panel.** Times, role, people needed, and "Who's working · best matches first" in place of
   the dropdowns. Add keeps the To date and weekday boxes. Edit gains Remove (it opens the existing
   confirmation) and shows who dropped the shift and why. "Save anyway" still appears on a conflict.
7. **Schedule (manager), phone.** Compact grid with K / C codes and a legend, and bottom sheets.
8. **Staff.** The list is a page. Adding and editing open a sheet or side panel.
9. **Requests.** The existing claims in the new card style, with Decline and Approve [name].
10. **Settings.** The existing cards, plus Opening hours.
11. **Team Availability.** The Availability view of the manager's Schedule. It gets the new colors and
    components, and its layout stays.

## Who writes what (decided)
Claude writes everything except these two rules, left as TODOs with hints and tests:
- **`dayBarSegments(entries, span)`** turns a day's entries and the bar's span into bar pieces with a left
  edge and a width in percent. (Claude writes `dayBarSpan`, which works out the span.) Why: it's the idea behind every calendar, turning times into numbers,
  clipping them to a window, then scaling. It reuses the overlap thinking from `entriesOverlap`.
- **`rankForShift(people, shift, shiftList, period)`** orders people for a shift: on it now, prefers,
  available, already working, unavailable, then fewest hours. Why: it ties together `preferenceFor`,
  `hasOverlap` and `hoursInPeriod`, and shows how to sort by several things at once.

Until they're written, bars show as empty tracks and the list uses today's order (`sortedPeople`).
Their "YOUR TURN" tests fail until then. The final screenshots are taken with a temporary solution
that is not committed, and are labeled that way.

Existing rules in `js/shifts.js` don't change. Existing click handlers keep their logic; new controls
get new handlers.

## Docs
- SPEC.md: opening hours, day bar, tabs, availability colors, the Availability and Schedule screens,
  and "How we work together".
- CLAUDE.md: replace "I write about half the code" with the new arrangement. This goes in its own
  commit, and Victoria's uncommitted Commits section stays as she wrote it.

## Checking
- Before screenshots come from `main`, after screenshots from `design-pass`, at 375px and 1280px, for every
  screen in both roles, plus the first-run panel.
- At each size: no sideways page scroll, touch targets at least 44px, text contrast at least 4.5:1, no
  console errors.
- All existing tests pass. New tests cover opening hours. Drop, claim, approve, add, edit, remove,
  auto-fill, publish and marking availability are clicked through in a browser.
