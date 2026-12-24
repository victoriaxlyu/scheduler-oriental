# Schedule Builder, periods, publishing and Settings (phase 4, part 3): Design

Items marked **(call)** are Claude's choices, open to correction. The rest was decided by the user.

## Intent
Today the manager builds the schedule by texting each employee. The slowest part is filling every
spot with someone who is available and has the right role. The Builder should take the manager from
an empty period to a filled, checked and published schedule without texting anyone.

## Goals
- Start a period from the last one, from templates, or empty.
- Fill open spots quickly, by hand or with Auto-fill.
- See everyone's week and availability in one grid, on iPhone (375px) and laptop.
- Employees see only published periods.
- Settings: period length, release date, templates, role names, claim approval.
- The manager can decline a claim as well as approve it.
- The user writes one rule, `canWork`. Claude writes the rest, including the click handlers.

## Non-goals
- Notifications (phase 6), saved data and logins (phase 5), and swaps. Reloading still resets.
- Taking a published period back to draft.
- Spotting one-off hours when copying. Christmas Eve's 9–1 is copied like any other day.

## Anti-goals
- Auto-fill never publishes, never moves someone already placed, and never uses someone who is off,
  lacks the role or has an overlapping shift.
- Warnings never block saving or publishing.
- An employee never sees a draft shift, in a list, a count or a calendar.

## Approaches
- **Grid on iPhone**
  - **Whole week, compact cells** (chosen): the same grid as laptop, with codes and symbols. One
    extra tap for details.
  - Scroll sideways with about three days showing: full times, but open spots can hide off-screen.
  - One day at a time: easiest to read and build, but a person's week can't be seen.
- **Storing drafts (call)**
  - **One `shifts` list; the period says draft or published:** Add, Edit, Remove and the warnings work
    unchanged. Every employee view must go through one filter.
  - A separate list of draft shifts: can't leak, but every manager tool must handle two lists.

## Data
- `periods`: `[{ start, days, status: "draft" or "published", publishedOn }]`, in date order, with
  no gaps. Sample: Dec 14 and Dec 28 published, Jan 11 a draft holding shifts 43–45.
- `templates`: `[{ id, weekdays: [1,2,3,4,5], start, end, role, usualPeople: ["Amy", null] }]`.
  One role per template, as in the spec. The length of `usualPeople` is the number of people needed.
- `scheduleSettings`: `{ periodDays: 14, releaseDaysBefore: 5, claimsNeedApproval: true }`.
- `upcomingPeriod` stops being fixed data. It becomes the first unpublished period starting after
  today, or, if there is none, the one that would come next. Due dates and confirmations keep working. **(call)**

## Periods
- Length is 1 to 8 whole weeks. A new length applies to periods started afterwards. **(call)**
- A new period starts the day after the last one ends and is always a draft.
- **Copy the last period** (the default choice): matched by week and weekday. If the new period is
  longer, the copied weeks repeat; if shorter, the extra weeks are left out.
  - It copies whoever ended up assigned. Drops, reasons and claims are cleared. Open spots stay open.
  - Shifts whose role has since been removed are left out, and the manager is told. **(call)**
  - Someone who is now off stays assigned and is flagged. Someone who no longer has the role is
    replaced by an open spot, and the manager is told. **(call)**
- **Fill from templates:** one shift per person needed, on each matching weekday. The usual person is
  filled in, under the same two rules as copying. Templates are only read here: changing one later
  doesn't change periods already started. **(call)**
- **Start empty:** no shifts.
- Shifts already on those dates are kept. **(call)**
- **Start over** (the last period only, while it's a draft): asks first, then removes the period's shifts and shows the three
  options again. **(call)**

## Who can see what
- Employees see a shift only if its date is in a published period. This covers Schedule, Available
  Shifts and its count, and the shifts shown on My Availability.
- The manager sees everything. Draft days say **Draft** on Schedule. **(call)**
- The Add shift form says when a date isn't published yet. **(call)**

## Auto-fill
- A button on draft periods only. It looks at open spots from today on.
- **Who can work a spot:** has the role, isn't unavailable then, and has no overlapping shift.
  Invited people count, and keep their Invite pending label. **(call)**
- **Who gets it:** people who prefer that time first, then whoever has the fewest hours in the period,
  then by name, so the same data always gives the same result.
- **Order:** the spot with the fewest possible people goes first, worked out again after each pick.
- A spot nobody can work stays open.
- **Review:** a message says "Filled 9 of 11 open spots", filled spots are marked in the grid, and
  **Undo auto-fill** reopens the ones that haven't been edited since. Marks go away on Undo, on
  publishing, or when that spot is edited. **(call)**

## Builder page
A fifth manager tab, **Builder**. From top to bottom: period and status, release date, action buttons
(Auto-fill, Publish), week Prev/Next, the grid, the legend.

```
Jan 11 – Jan 24 · DRAFT      Due out Wed, Jan 6
[Auto-fill open spots] [Publish…]
‹ Prev      Week 1 of 2      Next ›
          M   T   W   T   F   S   S
Open      ·   2!  ·   1!  ·   ·   1!     ← pinned with the day headers
Amy 10h   K   K✓  ✕   ·   ·   K   ·
Ben 5h    ·   ✕   C*  ·   K⚠  ·   ✓
```

- **Cells:** a role code for each shift, plus availability. On a laptop, shifts show full times and
  role names. Under each name are that person's hours in the period.
- **Codes:** the shortest start of a role name that no other role shares: K and C, or CA and CO for
  cashier and cook. They follow the Settings list. **(call)**
- **Symbols:** `✓` prefers, `✕` off all day, `◪` off part of the day, `⚠` a warning (off, or
  overlapping), `*` auto-filled, `2!` open spots, `·` nothing marked, `?` after a name for invite pending.
- **Legend** under the grid explains every role code and every symbol, on iPhone and laptop.
- **Pinned:** day headers and the Open row stay at the top while the page scrolls.
- The whole week fits at 375px without sideways scrolling. Rows are at least 44px tall; cells are
  slightly narrower than 44px, because seven columns must fit.
- **Tapping an open count** lists that day's open spots; with only one, it goes straight to the person
  list. On a laptop, each open spot is its own button.
- **Person list:** everyone with the role, sorted by the existing `sortedPeople`: preferred, no
  preference, off. Each line gives availability, hours and any overlapping shift. One tap assigns.
  Someone off can still be picked, and is then flagged.
- **Tapping a shift** opens the existing Edit panel. **Tapping any other cell** opens the existing day
  list, which has Add shift. **(call)**
- When there's no period after the last one, "Start next period" shows the three options.

## Publishing
- **Publish…** opens a checklist: open spots, people who are off or double-booked, people without the
  role, and people who haven't confirmed availability **(call)**. Tapping a spot opens it.
- The button says **Publish**, or **Publish anyway** if anything is listed. **Go back** changes nothing.
- Afterwards the period can still be edited, and changes show immediately.
- **Reminder:** from the release date until the period is published, a banner shows on every manager
  tab, e.g. "The schedule for Jan 11 – Jan 24 was due out 2 days ago", with an Open Builder button. It
  also shows if that period hasn't been started.

## Declining a claim
- Every pending claim gets a **Decline** button next to Approve, for the manager only.
- `declineClaim(shift)` clears the claim. The shift goes back to `offered` if someone is still
  assigned, or `open` if nobody is. The drop reason and who dropped it are kept.
- There's no confirmation step, and the same person may claim again. **(call)**

## Settings (inside Manage, to stay within five tabs)
- Period length, days before a period starts that the schedule comes out, and the existing
  availability settings. A note appears if the release date is before availability is due. **(call)**
- **Templates:** list, add, edit, remove. The usual-person dropdowns list only people with that role.
- **Roles:** add, rename, remove. Names can't be empty or repeated, ignoring capitals.
  - Rename updates employees, shifts and templates together.
  - Remove is refused while an employee, a template or a shift from today on uses the role, and says
    what does. The last role can't be removed. **(call)**
- **Claims need approval:** when off, a claim is confirmed immediately. Claims already waiting stay
  waiting for the manager. **(call)**

## Who writes what
At the user's request, Claude writes the click handlers and every rule except one.

**User:** `canWork(person, shift, shiftList)` in `js/shifts.js`, as a TODO with hints and tests. It returns
true if the person has the role, isn't unavailable then, and has no overlapping shift. Until it's
written, Auto-fill says so and changes nothing. Everything else works without it.

**Claude:** everything else, including `visibleShifts`, `shiftsFromTemplates`, `pickForSpot`,
`hasOverlap`, `declineClaim` and all click handlers. `claimShift` also starts refusing overlapping
claims: the spec requires it, but the code didn't check. It uses `hasOverlap`, not `canWork`, so
claiming never depends on the TODO.

## Stages (one branch, `phase-4-builder`)
1. Periods, templates, the three ways to start, and employee visibility.
2. Builder grid, person list and Auto-fill.
3. Checklist, publishing, reminder, role names, approval setting and Decline.

The app works and is tested at the end of each stage.

## Phase 6 (recorded in SPEC.md, not built now)
Publishing sends each person one notification, not one per shift. Editing a published period notifies
the affected people, and their shift shows a "Changed" label.

## Left to the builder
File split for Claude's new rules and page code, exact wording and colors, and test fixtures. Existing
tests must keep passing; only tests labeled as waiting for a TODO may fail.
