# Oriental Cafe Scheduler: Design

The look and layout for every screen. Screenshots of each screen are in `docs/design/`.
Colors come from the cafe's website (orientalcafefairfax.com).

## Principles
- Calm and simple: light backgrounds, white cards, thin borders, no heavy shadows.
- Color always means something (see Color meanings). Never use a color just for decoration.
- Never rely on color alone: pair it with an icon or word (✕, ✓, "Open"). One exception: on the Availability calendar the colored
  day bars stand alone, with the legend and screen-reader labels to explain them.
- Employees mostly use phones. Design phone-first, then widen for laptop.
- Focus rings show for keyboard use only, not after a tap or click.
- Touch targets at least 44px tall. Body text at least 13px. Text contrast at least 4.5:1.

## Tokens
| Name | Value | Use |
|---|---|---|
| accent | #3F6212 | main buttons, active tab, today's number |
| page | #FBF8F0 | page background (warm cream) |
| card | #FFFFFF | cards, sheets, panels |
| border | #EAE3D2 | card borders |
| border-strong | #DDD3BD | inputs, chips |
| tint | #F1EBDC | segmented-control track, active nav pill, avatars |
| text | #2B211B | main text (dark brown, not black) |
| text-muted | #6E6259 | secondary text, labels |
| today | #FFFBEF column tint, #E6CF8F ring | today's column or cell |

Font: Inter (Google Fonts), falling back to system-ui. Sizes: 26px page title (700),
22px laptop page title, 15–17px card titles (600–700), 14–15px body, 12–13px labels.
Small uppercase labels: 12–13px, 600 weight, 0.06em letter spacing, text-muted.
Radius: 16px cards, 12–14px list rows and buttons, 8–10px chips and grid cells, 999px pills.
Spacing: multiples of 4px, mostly 8 / 12 / 16 / 20 / 24.
Forms: 16px between field groups, 6px between a label and its input.

## Color meanings
| Meaning | Colors | Shown as |
|---|---|---|
| Kitchen role | bg #EEF3E6, text #3F6212 | chip, shift block |
| Cashier role | bg #F7EEDB, text #7A5C14, border #8A6D1F | chip, shift block |
| Other roles (manager-defined) | pick from a soft set that avoids the colors below | chip, shift block |
| Needs someone (open spot, needs cover, sick call) | #C2410C, bg #FFF1E8 | orange outline or tag, orange dot |
| Notification count badges | #B5443A | small red number badge on tabs and the bell |
| Can't work | #B5443A, bg #FDF3F1 | red bar; light red all-day cell; light red cell with ✕ for the manager. No stripes anywhere. |
| Prefers to work | #2F6FA3, bg #EEF4FA | blue ✓, blue outline |
| Draft (not published) | dashed border on shift blocks, dashed gold "Draft" pill | |
| Late change | small gold "Late" tag | |
| You work | accent #3F6212 | green piece on the day bar at the shift's times, drawn on top (Availability) |

Gold is ONLY Cashier, plus the Draft, Late and Claim markers, and the dot under days you work on My schedule.
Red is ONLY "can't work" (plus notification count badges). Orange is ONLY "needs someone" (open spot, needs cover, sick call).

## Times
Short: "3 PM", "3–5 PM", "11 AM–2:30 PM" (no ":00", AM/PM written once when shared, en dash, no spaces).
Availability is worded inside that day's hours: "Until 3 PM", "After 5 PM", "All day". A time wholly outside
them isn't listed.

## Today
Every date view marks today the same way: the whole day cell (month and availability calendars) gets a 2px #E6CF8F outline, and the number is accent green and bold. No circle or ring around the number. Week columns and the manager grid get a #FFFBEF tinted column with a #E6CF8F border. In List view, today's heading reads "Today · Thu, Dec 24". If today isn't on screen, the Today button jumps to it. Same on phone and laptop.

## Components
- **Card:** white, 1px border, 16px radius, 14–18px padding.
- **Buttons:** primary = accent background, white text. Secondary = white, 1px border.
  Destructive = dark brown (text color) background.
  Form errors = dark brown outline with ⚠. Height 42–50px.
- **Segmented control** (List / Month, Week / Month): tint track, white selected pill with a small shadow.
- **Chip:** role name, 12px, 600 weight, pill.
- **Phone tab bar:** fixed at the bottom, white, top border, icon (24px stroke) plus 11px label.
  Active = accent. Red count badge where something needs attention. At most 4 tabs.
- **Laptop nav:** top bar with "ORIENTAL CAFE" in accent, then tab links; the active one has a tint pill.
- **Bottom sheet (phone):** dims the page, white top sheet with 22px top corners and a grab handle.
- **Side panel (laptop):** 380px from the right, with a shadow, for Add/Edit shift.
- **Dialog (laptop):** centered, max 600px wide, for Review & publish.
- **Day bar:** ONE thin cream bar per day showing that day's opening hours (longer if someone works earlier or later). Availability is drawn as colored segments ON this bar, a segment
  for each marked time, placed and sized by its start and end. An all-day entry fills the whole bar
  and lightly tints the day cell. A day with nothing on it has no bar. The manager's Availability month
  draws a bar only when exactly one person is shown; with more, each day has counts ("✕ 2", "✓ 1") and
  tapping it lists who marked what.

## Screens: employee
1. **My schedule:** week strip (M–S, for reading only: gold dot under days you work, today outlined gold),
   "Next shift" card (time, date, role chip, Drop shift, Add to calendar), "This week" list,
   card linking to open shifts with a red count.
   Laptop: 7 day columns on the left, sidebar with next shift, open shifts to claim, availability status.
   **Everyone:** Week uses the same day columns, one card per shift (time, role chip, name, status tag).
   Tapping an open shift card opens it: "Claim shift", or the reason you can't take it.
   On phone, My shifts has Week and Month (dots: role colors, orange for needs cover). Everyone is
   Week only (no Month): a vertical list of days, each with its shift cards.
   Laptop has List, Week and Month. Every view has a one or two line legend of what it uses.
2. **Open shifts:** one card per shift: date, time, role chip, tag ("Needs cover" orange, "Open spot"
   orange outline), note, Claim button. If the person marked that time unavailable, show a light red
   "✕ You marked this time unavailable" instead of Claim. "Your drops" section with Cancel drop.
3. **Availability:** one status pill ("Jan 11–24 confirmed" or the due date). Month / List toggle.
   - Month: calendar where a day shows a day bar only if it has something on it (Can't work, Prefer, or your shift as a green piece). Past days faded.
     Legend underneath: red Can't work, blue Prefer, green You work, and "The bar is that day's hours."
   - Tapping a date opens it below the calendar: big day bar, its entries (each with a ⋯ menu), then
     "+ Add preference", which opens the form.
   - List: an "+ Add preference" button, then one card per marked day from today on (weekday over
     date; a row per type, ✕ Can't work then ✓ Prefer, each a colored tag and its times; the day bar;
     "⚠ You have a shift" if you still work then; a muted 13px line, "Repeats every Saturday · Late"; chevron),
     under month headings. Tapping a card opens the day in place, with "‹ All days" to go back: big
     bar with start, middle and end times, entry rows (icon, "Can't work · All day", where it comes
     from, ⋯ menu), then "+ Add preference", which opens the form. The Month legend and bar note sit under the list.
   - Form: two choices, ✕ Can't work / ✓ Prefer, with From–To times (quarter hours, starting at that day's opening and closing), All day, "Every [weekday]",
     optional note, Save.
   - No separate time off. A day someone must have off is an all-day Can't work, added before the availability due date.
4. **Drop shift (bottom sheet):** shift summary, required reason, "I'm sick or it's an emergency"
   checkbox ("No medical details needed"), and a "What happens next" box whose text changes with
   the checkbox. "Keep my shift" and dark "Drop shift".

## Screens: manager
5. **Schedule builder (laptop):** above the grid, ‹ › date, Draft pill, Week / Availability (no Month).
   Grid: Open row first, then one row per person (initials, name, hours · roles), 7 day columns,
   footer with hours and open spots per day. Below the grid: a one or two line legend (role letters,
   1! Open (orange), Claim to approve (gold), ✕ Can't work (red), ✓ Prefers, ⚠ Problem), then + Add shift, Publish, Auto-fill open
   spots, Start next period, Start over and the "Due out" date.
   Open spots are solid orange outlines with a number.
   A claim waiting for approval has its own block: the time and a gold "Claim · [name]" tag.
   Availability in a cell is a short summary, at most two lines and no notes ("✕ Until 3 PM", "✓ 3–5 PM");
   the side panel has the detail and notes. Empty cells show availability in faint text. Hovering an empty cell shows "+ Add".
   Clicking a shift opens Edit, and clicking an empty cell opens Add, in the side panel:
   times, role, people needed and "Also add on" days (Add only), and a "Suggested · best matches
   first" list with no initials circles (on this shift now → prefers → available → already working →
   can't work, fewest hours first, with hours shown; "Leave open" last). Picking someone with a conflict shows a warning and
   "Save anyway".
6. **Schedule (phone):** compact grid (K / C letters, ✕, ✓, "1!" for open spots) with the same
   legend and buttons below it.
   Tapping a cell opens a bottom sheet with the same suggested list and Assign.
   **Staff:** a card per employee: name with Active or Invited right after it, role chips below, Edit
   centered on the right.
7. **Requests:** filters (All, Claims, Updates) with counts. A sick call and the claim for
   that shift are ONE card: the sick notice with "Mark as seen" in the corner, a green box for the
   claim, then Decline / Approve [name].
   Late availability cards are information only, with Mark as seen.
8. **Review & publish (dialog):** checklist of total shifts, open spots (with Auto-fill these),
   people scheduled while unavailable (Go to shift), and people who haven't confirmed availability
   (Remind). "Keep editing" / "Publish" ("Publish anyway" when there are warnings).

## Responsive rules
- Under 768px wide: phone layout, with bottom tabs, sheets and a compact grid.
- 768px and wider: top nav, wider layouts, side panel and dialog.
- Wide tables scroll sideways inside their own box, never the whole page.
