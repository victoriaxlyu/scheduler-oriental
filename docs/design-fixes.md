# Design fixes, round 1

Work through every item. Tick each box when it's done, and say if one can't be done as written.
Where this file disagrees with DESIGN.md, this file wins. Update DESIGN.md to match.

## Part A: look and layout (no new rules)

### Everywhere
- [x] **Form spacing:** labels sit too close to the field above them (e.g. "Note (optional)"
      touches the Until date box). Give every form field group a consistent gap: 16px between
      groups, 6px between a label and its own input. Check every form: availability, time off,
      add/edit shift, drop shift, staff, settings.

### Employee: My schedule
- [x] **Everyone view, Week:** use the same layout as My shifts Week, with tall bordered day columns
      side by side (dates as columns), today's column highlighted. Each shift card in a column
      shows the time, role chip and the person's name, plus its status tag (Needs cover, Open,
      Pending approval) if it has one.
- [x] **Phone (under 768px):** remove the List option. Keep Week and Month. Laptop keeps List,
      Week and Month.

### Employee: Availability
- [x] Rename **"+ Add time"** to **"+ Add preference"**.
- [x] **Colors:** Can't work is now **red** (#B5443A bar, light red #FDF3F1 for an all-day cell).
      Prefer stays blue. Time off is purple. **"You work"** is a **green bar** (accent #3F6212)
      shown as its own thin line under the date, not a dot.
- [ ] **Day bars must show the real times:** each marked time is a colored segment placed and
      sized by its start and end, across that day's opening hours (or longer if someone works
      earlier or later). Example: can't work 10:30 AM–12 PM fills only the first part of the bar.
      An all-day entry fills the whole bar and lightly tints the cell.
      *Waiting on `dayBarSegments` in `js/hours.js` (my TODO). The span, colors and cell tint are done;
      the bars stay empty until it's written.*
- [x] **Remove the ✕ and ✓ symbols under the dates.** The bar is enough.
- [x] **Month view: tapping a date opens the form below the calendar**, on the same screen.
      It shows that day's bar and entries, then the form. Don't switch to List view. List
      view stays as a way to see all your times.
- [x] **Legend under the calendar:** red Can't work · blue Prefer · purple Time off (dashed =
      waiting for approval) · green You work. One short line explaining that the bar is the day's hours.

### Manager: Schedule (phone and laptop)
- [x] Row label **"Open"**, not "Open shifts".
- [x] **Buttons below the grid,** not above it: Add shift, Publish, Auto-fill open spots,
      Start next period, Start over, and the "Due out" date. Keep Week / Month / Availability
      above the grid.
- [x] **Shorter legend,** one or two lines: K/C role letters (generated from the role names),
      **1! Open**, **red stripes = Can't work**, **✓ Prefers**, **⚠ Problem**. Merge "off all day"
      and "off part of the day" into one Can't work item. Open spots are solid red outlines with
      a number, and Can't work is red stripes, so the two stay easy to tell apart.
- [x] **"Who's working" list in the Add/Edit shift panel:**
  - heading: **"Suggested · best matches first"**
  - remove the initials circles next to each name
  - move **"Leave open"** to the bottom of the list

## Part B: time off (new feature) — DROPPED, Can't work covers it. Skip this part.
Do this after Part A is committed.
- [ ] The availability form has three choices: ✕ Can't work / ✓ Prefer / **Time off**.
      Time off shows first and last day off, an optional reason, a **"Send request"** button, and the
      note "Your manager has to approve this. Until then, you could still be scheduled."
- [ ] Time off shows in **purple** with a calendar icon: dashed while pending, solid once approved,
      on the day bars, the month cells, the list and the legend.
- [ ] The manager approves or declines it in **Requests**. If the person is scheduled during it, the
      card says so, and approving opens those shifts.
- [ ] Approved time off **blocks** scheduling that person (a hard stop, unlike Can't work's warning).
- [ ] Update SPEC.md.
