# Design fixes, Part A: plan

Spec: `Design/design-fixes.md` (it wins over DESIGN.md). Done inline, one commit, then stop.
Check every changed screen at 375px and 1280px with a headless-Chrome script (kept outside the repo).

`dayBarSegments` (js/hours.js) is the user's TODO, so the "Day bars must show the real times" box
stays unticked. Everything around it is built.

1. **Form spacing** (css): 16px between field groups, 6px label to input. Measure the gaps in every form.
2. **Everyone Week** (app.js, css): the My-shifts columns, one card per shift (time, role chip, name,
   tag). Phone scrolls sideways inside its box. Phone drops List; a month tap there opens that week.
3. **Availability** (index.html, app.js, css): "+ Add preference"; Can't work red; green You-work line;
   no ✕/✓ under dates; month tap shows day card + form under the calendar; new legend.
4. **Manager Schedule** (index.html, builder.js, css): "Open" row; buttons under the grid; short legend;
   solid numbered open spots vs red stripes; person list heading, no initials, "Leave open" last.
5. **Docs**: DESIGN.md and SPEC.md to match. Tick boxes.
