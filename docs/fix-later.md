# Fix later

Do these in order, one section at a time, committing after each. Don't change my rule functions.

## Bugs first
- [x] **Open shifts can't be edited in Week.** Tapping an open shift opens only "Fill open spot".
      Add the same Edit controls the filled-shift panel has (date, time, role, Remove with Undo),
      below the suggested people. Editing a claimed shift keeps the clash rule.
- [x] **Session switch:** signing in as another user in a second normal tab silently switched the
      manager tab's session, so saves failed with "Only the manager can do this" while the page still
      showed the manager. In js/auth.js, onAuthStateChange only handles SIGNED_OUT. If the signed-in
      user id changes, reload the page (openFreshPage).

## Sign-in screens (Forgot password, Sign in, Set password)
- [x] **The app shows under the sign-in card.** The nav bar and "My schedule" appear below the
      Forgot password form. While signed out, show ONLY the sign-in screens: hide the app's header,
      nav and pages until someone is signed in (or chooses demo mode).
- [x] **The card fills the whole width on laptop.** Center it, max-width about 420px, with page
      margins around it (16px on phone).
- [x] **The input and button touch.** Use the form spacing from DESIGN.md: 6px label to input,
      16px between groups, so the button sits 16px below the input.
- [x] "ORIENTAL CAFE · TEST DATA" header: give it the same padding as the app header instead of
      sitting at the very edge.
- [ ] Check every sign-in screen (Sign in, Forgot password, Set password from invite, New password
      from the email link, Try the demo) at 375px and 1280px. (Victoria, in the browser: see the checklist.)

## Manager first-run setup ("When is the cafe open?")
- [x] Label: remove "(a Monday)". It should just read "When does your first schedule start?"
      Periods are still whole weeks (Mon–Sun), so if the manager picks another day, use the Monday
      of that week and show it under the field: "Starts Mon, Dec 28".
- [x] Add a "Copy to all days" button next to Monday's times (or "Same hours every day"), so the
      manager doesn't type 7 rows. Each day can still be changed or marked Closed after.

## Availability List cards (redesign)
Each card, top to bottom, to the right of the weekday/date column:

    Sat   [✕ Can't work]  Until 3 PM, after 5 PM
     2    [✓ Prefer]      3–5 PM
          ████████████░░░░░████████   <- the day bar (red / blue / green pieces)
          Repeats every Saturday · Late

- [x] **One row per type, not per piece.** A colored tag with words ("✕ Can't work" light red
      #FDF3F1/#B5443A, "✓ Prefer" light blue #EEF4FA/#2F6FA3), then that type's times joined
      with ", ". Can't work row first, then Prefer. No " · " chains of pieces.
- [x] **Show times inside cafe hours only.** Clip every piece to that day's bar (dayBarSpan), so
      nobody sees "12 AM" or "11:59 PM". A piece that starts at the bar's start reads
      "Until 3 PM"; one that ends at the bar's end reads "After 5 PM"; one that covers the whole
      bar reads "All day". A piece entirely outside the hours isn't listed.
- [x] **Short time format:** drop ":00" ("3 PM", not "3:00 PM"), share AM/PM when both match
      ("3–5 PM", "11 AM–2:30 PM"), en dash with no spaces.
- [x] **Add the day bar** under the rows (same pieces as Month, including your green shift).
- [x] **One quiet meta line** at the bottom in muted 13px text: "Repeats every Saturday" if it
      comes from a weekly entry, and "Late" if it was added after the due date, joined with " · ".
      Remove the Late pill; keep "Late" in the manager's views where it matters.
- [x] **Times in the form snap to 15 minutes** (step="900"). Default From/To to the cafe's opening
      and closing time for that day, never the current time (that's how "2:04 PM" happened).
- [x] Same summary rules on the opened day view and in Month's day card.

## Manager week grid
- [x] **Availability text overflows the cells** (Saturday shows "✕ before Class, ✕ … PM · Prefers"
      cut off). In a grid cell show only a short summary using the same rules as the availability
      cards: "✕ Until 3 PM", "✕ All day", "✓ 3–5 PM", at most two lines, no notes. The full detail
      and notes go in the side panel when tapped.
- [x] **A claimed shift looks like any open shift** with a wall of orange text ("1! Kitchen · Open ·
      claimed by Test Amy"). Give it its own look: the time, then a "Claim · Test Amy" tag in gold
      (#F7EEDB / #7A5C14), so the manager can spot what needs approving. Add it to the legend.
- [x] Use the short time format everywhere in the grid and panels ("3–5 PM", "8:30 AM–2 PM").

## Final check
- [ ] Run every test file; all must pass.
- [ ] List what I should check in the browser (I'll do it myself; don't open the browser).
