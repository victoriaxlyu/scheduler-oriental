# Availability: trim, merge and preview: Design

## Context
Today, marking a time that clashes with an entry of the other type is refused: "already marked preferred. Remove that first." The employee has to fix it by hand. After this change the newest entry wins. The app trims, splits or merges older entries, shows every change first, and saves only after the employee confirms.

**Goal:** Saving availability resolves clashes itself, after a preview the employee confirms.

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
