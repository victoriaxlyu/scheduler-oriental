// The two pages employees use most, written by Claude: My schedule and Open shifts.
// Like js/builder.js, it uses helpers from js/app.js, which is fine: these functions only run
// later, once every file has loaded. The rules (nextShiftFor, openShiftsFor) are in js/schedule.js.

// ===== State: what My schedule is showing =====

let scheduleScope = "mine";  // "mine" is My schedule, "everyone" is the whole team's shifts
let mySelectedDate = null;   // a day in the week or month being shown, or null to pick for you
let myShiftsView = "week";   // phone only: "week" or "month"

// The time now, like "14:05", in the same shape as shift times.
function nowTimeText() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function myNextShift() {
  return nextShiftFor(currentUser, shiftsForViewer(), todayText(), nowTimeText());
}

// The day My schedule is on: the one they moved to, or their next shift if it's this week, or today.
function shownDate() {
  if (mySelectedDate !== null) {
    return mySelectedDate;
  }
  const next = myNextShift();
  const sunday = toDateText(addDays(startOfWeek(new Date()), 6));
  return next && next.date <= sunday ? next.date : todayText();
}

// ===== My schedule =====

// Phone: the week strip, next shift, this week's list, then open shifts.
// Laptop: seven day columns, with the rest in a sidebar.
function renderMySchedule() {
  const page = document.getElementById("my-schedule");
  const monday = startOfWeek(parseDate(shownDate()));
  const week = [];
  for (let i = 0; i < 7; i++) {
    const date = toDateText(addDays(monday, i));
    week.push({ date, shifts: myShiftsOn(date) });
  }

  if (isLaptop) {
    const main = make("div", "my-week");
    const head = weekHead(monday);
    main.append(head, weekColumns(week), shiftLegend(week.flatMap((day) => day.shifts)),
      make("p", "page-help", weekTotalText(week)));
    const side = make("aside", "my-side");
    side.append(nextShiftCard(), openShiftsCard());
    if (hasScheduleDates()) {
      side.append(availabilityCard());
    }
    page.replaceChildren(main, side);
  } else if (myShiftsView === "month") {
    page.replaceChildren(myViewToggle(), ...myMonth());
  } else {
    page.replaceChildren(myViewToggle(), weekHead(monday), weekStrip(week),
      shiftLegend(week.flatMap((day) => day.shifts), { youWork: true }), nextShiftCard(),
      make("h2", "section-label", isThisWeek(monday) ? "This week" : `Week of ${shortDate(monday)}`),
      weekList(week), openShiftsLink());
  }
}

// The colors this view uses, and nothing else. Returns an empty line if there's nothing to explain.
function shiftLegend(shown, options) {
  const legend = make("div", "legend");
  fillShiftLegend(legend, shown, options);
  return legend;
}

// options.extra: more items, as [class, meaning, symbol]. options.youWork: the gold dot of the week strip. options.dots: a month's dots, where a shift that
// needs someone shows orange instead of its role's color.
function fillShiftLegend(legend, shown, { youWork = false, dots = false, extra = [] } = {}) {
  const colored = dots ? shown.filter((s) => !needsCover(s)) : shown;
  const items = roles
    .filter((role) => colored.some((s) => s.role === role))
    .map((role) => [`legend-dot ${roleClass(role)}`, capitalize(role)]);
  const needs = ["offered", "open"].filter((status) => shown.some((s) => s.status === status));
  if (needs.length > 0) {
    items.push(["legend-dot dot-need", needs.map((status) => STATUS_LABELS[status]).join(" / ")]);
  }
  if (youWork && shown.length > 0) {
    items.push(["work-dot", "You work"]);
  }
  legend.replaceChildren(...[...items, ...extra].map(([mark, words, symbol = ""]) => {
    const item = make("span", "legend-item");
    item.append(make("span", mark, symbol), ` ${words}`);
    return item;
  }));
}

function myViewToggle() {
  const toggle = make("div", "segmented segmented-wide");
  toggle.setAttribute("role", "group");
  toggle.setAttribute("aria-label", "My shifts view");
  for (const [view, words] of [["week", "Week"], ["month", "Month"]]) {
    const button = make("button", "", words);
    button.type = "button";
    button.setAttribute("aria-pressed", view === myShiftsView);
    button.addEventListener("click", () => {
      myShiftsView = view;
      render();
      focusOn('#my-schedule .segmented [aria-pressed="true"]');
    });
    toggle.appendChild(button);
  }
  return toggle;
}

// A month of your shifts, a dot for each. Returns the pieces to put on the page.
function myMonth() {
  const shown = parseDate(shownDate());
  const head = periodHead(shown.toLocaleDateString("en-US", { month: "long", year: "numeric" }), "month", (step) => {
    mySelectedDate = toDateText(new Date(shown.getFullYear(), shown.getMonth() + step, 1));
  });
  const grid = make("div", "month-grid card");
  for (const name of WEEKDAY_NAMES) {
    grid.appendChild(make("div", "month-weekday", name[0]));
  }
  const inGrid = [];
  for (const date of monthGridDates(shown)) {
    const dayShifts = myShiftsOn(toDateText(date));
    inGrid.push(...dayShifts);
    grid.appendChild(myMonthCell(date, shown.getMonth(), dayShifts));
  }
  return [head, grid, shiftLegend(inGrid, { dots: true })];
}

// Tapping a day shows its week.
function myMonthCell(date, month, dayShifts) {
  const dateText = toDateText(date);
  const cell = make("button", "month-day");
  cell.type = "button";
  if (date.getMonth() !== month) cell.classList.add("other-month");
  if (dateText === todayText()) cell.classList.add("is-today");
  const times = dayShifts.map((s) => `${s.role} ${timeRangeText(s.start, s.end)}`).join(", ");
  cell.setAttribute("aria-label", `${formatDay(date)}: ${times || "you don't work"}`);
  const dots = make("span", "dots");
  for (const shift of dayShifts) {
    dots.appendChild(make("span", `dot status-${shift.status} ${roleClass(shift.role)}`));
  }
  cell.append(make("span", "day-number", date.getDate()), dots);
  cell.addEventListener("click", () => handleMonthDayClick(dateText));
  return cell;
}

function isThisWeek(monday) {
  return toDateText(monday) === toDateText(startOfWeek(new Date()));
}

// "‹ Dec 21 – 27 ›"
function weekHead(monday) {
  return periodHead(dateRangeText(monday, addDays(monday, 6)), "week", (step) => {
    mySelectedDate = toDateText(addDays(parseDate(shownDate()), 7 * step));
  });
}

// Arrows around the dates, for a week or a month. move(-1 or 1) changes what's shown.
function periodHead(words, unit, move) {
  const head = make("div", "week-head");
  const arrow = (text, label, step) => {
    const button = make("button", "icon-btn", text);
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => {
      move(step);
      render();
      focusOn(`.week-head [aria-label="${label}"]`); // js/app.js
    });
    return button;
  };
  const today = make("button", "", "Today");
  today.type = "button";
  today.addEventListener("click", () => {
    mySelectedDate = todayText();
    render();
    focusOn(".week-head button:last-child");
  });
  head.append(arrow("‹", `Previous ${unit}`, -1), make("span", "range-label", words), arrow("›", `Next ${unit}`, 1), today);
  return head;
}

// M T W T F S S with a dot under days you work. Only for reading: every shift is listed below.
function weekStrip(week) {
  const strip = make("div", "week-strip");
  for (const { date, shifts: dayShifts } of week) {
    const cell = make("div", "strip-day");
    cell.setAttribute("role", "img"); // read as one thing, by its label
    cell.setAttribute("aria-label", `${dayText(date)}${dayShifts.length > 0 ? ", you work" : ""}`);
    if (date === todayText()) {
      cell.classList.add("is-today");
    }
    const day = parseDate(date);
    cell.append(make("span", "strip-weekday", day.toLocaleDateString("en-US", { weekday: "narrow" })),
      make("span", "strip-number", day.getDate()));
    if (dayShifts.length > 0) {
      cell.appendChild(make("span", "work-dot"));
    }
    strip.appendChild(cell);
  }
  return strip;
}

// From Month: shows that day's week, and brings its shift into view if there is one.
function handleMonthDayClick(date) {
  mySelectedDate = date;
  myShiftsView = "week";
  render();
  focusOn('#my-schedule .segmented [aria-pressed="true"]');
  const row = document.querySelector(`#my-schedule [data-date="${date}"]`);
  if (row) {
    row.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

// "today", "tomorrow" or "in 3 days"
function whenText(dateText) {
  const days = Math.round((parseDate(dateText) - parseDate(todayText())) / 86400000); // ms in a day
  if (days === 0) return "today";
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

// "5 hours", "4.5 hours"
function shiftHoursText(shift) {
  const hours = Math.round((hoursFromTime(shift.end) - hoursFromTime(shift.start)) * 10) / 10;
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

function nextShiftCard() {
  const card = make("section", "card next-shift");
  const shift = myNextShift();
  if (shift === null) {
    card.append(make("h2", "section-label", "Next shift"), make("p", "empty", "No upcoming shifts."));
    return card;
  }
  const head = make("div", "card-head");
  head.append(make("h2", "section-label", `Next shift · ${whenText(shift.date)}`), roleChip(shift.role));
  card.append(head, make("div", "big-time", `${formatTime(shift.start)} – ${formatTime(shift.end)}`),
    make("div", "muted", `${dayText(shift.date)} · ${shiftHoursText(shift)}`));
  addShiftState(card, shift);
  addMyShiftButtons(card, shift);
  return card;
}

// "Needs cover" or "Pending approval", for a shift of yours that isn't simply scheduled.
function addShiftState(parent, shift) {
  if (shift.status === "offered") {
    const line = make("div", "tag-line");
    line.append(make("span", "tag tag-need", "Needs cover"), make("span", "muted", "Still your shift"));
    parent.appendChild(line);
  } else if (shift.status === "pending") {
    const line = make("div", "tag-line");
    line.append(make("span", "tag tag-pending", "Pending approval"), make("span", "muted", `${shift.claimedBy} asked to take it`));
    parent.appendChild(line);
  }
}

// Drop shift or Cancel drop, whichever fits. Returns false if there's nothing to do.
function addMyShiftButtons(parent, shift) {
  const actions = make("div", "card-actions");
  if (shift.status === "scheduled" && shift.date >= todayText()) {
    addButton(actions, "Drop shift", () => openDropPanel(shift.id), false);
  } else if (needsCover(shift) && shift.droppedBy === currentUser) {
    addButton(actions, "Cancel drop", () => handleCancelDropClick(shift.id), false);
  } else {
    return false;
  }
  parent.appendChild(actions);
  return true;
}

// One row per shift this week. Tapping a row opens it to show its buttons.
function weekList(week) {
  const list = make("div", "week-list");
  for (const { date, shifts: dayShifts } of week) {
    for (const shift of dayShifts) {
      const summary = make("summary", "week-row");
      const words = make("span", "week-row-words");
      words.append(make("span", "row-time", `${formatTime(shift.start)} – ${formatTime(shift.end)}`), roleChip(shift.role));
      addShiftState(words, shift);
      const block = dateBlock(date);
      if (date === todayText()) {
        block.firstChild.textContent = "Today";
      }
      summary.append(block, words, make("span", "chevron", "›"));
      const row = make("details", "card week-item");
      row.dataset.date = date; // so tapping a day in Month can find it
      row.appendChild(summary);
      if (!addMyShiftButtons(row, shift)) {
        row.appendChild(make("p", "muted", shift.date < todayText() ? "This shift is over." : "Nothing to change right now."));
      }
      list.appendChild(row);
    }
  }
  if (list.children.length === 0) {
    list.appendChild(make("p", "empty", "You don't work this week."));
  }
  return list;
}

// "Tue" over a big "12".
function dateBlock(dateText) {
  const block = make("span", "date-block");
  const day = parseDate(dateText);
  if (dateText === todayText()) {
    block.classList.add("is-today");
  }
  block.append(make("span", "date-block-weekday", day.toLocaleDateString("en-US", { weekday: "short" })),
    make("span", "date-block-number", day.getDate()));
  return block;
}

// Laptop: a column per day. Clicking a shift opens it to show its buttons.
function weekColumns(week) {
  const grid = make("div", "my-week-grid");
  for (const { date, shifts: dayShifts } of week) {
    const column = make("section", "card my-day");
    if (date === todayText()) {
      column.classList.add("is-today");
    }
    column.appendChild(dateBlock(date));
    for (const shift of dayShifts) {
      const block = make("details", `shift-block ${roleClass(shift.role)}`);
      const summary = make("summary", "");
      summary.append(make("span", "shift-block-time", plainTimeRange(shift.start, shift.end)), make("span", "shift-block-role role", shift.role));
      if (shift.status !== "scheduled") {
        summary.appendChild(make("span", shift.status === "offered" ? "tag tag-need" : "tag tag-pending", STATUS_LABELS[shift.status]));
      }
      block.appendChild(summary);
      addMyShiftButtons(block, shift);
      column.appendChild(block);
    }
    grid.appendChild(column);
  }
  return grid;
}

// "15 hours this week · 3 shifts"
function weekTotalText(week) {
  const mine = week.flatMap((day) => day.shifts); // flatMap: one list instead of a list per day
  let hours = 0;
  for (const shift of mine) {
    hours += hoursFromTime(shift.end) - hoursFromTime(shift.start);
  }
  return `${Math.round(hours * 10) / 10} hours this week · ${countText(mine.length, "shift")}`;
}

// ----- Open shifts and availability, next to the week -----

// The ones this person could claim right now.
function claimableShifts() {
  return openShiftsFor(currentEmployee(), shiftsForViewer(), todayText()).filter((row) => row.reason === null);
}

function goToTab(tab) {
  currentTab = tab;
  render();
  window.scrollTo(0, 0);
}

// Phone: one line that leads to Open shifts.
function openShiftsLink() {
  const count = claimableShifts().length;
  const link = make("button", "card open-link");
  link.type = "button";
  const words = make("span", "open-link-words");
  words.append(make("strong", "", "Open shifts you can pick up"),
    make("span", "muted", currentEmployee().roles.map(capitalize).join(", ")));
  link.append(make("span", count > 0 ? "count-badge" : "count-badge is-zero", count), words, make("span", "link-text", "View"));
  link.addEventListener("click", () => goToTab("open-shifts"));
  return link;
}

// Laptop: up to three open shifts, each with Claim.
function openShiftsCard() {
  const card = make("section", "card");
  const head = make("div", "card-head");
  head.appendChild(make("h2", "card-title", "Open shifts for you"));
  addLinkButton(head, "See all", () => goToTab("open-shifts"));
  card.appendChild(head);
  const rows = claimableShifts();
  if (rows.length === 0) {
    card.appendChild(make("p", "empty", "Nothing to pick up right now."));
  }
  for (const { shift } of rows.slice(0, 3)) {
    const row = make("div", "side-row");
    const words = make("div", "side-row-words");
    const role = make("span", "role", shift.role);
    const detail = make("div", "muted");
    detail.append(role, ` · ${openReasonText(shift)}`);
    words.append(make("strong", "", `${headingDay(shift.date)} · ${timeRangeText(shift.start, shift.end)}`), detail);
    row.appendChild(words);
    addButton(row, "Claim", () => handleClaimClick(shift.id), true);
    card.appendChild(row);
  }
  return card;
}

function availabilityCard() {
  const isConfirmed = confirmationStatus(currentEmployee(), upcomingPeriod) !== "missing";
  const card = make("section", "card side-row");
  const mark = make("span", isConfirmed ? "round-mark is-done" : "round-mark", isConfirmed ? "✓" : "!");
  mark.setAttribute("aria-hidden", "true");
  const words = make("div", "side-row-words");
  const due = shortDate(parseDate(availabilityDueDate(upcomingPeriod, availabilitySettings)));
  words.append(make("strong", "", isConfirmed ? "Availability confirmed" : "Confirm your availability"),
    make("div", "muted", isConfirmed ? periodRangeText(upcomingPeriod) : `${periodRangeText(upcomingPeriod)} · due ${due}`));
  card.append(mark, words);
  addLinkButton(card, isConfirmed ? "Edit" : "Review", () => goToTab("my-availability"));
  return card;
}

// ===== Open shifts =====

// Dropped by someone who may be named, or just an open spot. droppedByFor hides sick calls.
function openReasonText(shift) {
  const name = droppedByFor(shift, viewerName());
  return name && shift.status === "offered" ? `Dropped by ${name}` : "Open spot";
}

function renderOpenShifts() {
  const page = document.getElementById("open-shifts-list");
  page.replaceChildren();
  const rows = openShiftsFor(currentEmployee(), shiftsForViewer(), todayText());
  if (rows.length === 0) {
    page.appendChild(make("p", "empty", "No open shifts for you right now."));
  } else {
    const cantWork = rows.some((row) => row.reason === "unavailable");
    page.appendChild(shiftLegend(rows.map((row) => row.shift),
      { extra: cantWork ? [["legend-code block-off", "Can't work then", "✕"]] : [] }));
  }
  for (const { shift, reason } of rows) {
    page.appendChild(openShiftCard(shift, reason));
  }

  // Your own claims and drops. Only from today on: older ones are over.
  const coming = sortByDateAndTime(shiftsForViewer().filter((s) => s.date >= todayText()));
  addMyRows(page, "Waiting for approval", coming.filter((s) => s.status === "pending" && s.claimedBy === currentUser),
    () => "You asked to take it");
  addMyRows(page, "Your drops", coming.filter((s) => s.droppedBy === currentUser && s.status !== "scheduled" && s.claimedBy !== currentUser),
    (s) => {
      if (s.status === "pending") return `${s.claimedBy} asked to take it`;
      return s.status === "offered" ? "Waiting for cover · still your shift" : "Waiting for cover";
    });
}

function openShiftCard(shift, reason) {
  const card = make("section", "card open-card");
  const head = make("div", "card-head");
  const when = make("div", "");
  when.append(make("div", "card-date", headingDay(shift.date)), make("div", "card-time", `${formatTime(shift.start)} – ${formatTime(shift.end)}`));
  head.append(when, roleChip(shift.role));

  const line = make("div", "tag-line");
  if (shift.status === "offered") {
    line.append(make("span", "tag tag-need", "Needs cover"), make("span", "muted", openReasonText(shift)));
  } else {
    line.appendChild(make("span", "tag tag-open", "Open spot"));
    // The same shift can need several people: say how many it has.
    const group = groupShifts(shiftsForViewer().filter((s) =>
      s.date === shift.date && s.start === shift.start && s.end === shift.end && s.role === shift.role))[0];
    if (group.shifts.length > 1) {
      line.appendChild(make("span", "muted", filledText(group)));
    }
  }
  card.append(head, line);

  if (reason === null) {
    const actions = make("div", "card-actions");
    addButton(actions, "Claim shift", () => handleClaimClick(shift.id), true);
    card.appendChild(actions);
  } else {
    card.appendChild(make("p", reason === "unavailable" ? "cant-claim is-off" : "cant-claim", reason === "unavailable" ? "✕ You marked this time unavailable" : "You already work at that time"));
  }
  return card;
}

// A section with one small card per shift, or nothing if there are none.
function addMyRows(page, title, list, describe) {
  if (list.length === 0) {
    return;
  }
  page.appendChild(make("h2", "section-label", title));
  for (const shift of list) {
    const card = make("section", "card side-row");
    const words = make("div", "side-row-words");
    words.append(make("strong", "", `${headingDay(shift.date)} · ${timeRangeText(shift.start, shift.end)}`),
      make("div", "note-text", describe(shift)));
    card.appendChild(words);
    if (needsCover(shift)) {
      addButton(card, "Cancel drop", () => handleCancelDropClick(shift.id), false);
    }
    page.appendChild(card);
  }
}

// ===== Set up the controls once (called from setUp in js/app.js) =====

function setUpMyPages() {
  for (const button of document.querySelectorAll("[data-scope]")) {
    button.addEventListener("click", () => {
      scheduleScope = button.dataset.scope;
      scrollListToFocus = true;
      render();
    });
  }
}
