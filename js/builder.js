// The Builder page and the schedule settings, written by Claude.
// It loads before js/app.js, which draws the whole page as soon as it loads. The functions here
// use helpers from js/app.js, which is fine: they only run later, once every file has loaded.
// The click handlers are at the bottom of js/app.js, with the others.

// ===== State: what the Builder is showing =====

let builderPeriodStart = null;   // the start date of the period on screen, or null to pick for you
let builderWeek = 0;             // which week of the period: 0 is the first
let isHoursFormTouched = false;  // has the manager typed in the Opening hours card without saving?
let isStartPanelOpen = false;    // are the three ways to start a period showing?
let autoFilled = [];             // the spots Auto-fill filled last time (from autoFill), for the * and Undo
let spotDate = null;             // the spot panel: the day its open spots are listed for, or null
let roleBeingRenamed = null;     // the role whose name is being edited in Settings, or null
let templateIdBeingEdited = null; // which template the template panel is open for (null for a new one)

// The period on screen. If none was picked: the first draft, or the last period.
function builderPeriod() {
  return periods.find((p) => p.start === builderPeriodStart) ||
    periods.find((p) => p.status === "draft") ||
    periods[periods.length - 1];
}

// Goes to a period (and its first week).
function showBuilderPeriod(start) {
  builderPeriodStart = start;
  builderWeek = 0;
  isStartPanelOpen = false;
}

// ===== Words =====

// "Jan 11 – Jan 24"
function shortPeriodText(period) {
  return `${shortDate(parseDate(period.start))} – ${shortDate(parseDate(periodEndDate(period)))}`;
}

// "1 spot", "3 spots"
function countText(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// What to tell the manager after starting a period. result is what startPeriod returned.
function startedText(result) {
  const lines = [`Started ${shortPeriodText(result.period)} with ${countText(shiftsInPeriod(shifts, result.period).length, "shift")}. It's a draft: employees can't see it yet.`];
  // Count the spots each person lost, e.g. { "Amy no longer works kitchen": 3 }
  const counts = {};
  for (const { name, role } of result.lostRole) {
    const words = `${name} no longer works ${role}`;
    counts[words] = (counts[words] || 0) + 1;
  }
  for (const words of Object.keys(counts)) {
    lines.push(`${words}, so ${countText(counts[words], "spot")} ${counts[words] === 1 ? "is" : "are"} open.`);
  }
  for (const role of result.missingRoles) {
    lines.push(`Shifts for ${role} were left out, because that role was removed.`);
  }
  return lines.join("\n");
}

function showBuilderMessage(text) {
  const message = document.getElementById("builder-message");
  message.textContent = text;
  message.hidden = false;
  document.getElementById("builder-error").hidden = true;
}

function showBuilderError(text) {
  const error = document.getElementById("builder-error");
  error.textContent = text;
  error.hidden = false;
  document.getElementById("builder-message").hidden = true;
}

function hideBuilderMessages() {
  document.getElementById("builder-message").hidden = true;
  document.getElementById("builder-error").hidden = true;
}

// ===== Drawing the page =====

function renderBuilder() {
  const period = builderPeriod();
  document.getElementById("builder-start-next").textContent = period ? "Start next period" : "Start the first period";
  if (!period) {
    renderEmptyBuilder();
    return;
  }
  document.getElementById("add-shift-btn").hidden = false;
  document.getElementById("builder-legend").hidden = false;
  const isDraft = period.status === "draft";
  // Going to another period, or a shorter one, could leave builderWeek past the end.
  builderWeek = Math.min(builderWeek, period.days / 7 - 1);

  for (const button of document.querySelectorAll("[data-manager-view]")) {
    button.setAttribute("aria-pressed", button.dataset.managerView === managerView);
  }
  document.getElementById("manager-week-view").hidden = managerView !== "week";
  document.getElementById("manager-availability-view").hidden = managerView !== "availability";
  // Team Availability has its own arrows and filters, so the toolbar keeps just the toggle.
  document.getElementById("builder-nav").hidden = managerView === "availability";
  // Under the grid: Week has every button, Availability none.
  const isWeek = managerView === "week";
  document.getElementById("builder-footer").hidden = managerView === "availability";

  document.getElementById("builder-today").disabled = periodForDate(periods, todayText()) === null;

  const status = document.getElementById("builder-status");
  status.hidden = managerView !== "week";
  status.className = isDraft ? "pill pill-draft" : "pill pill-done";
  status.replaceChildren(isDraft ? "Draft" : "Published");
  if (isDraft) {
    status.appendChild(make("span", "laptop-only", " · not visible to staff"));
  }
  document.getElementById("builder-status-note").hidden = !isWeek;
  document.getElementById("builder-status-note").textContent = isDraft
    ? `Due out ${dayText(releaseDate(period, scheduleSettings))}`
    : `Employees have been able to see it since ${dayText(period.publishedOn)}`;

  const isLast = period === periods[periods.length - 1];
  document.getElementById("builder-start-over").hidden = !isWeek || !isDraft || !isLast;
  document.getElementById("builder-start-next").hidden = !isWeek || isStartPanelOpen;
  // Auto-fill is for drafts only: in a published period, employees would see its picks at once.
  document.getElementById("builder-auto-fill").hidden = !isWeek || !isDraft || isStartPanelOpen;
  document.getElementById("builder-publish").hidden = !isWeek || !isDraft || isStartPanelOpen;
  document.getElementById("builder-undo-fill").hidden =
    !isWeek || !isDraft || !shiftsInPeriod(shifts, period).some(isAutoFilled);
  if (!isWeek) {
    hideBuilderMessages();
  }
  renderStartPanel();

  const monday = parseDate(builderDates()[0]);
  document.getElementById("builder-week").textContent = dateRangeText(monday, addDays(monday, 6));
  document.getElementById("builder-prev").disabled = period === periods[0] && builderWeek === 0;
  document.getElementById("builder-next").disabled = isLast && builderWeek === period.days / 7 - 1;
  renderGrid(period);
  renderBuilderLegend();
  if (document.getElementById("publish-dialog").open) {
    renderChecklist(); // a spot may have just been fixed on top of the checklist
  }
}

// A new cafe has no periods, so there's no week to draw: only a way to start the first one.
function renderEmptyBuilder() {
  const isWeek = managerView === "week";
  for (const button of document.querySelectorAll("[data-manager-view]")) {
    button.setAttribute("aria-pressed", button.dataset.managerView === managerView);
  }
  document.getElementById("manager-week-view").hidden = !isWeek;
  document.getElementById("manager-availability-view").hidden = isWeek;
  document.getElementById("builder-footer").hidden = !isWeek;
  for (const id of ["builder-nav", "builder-status", "builder-status-note", "builder-legend", "add-shift-btn",
    "builder-publish", "builder-auto-fill", "builder-undo-fill", "builder-start-over"]) {
    document.getElementById(id).hidden = true;
  }
  document.getElementById("builder-start-next").hidden = isStartPanelOpen;
  document.getElementById("builder-grid").replaceChildren(
    make("p", "empty builder-empty", "No schedule yet. Add your staff first, then start your first period."));
  renderStartPanel();
}

// The seven dates of the week on screen.
function builderDates() {
  return periodDates(builderPeriod()).slice(builderWeek * 7, builderWeek * 7 + 7);
}

// Moves one week, into the next or previous period when this one runs out. step is 1 or -1.
function stepBuilderWeek(step) {
  const period = builderPeriod();
  const week = builderWeek + step;
  if (week >= 0 && week < period.days / 7) {
    builderWeek = week;
    return;
  }
  const neighbor = periods[periods.indexOf(period) + step];
  if (neighbor) {
    showBuilderPeriod(neighbor.start);
    builderWeek = step > 0 ? 0 : neighbor.days / 7 - 1; // coming from the right, start at its last week
  }
}

// The toolbar's arrows: a week at a time.
function handleBuilderStepClick(step) {
  stepBuilderWeek(step);
  hideBuilderMessages();
  render();
}

// Goes to the week today is in. The button is off if no period has today.
function handleBuilderTodayClick() {
  const period = periodForDate(periods, todayText());
  showBuilderPeriod(period.start);
  builderWeek = Math.floor(periodDates(period).indexOf(todayText()) / 7);
  hideBuilderMessages();
  render();
}

function handleManagerViewClick(view) {
  managerView = view;
  render();
}

// "+ Add shift" starts on today if it's on screen, or else the first day that is.
function handleToolbarAddClick() {
  const today = todayText();
  const dates = builderDates();
  openAddShiftForm(dates.includes(today) ? today : dates[0]);
}

// ===== Publishing =====

// Shown on every manager tab, from the release date until the schedule is out.
function renderPublishReminder() {
  const reminder = isManager() ? publishReminder(periods, scheduleSettings, todayText()) : null;
  document.getElementById("publish-reminder").hidden = reminder === null;
  if (reminder === null) {
    return;
  }
  const { period, daysLate, started } = reminder;
  const when = daysLate === 0 ? "is due out today" : `was due out ${countText(daysLate, "day")} ago`;
  document.getElementById("publish-reminder-text").textContent =
    `The schedule for ${shortPeriodText(period)} ${when}.${started ? "" : " It hasn't been started yet."}`;
}

// The reminder's button: goes to the period that's due, or to the ways to start it.
function openDuePeriod() {
  const reminder = publishReminder(periods, scheduleSettings, todayText());
  currentTab = "schedule";
  managerView = "week";
  if (reminder.started) {
    showBuilderPeriod(reminder.period.start);
    render();
    window.scrollTo(0, 0);
  } else {
    openStartPanel(); // this also calls render(), and scrolls to the choices
  }
}

function openPublishPanel() {
  document.getElementById("publish-error").hidden = true;
  renderChecklist();
  document.getElementById("publish-dialog").showModal();
}

function closePublishPanel() {
  document.getElementById("publish-dialog").close();
}

function showPublishError(message) {
  const error = document.getElementById("publish-error");
  error.textContent = message;
  error.hidden = false;
}

function renderChecklist() {
  const period = builderPeriod();
  const { openSpots, problems, unconfirmed } = publishChecklist(period, shifts, availabilityStaff());
  document.getElementById("publish-title").textContent = `Publish ${shortPeriodText(period)}?`;
  const box = document.getElementById("publish-checklist");
  box.innerHTML = "";

  if (openSpots.length > 0) {
    const list = addChecklistGroup(box, countText(openSpots.length, "open spot"));
    for (const group of groupShifts(openSpots)) {
      const first = group.shifts[0];
      const count = group.shifts.length > 1 ? ` (${group.shifts.length} spots)` : "";
      addChecklistButton(list, `${dayText(first.date)}: ${spotText(first)}${count}`, () => openPersonList(spotToFill(group).id));
    }
  }
  if (problems.length > 0) {
    const list = addChecklistGroup(box, countText(problems.length, "warning"));
    for (const { shift, text } of problems) {
      addChecklistButton(list, `${MARKS.problem} ${dayText(shift.date)}, ${spotText(shift)}: ${friendlyWarning(text)}`,
        () => openEditShiftForm(shift.id));
    }
  }
  if (unconfirmed.length > 0) {
    const list = addChecklistGroup(box, "Availability not confirmed");
    const item = document.createElement("li");
    item.textContent = unconfirmed.join(", ");
    list.appendChild(item);
  }

  const isClean = openSpots.length + problems.length + unconfirmed.length === 0;
  document.getElementById("publish-message").textContent =
    `${isClean ? "Everything is filled and nothing looks wrong. " : ""}Employees will see this schedule right away. You can still edit it afterwards.`;
  document.getElementById("publish-confirm").textContent = isClean ? "Publish" : "Publish anyway";
}

function addChecklistGroup(box, title) {
  const heading = document.createElement("h3");
  heading.className = "checklist-heading";
  heading.textContent = title;
  const list = document.createElement("ul");
  list.className = "checklist";
  box.append(heading, list);
  return list;
}

function addChecklistButton(list, text, onClick) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "spot-choice";
  button.textContent = text;
  button.addEventListener("click", onClick);
  item.appendChild(button);
  list.appendChild(item);
}

// ===== The grid =====
// One week: the Open row, then one row per person. It's a real <table>, so screen readers can say
// which person and day a cell is for. Phones show codes; laptops show times (see css/styles.css).

const MARKS = {
  preferred: "✓",
  off: "✕",
  auto: "*",
  problem: "⚠\uFE0E", // \uFE0E asks for the plain symbol instead of the colored emoji
};

function renderGrid(period) {
  const dates = builderDates();
  // People who've left only get a row in weeks where they worked.
  const leftButWorked = employees.filter((e) =>
    e.status === "inactive" && shifts.some((s) => s.assignedTo === e.name && dates.includes(s.date)));
  const staff = [...availabilityStaff(), ...leftButWorked];
  const table = make("table", period.status === "draft" ? "builder-table is-draft" : "builder-table");
  const addDayClass = (cell, date) => {
    if (date === todayText()) {
      cell.classList.add("is-today");
    }
    return cell;
  };

  const head = document.createElement("thead");
  const dayRow = make("tr", "builder-days");
  const corner = headerCell("", "col");
  corner.appendChild(make("span", "laptop-only", countText(availabilityStaff().length, "employee")));
  corner.setAttribute("aria-label", "Person");
  dayRow.appendChild(corner);
  for (const date of dates) {
    const cell = addDayClass(headerCell("", "col"), date);
    const day = parseDate(date);
    cell.append(make("span", "builder-weekday laptop-only", day.toLocaleDateString("en-US", { weekday: "short" })),
      make("span", "builder-weekday phone-only", day.toLocaleDateString("en-US", { weekday: "narrow" })),
      make("span", "builder-date", day.getDate()));
    cell.setAttribute("aria-label", dayText(date));
    dayRow.appendChild(cell);
  }
  const openRow = make("tr", "builder-open");
  const openCount = dates.reduce((sum, date) => sum + openSpotsOn(date).length, 0); // adds up the week
  openRow.appendChild(rowHeader(openCount > 0 ? "+" : "✓", "Open", openCount > 0 ? `${openCount} to fill` : "All filled"));
  for (const date of dates) {
    openRow.appendChild(addDayClass(openCell(date), date));
  }
  // Both rows go in the <thead>, so they can stay at the top together while the grid scrolls.
  head.append(dayRow, openRow);

  const body = document.createElement("tbody");
  for (const person of staff) {
    const row = document.createElement("tr");
    const hours = hoursText(hoursInPeriod(person.name, shifts, period));
    const name = rowHeader(initials(person.name), person.name + (person.status === "invited" ? " ?" : ""), hours);
    name.querySelector(".builder-sub").appendChild(make("span", "laptop-only role", ` · ${person.roles.map(capitalize).join(", ")}`));
    row.appendChild(name);
    for (const date of dates) {
      row.appendChild(addDayClass(personCell(person, date), date));
    }
    body.appendChild(row);
  }

  const foot = document.createElement("tfoot");
  const totals = document.createElement("tr");
  const label = headerCell("", "row");
  label.append(make("span", "builder-total laptop-only", "Hours scheduled"), make("span", "builder-total laptop-only", "Open spots"),
    make("span", "builder-total phone-only", "Hours"), make("span", "builder-total phone-only", "Open"));
  totals.appendChild(label);
  for (const date of dates) {
    const open = openSpotsOn(date).length;
    const cell = addDayClass(document.createElement("td"), date);
    cell.append(make("span", "builder-total", hoursText(hoursOnDate(shifts, date))),
      make("span", open > 0 ? "builder-total has-open" : "builder-total", open > 0 ? open : "–"));
    if (open > 0) {
      cell.lastChild.appendChild(make("span", "laptop-only", " open"));
    }
    totals.appendChild(cell);
  }
  foot.appendChild(totals);

  table.append(head, body, foot);
  // Redrawing would jump back to the start of a grid that's scrolled, so put it back after.
  const box = document.getElementById("builder-grid");
  const { scrollLeft, scrollTop } = box;
  box.replaceChildren(table);
  box.scrollLeft = scrollLeft;
  box.scrollTop = scrollTop;
}

function headerCell(text, scope) {
  const cell = make("th", "", text);
  cell.scope = scope; // "col" heads a column, "row" heads a row
  return cell;
}

// The start of a row: a round badge (laptop), a name, and a smaller line under it.
function rowHeader(badge, title, detail) {
  const cell = headerCell("", "row");
  const box = make("div", "builder-person");
  const mark = make("span", "avatar laptop-only", badge);
  mark.setAttribute("aria-hidden", "true");
  const words = make("div", "builder-person-words");
  words.append(make("span", "builder-name", title), make("span", "builder-sub", detail));
  box.append(mark, words);
  cell.appendChild(box);
  return cell;
}

// A <td> holding one button that fills it.
function buttonCell(label, onClick) {
  const cell = document.createElement("td");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "builder-cell";
  button.setAttribute("aria-label", label); // read out instead of the codes
  button.addEventListener("click", onClick);
  cell.appendChild(button);
  return { cell, button };
}

function addLine(parent, className, text) {
  const line = document.createElement("span");
  line.className = className;
  line.textContent = text;
  parent.appendChild(line);
  return line;
}

// Was this spot filled by Auto-fill, and not changed since?
function isAutoFilled(shift) {
  return autoFilled.some((item) => isStillAutoFilled(shift, item));
}

// The day's spots that need someone: nobody is on them, or whoever is has dropped the shift.
// Spots nobody has claimed come first, so they're the ones offered first.
function openSpotsOn(date) {
  const open = shiftsOn(date).filter((s) => s.assignedTo === null || s.status === "offered");
  return [...open.filter((s) => !s.claimedBy), ...open.filter((s) => s.claimedBy)];
}

// " · claimed by Amy", or "" if nobody has claimed any of these spots.
function claimedText(spots) {
  const names = spots.filter((s) => s.claimedBy).map((s) => s.claimedBy);
  return names.length === 0 ? "" : ` · claimed by ${names.join(", ")}`;
}

// The first spot in a group to fill: one nobody has claimed, if there is one.
function spotToFill(group) {
  return group.shifts.find((s) => !s.claimedBy) || group.shifts[0];
}

// The Open row. Phone: "2!" when two spots are open that day, and "Claim" when one waits for approval.
// Laptop: an orange block for open spots, and a gold-tagged one for each claim.
function openCell(date) {
  const spots = openSpotsOn(date);
  if (spots.length === 0) {
    const { cell, button } = buttonCell(`${dayText(date)}: no open spots. Add a shift`, () => openAddShiftForm(date));
    addEmptyWords(button, "");
    return cell;
  }
  const unclaimed = spots.filter((s) => !s.claimedBy);
  const claimed = spots.filter((s) => s.claimedBy);
  const { cell, button } = buttonCell(`${dayText(date)}: ${countText(spots.length, "open spot")}${claimedText(spots)}`, () => openSpotPanel(date));
  button.classList.add("phone-only");
  if (unclaimed.length > 0) {
    addLine(button, "cell-block block-open", `${unclaimed.length}!`);
  }
  if (claimed.length > 0) {
    addLine(button, "cell-block block-claim", "Claim");
  }

  // One laptop button per block, each opening the people list for its shift.
  const addSpot = (shift, label, blockClass, fill) => {
    const spot = make("button", "builder-cell laptop-only");
    spot.type = "button";
    spot.setAttribute("aria-label", `${dayText(date)}: ${timeRangeText(shift.start, shift.end)}, ${label}`);
    spot.addEventListener("click", () => openPersonList(shift.id));
    const block = addLine(spot, `cell-block ${blockClass}`, "");
    addLine(block, "shift-block-time", timeRangeText(shift.start, shift.end));
    fill(block);
    cell.appendChild(spot);
  };
  for (const group of groupShifts(unclaimed)) {
    const first = group.shifts[0];
    const isOffered = group.shifts.every((s) => s.status === "offered");
    const words = `${group.shifts.length}! ${capitalize(first.role)} · ${isOffered ? "Needs cover" : "Open"}`;
    addSpot(first, words, "block-open", (block) => addLine(block, "shift-block-role", words));
  }
  for (const shift of claimed) {
    addSpot(shift, `${shift.role}, claimed by ${shift.claimedBy}, waiting for approval`, "block-claim",
      (block) => addLine(block, "claim-tag", `Claim · ${shift.claimedBy}`));
  }
  return cell;
}

// What an empty cell says: a faint word (laptop) or a dot (phone), and "+ Add" on hover.
function addEmptyWords(button, words) {
  button.classList.add("is-empty");
  addLine(button, "empty-word laptop-only", words);
  addLine(button, "empty-word phone-only", "·");
  addLine(button, "add-word laptop-only", "+ Add");
}

// One person on one day: their shifts, then what they marked.
function personCell(person, date) {
  const entries = entriesOn(person, date);
  const myShifts = shiftsOn(date).filter((s) => s.assignedTo === person.name);
  const codes = roleCodes(roles);

  // Someone who has left has no roles any more. Their past shifts aren't a problem to fix.
  const problemsFor = (shift) => (person.status === "inactive" ? [] : shiftProblems(shift, shifts, employees));

  // The same thing in words, for screen readers.
  const words = [];
  for (const shift of myShifts) {
    words.push(`${shift.role} ${timeRangeText(shift.start, shift.end)}`);
    words.push(...problemsFor(shift).map(friendlyWarning));
    if (isAutoFilled(shift)) {
      words.push("auto-filled");
    }
  }
  words.push(...uniqueTimes(entries.preferred).map((e) => `prefers ${entryTimeText(e)}`));
  words.push(...uniqueTimes(entries.off).map((e) => `can't work ${entryTimeText(e)}`));
  if (words.length === 0) {
    words.push("nothing marked");
  }

  // One shift opens Edit, several open the day's list, and none opens Add with this person picked.
  const action = myShifts.length === 0 ? ". Add a shift" : "";
  const { cell, button } = buttonCell(`${person.name}, ${dayText(date)}: ${words.join(", ")}${action}`, () => {
    if (myShifts.length === 1) {
      openEditShiftForm(myShifts[0].id);
    } else if (myShifts.length > 1) {
      openDayList(date);
    } else {
      openAddShiftForm(date, person.name);
    }
  });

  for (const shift of myShifts) {
    const hasProblem = problemsFor(shift).length > 0;
    const flags = (hasProblem ? MARKS.problem : "") + (isAutoFilled(shift) ? MARKS.auto : "");
    const look = shift.claimedBy ? "block-claim" : roleClass(shift.role); // a waiting claim stands out
    const block = addLine(button, `cell-block ${look}${hasProblem ? " has-problem" : ""}`, "");
    addLine(block, "phone-only", codes[shift.role] || shift.role.slice(0, 2).toUpperCase());
    addLine(block, "shift-block-time laptop-only", timeRangeText(shift.start, shift.end));
    if (shift.claimedBy) {
      addLine(block, "claim-tag laptop-only", `Claim · ${shift.claimedBy}`);
    } else {
      addLine(block, "shift-block-role laptop-only role", shift.role);
    }
    if (shift.status === "offered") {
      addLine(block, "shift-block-note is-need laptop-only", STATUS_LABELS[shift.status]);
    }
    if (flags) {
      addLine(block, "builder-flag", flags);
    }
  }
  // A short summary only: the panel that opens on a tap has the full detail and notes.
  const span = daySpan(date);
  const off = hoursSummary(entries.off, span); // js/labels.js
  const preferred = hoursSummary(entries.preferred, span);
  if (off || preferred) {
    const small = myShifts.length > 0 ? " is-small" : "";
    const codes = (preferred ? MARKS.preferred : "") + (off ? MARKS.off : "");
    addLine(button, `cell-block phone-only ${off ? "block-off" : "block-preferred"}${small}`, codes);
    // Laptop: at most two lines. With both types, each gets one; alone, it may wrap onto a second.
    const oneLine = off && preferred ? " is-one-line" : "";
    for (const [times, mark, look] of [[off, MARKS.off, "block-off"], [preferred, MARKS.preferred, "block-preferred"]]) {
      if (times) {
        const block = addLine(button, `cell-block laptop-only ${look}${small}`, "");
        addLine(block, `mark-text${oneLine}`, `${mark} ${times}`);
      }
    }
    if (myShifts.length === 0) {
      addLine(button, "add-word laptop-only", "+ Add");
    }
  } else if (myShifts.length === 0) {
    addEmptyWords(button, "Available");
  }
  return cell;
}

// ===== Filling a spot by hand =====
// One panel with two lists: a day's open spots, then the people for one of them.

// "kitchen 10:30 AM–3:30 PM"
function spotText(shift) {
  return `${shift.role} ${timeRangeText(shift.start, shift.end)}`;
}

function openSpotPanel(date) {
  // Unclaimed spots are grouped; a claimed one is listed by itself, so it can always be reached.
  const spots = openSpotsOn(date);
  const groups = [...groupShifts(spots.filter((s) => !s.claimedBy)),
    ...spots.filter((s) => s.claimedBy).map((s) => ({ shifts: [s] }))];
  spotDate = date; // so picking someone moves on to the day's next open spot
  if (groups.length === 1) {
    openPersonList(spotToFill(groups[0]).id);
    return;
  }
  showSpotPanel(`Open spots on ${dayText(date)}`, false);
  const choices = document.getElementById("spot-choices");
  for (const group of groups) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "spot-choice";
    button.appendChild(roleChip(group.shifts[0].role));
    addLine(button, "spot-detail", `${timeRangeText(group.shifts[0].start, group.shifts[0].end)} · ${group.shifts.length} open${claimedText(group.shifts)}`);
    button.addEventListener("click", () => openPersonList(spotToFill(group).id));
    choices.appendChild(button);
  }
}

// Everyone with the role, best matches first (rankedPeople in js/app.js). One tap assigns.
function openPersonList(shiftId) {
  const shift = findShift(shiftId);
  showSpotPanel("Fill open spot", true);
  fillShiftPreview(document.getElementById("spot-preview"), shift);
  const choices = document.getElementById("spot-choices");
  const dropped = dropDetails(shift);
  if (dropped) {
    choices.appendChild(dropped);
  }
  choices.append(...claimNotice(shift, () => handleApproveInBuilderClick(shift.id))); // js/app.js
  choices.appendChild(make("p", "field-label", "Suggested · best matches first"));
  // Whoever dropped it is still on it, so picking them again would change nothing.
  const people = employees.filter((e) => e.roles.includes(shift.role) && e.name !== shift.assignedTo);
  if (people.length === 0) {
    choices.appendChild(make("p", "empty", "Nobody else has this role yet."));
  }
  for (const row of rankedPeople(people, shift, [shift.date])) {
    const button = make("button", "person-row");
    button.type = "button";
    button.append(...personRowParts(row));
    button.addEventListener("click", () => handlePickPersonClick(shift.id, row.person.name));
    choices.appendChild(button);
  }
  fillSpotEdit(shift);
}

// ----- Editing the open shift -----

let spotShiftId = null; // which shift the edit boxes under the people are for

// Fills the date, times and role boxes under the suggested people.
function fillSpotEdit(shift) {
  spotShiftId = shift.id;
  document.getElementById("spot-date").value = shift.date;
  document.getElementById("spot-start").value = shift.start;
  document.getElementById("spot-end").value = shift.end;
  const select = document.getElementById("spot-role");
  select.replaceChildren(...roles.map((role) => new Option(role, role)));
  select.value = shift.role;
  // Several spots at the same time are separate shifts, so say that only one changes.
  const twins = openSpotsOn(shift.date).filter((s) => s.start === shift.start && s.end === shift.end && s.role === shift.role);
  const note = document.getElementById("spot-edit-note");
  note.hidden = twins.length < 2;
  note.textContent = `This changes one of the ${twins.length} open spots.`;
  updateSpotWarnings();
}

// What the boxes say, in the shape editShift expects. Whoever is on the shift stays on it, unless they
// don't work the picked role: then the spot is simply open, as in the Edit shift panel.
function readSpotEdit() {
  const shift = findShift(spotShiftId);
  const role = document.getElementById("spot-role").value;
  const keeps = shift.assignedTo !== null && hasRole(shift.assignedTo, role);
  return {
    date: document.getElementById("spot-date").value,
    start: document.getElementById("spot-start").value,
    end: document.getElementById("spot-end").value,
    role,
    assignedTo: [keeps ? shift.assignedTo : null],
  };
}

// Has anything been changed but not saved?
function isSpotEdited() {
  const shift = findShift(spotShiftId);
  if (!shift) {
    return false; // removed on another device while the panel was open
  }
  const now = readSpotEdit();
  return ["date", "start", "end", "role"].some((key) => now[key] !== shift[key]);
}

// Warnings never stop a save. With one showing, the button says "Save anyway".
function updateSpotWarnings() {
  const shift = findShift(spotShiftId);
  if (!shift) {
    return;
  }
  const details = readSpotEdit();
  const warnings = claimWarnings(shift, details);
  if (shift.assignedTo !== null && details.assignedTo[0] === null) {
    warnings.push(`${shift.assignedTo} no longer works ${details.role}, so saving leaves this shift open`);
  }
  const box = document.getElementById("spot-warning");
  box.hidden = warnings.length === 0;
  box.textContent = warnings.join("\n");
  document.getElementById("spot-save").textContent = warnings.length > 0 ? "Save anyway" : "Save";
}

// What an edit would mean for someone's waiting claim. Approving still refuses a clash (approveClaim,
// js/shifts.js), so this says so before the manager saves one.
function claimWarnings(shift, details) {
  if (!shift.claimedBy) {
    return [];
  }
  if (!hasRole(shift.claimedBy, details.role)) {
    return [`${shift.claimedBy} doesn't work ${details.role}, so saving cancels their claim`];
  }
  if (hasOverlap(shift.claimedBy, { ...details, id: shift.id }, shifts)) {
    return [`${shift.claimedBy} claimed this and already works then, so you couldn't approve the claim`];
  }
  return [];
}

// Empties the panel and opens it. isPersonList adds the shift at the top, and Back if there's a
// list of spots to go back to.
function showSpotPanel(title, isPersonList) {
  document.getElementById("spot-title").textContent = title;
  document.getElementById("spot-preview").hidden = !isPersonList;
  const canGoBack = spotDate !== null &&
    (groupShifts(openSpotsOn(spotDate)).length > 1 || openSpotsOn(spotDate).some((s) => s.claimedBy));
  document.getElementById("spot-back").hidden = !isPersonList || !canGoBack;
  document.getElementById("spot-choices").innerHTML = "";
  document.getElementById("spot-edit").hidden = !isPersonList;
  document.getElementById("spot-error").hidden = true;
  const dialog = document.getElementById("spot-dialog");
  if (!dialog.open) {
    dialog.showModal();
  }
  dialog.scrollTop = 0;
}

function closeSpotPanel() {
  document.getElementById("spot-dialog").close();
}

function showSpotError(message) {
  const error = document.getElementById("spot-error");
  error.textContent = message;
  error.hidden = false;
}

// What the colors, letters and symbols mean. Role colors and letters follow the roles in Settings.
// Auto-filled, Invite pending and Dashed = draft are only listed while the grid can show them.
function renderBuilderLegend() {
  const codes = roleCodes(roles);
  const items = [
    ...roles.map((role) => [codes[role], capitalize(role), roleClass(role)]),
    ["1!", "Open", "block-open"],
    ["Claim", "Needs your approval", "block-claim"],
    [MARKS.off, "Can't work", "block-off"],
    [MARKS.preferred, "Prefers", "block-preferred"],
    [MARKS.problem, "Problem", ""],
  ];
  if (shiftsInPeriod(shifts, builderPeriod()).some(isAutoFilled)) {
    items.push([MARKS.auto, "Auto-filled", ""]);
  }
  if (availabilityStaff().some((person) => person.status === "invited")) {
    items.push(["?", "Invite pending", ""]);
  }
  if (builderPeriod().status === "draft" && builderDates().some((date) => shiftsOn(date).length > 0)) {
    items.push(["", "Dashed = draft", "is-dashed"]);
  }
  const legend = document.getElementById("builder-legend");
  legend.replaceChildren(...items.map(([code, meaning, colors]) => {
    const item = make("span", "legend-item");
    item.append(make("span", `legend-code ${colors}`, code), ` ${meaning}`);
    return item;
  }));
}

// The three ways to start the next period.
function renderStartPanel() {
  document.getElementById("start-form").hidden = !isStartPanelOpen || managerView !== "week";
  const last = periods[periods.length - 1];
  document.getElementById("start-title").textContent = `Start ${shortPeriodText(nextPeriod(periods, scheduleSettings))}`;
  document.getElementById("start-copy").hidden = !last; // nothing to copy yet
  document.getElementById("start-copy-note").hidden = !last;
  if (last) {
    document.getElementById("start-copy-note").textContent =
      `The same shifts and people as ${shortPeriodText(last)}. Anyone unavailable is flagged.`;
  }
}

function openStartPanel() {
  document.getElementById("start-form").reset(); // back to "Copy the last period"
  if (periods.length === 0) {
    const how = templates.length > 0 ? "templates" : "empty";
    document.querySelector(`#start-form [value="${how}"]`).checked = true;
  }
  isStartPanelOpen = true;
  hideBuilderMessages();
  render();
  // It opens under the grid, which can be off screen.
  document.getElementById("start-form").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ----- Start over -----

function openClearPanel() {
  const period = builderPeriod();
  const count = shiftsInPeriod(shifts, period).length;
  document.getElementById("clear-message").textContent =
    `This removes the draft for ${shortPeriodText(period)} and its ${countText(count, "shift")}, so you can start it another way. It can't be undone.`;
  document.getElementById("clear-dialog").showModal();
}

function closeClearPanel() {
  document.getElementById("clear-dialog").close();
}

// ===== Settings: opening hours =====

const HOURS_DAYS = [1, 2, 3, 4, 5, 6, 0]; // Monday first. The numbers are the ones getDay() gives.

// One row per weekday: opening and closing times, and a Closed box. hours is null for empty rows.
// Used by the Settings card and the first-run panel. canCopy adds "Copy to all days" under Monday's times.
function fillHoursRows(box, hours, canCopy = false) {
  box.replaceChildren();
  for (const day of HOURS_DAYS) {
    const name = FULL_WEEKDAY_NAMES[day];
    const row = make("div", "hours-row");
    row.dataset.day = day;
    const times = make("div", "hours-times");
    const addTime = (key, label) => {
      const input = document.createElement("input");
      input.type = "time";
      input.dataset.key = key; // "open" or "close", for readHoursRows
      input.value = hours && hours[day] ? hours[day][key] : "";
      input.setAttribute("aria-label", `${name}, ${label}`);
      times.appendChild(input);
    };
    addTime("open", "opens");
    times.appendChild(make("span", "", "–"));
    addTime("close", "closes");

    const label = make("label", "hours-closed");
    const closed = document.createElement("input");
    closed.type = "checkbox";
    closed.checked = hours !== null && hours[day] === null;
    closed.setAttribute("aria-label", `${name}, closed`);
    closed.addEventListener("change", () => {
      times.hidden = closed.checked;
    });
    times.hidden = closed.checked;
    label.append(closed, " Closed");
    row.append(make("span", "hours-day", name), times, label);
    if (canCopy && day === HOURS_DAYS[0]) {
      const copy = make("button", "link-btn hours-copy", "Copy to all days");
      copy.type = "button";
      copy.addEventListener("click", () => handleCopyHoursClick(box));
      row.appendChild(copy);
    }
    box.appendChild(row);
  }
}

// Gives every day Monday's times (or Closed). Each day can still be changed afterwards.
function handleCopyHoursClick(box) {
  const monday = readHoursRows(box)[HOURS_DAYS[0]];
  const error = box.closest("form").querySelector(".form-error");
  error.hidden = monday === null || Boolean(monday.open && monday.close);
  if (!error.hidden) {
    error.textContent = "Enter Monday's opening and closing times first";
    return;
  }
  fillHoursRows(box, Object.fromEntries(HOURS_DAYS.map((day) => [day, monday])), true);
  box.querySelector(".hours-copy").focus(); // the button was redrawn
}

// "Starts Mon, Dec 28", when the first schedule's date isn't a Monday.
function renderFirstStartNote() {
  const picked = document.getElementById("first-start").value;
  const note = document.getElementById("first-start-monday");
  note.hidden = !picked || mondayOf(picked) === picked;
  note.textContent = note.hidden ? "" : `Starts ${dayText(mondayOf(picked))}`;
}

// What the rows say now, in the shape setOpeningHours expects.
function readHoursRows(box) {
  const hours = {};
  for (const row of box.querySelectorAll(".hours-row")) {
    const isClosed = row.querySelector('input[type="checkbox"]').checked;
    hours[row.dataset.day] = isClosed ? null : {
      open: row.querySelector('[data-key="open"]').value,
      close: row.querySelector('[data-key="close"]').value,
    };
  }
  return hours;
}

// First run: no hours yet, so ask the manager before anything else. render() calls this every time.
function askForOpeningHours() {
  const dialog = document.getElementById("hours-dialog");
  if (isManager() && cafeSettings.openingHours === null && !dialog.open) {
    fillHoursRows(dialog.querySelector(".hours-rows"), null, true);
    document.getElementById("first-start").value = nextMonday(todayText());
    renderFirstStartNote();
    dialog.showModal();
  }
}

// Save, in the Settings card or the first-run panel. event.target is whichever form it was.
async function handleOpeningHoursSubmit(event) {
  event.preventDefault(); // stop the page from reloading
  const form = event.target;
  const error = form.querySelector(".form-error");
  const { saved } = await saveAsManager((data) => {
    setOpeningHours(data.cafeSettings, readHoursRows(form.querySelector(".hours-rows")));
    if (form.id === "first-hours-form") {
      setFirstPeriodStart(data.scheduleSettings, document.getElementById("first-start").value);
      data.cafeSettings.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; // like "America/New_York"
    }
  }, (message) => {
    error.textContent = message;
    error.hidden = false;
  });
  if (saved) {
    error.hidden = true;
    isHoursFormTouched = false;
    document.getElementById("hours-dialog").close(); // does nothing if it isn't open
    render();
    document.getElementById("hours-saved").textContent = form.id === "hours-form" ? "✓ Saved" : "";
  }
}

// ===== Settings: period length, release date and templates =====

function renderScheduleSettings() {
  // Don't replace times the manager is still typing.
  if (!isHoursFormTouched) {
    fillHoursRows(document.querySelector("#hours-form .hours-rows"), cafeSettings.openingHours);
  }
  // Leave the numbers alone while an error is showing, so the typo stays visible.
  if (document.getElementById("period-settings-error").hidden) {
    // And don't replace one they're typing in: the other may have just been saved.
    const fill = (id, value) => {
      const input = document.getElementById(id);
      if (document.activeElement !== input) {
        input.value = value;
      }
    };
    fill("period-weeks", scheduleSettings.periodDays / 7);
    fill("release-days", scheduleSettings.releaseDaysBefore);
  }
  const note = document.getElementById("period-settings-note");
  note.textContent = "A new length is used for the next period you start.";
  if (scheduleSettings.releaseDaysBefore > availabilitySettings.dueDaysBefore) {
    note.textContent += ` The schedule comes out before availability is due (${countText(availabilitySettings.dueDaysBefore, "day")} before), so you may be missing some answers.`;
  }
  renderTemplateList();
  renderRoleList();
  document.getElementById("claims-need-approval").checked = scheduleSettings.claimsNeedApproval;
}

// ----- Roles -----

// Each role with Rename and Remove. The one being renamed shows a text box instead.
function renderRoleList() {
  const list = document.getElementById("role-list");
  list.innerHTML = "";
  for (const role of roles) {
    const item = document.createElement("li");
    if (role === roleBeingRenamed) {
      const input = document.createElement("input");
      input.type = "text";
      input.id = "role-rename";
      input.maxLength = 30;
      input.value = role;
      input.setAttribute("aria-label", `New name for ${role}`);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          handleRenameRoleClick(role);
        }
      });
      item.appendChild(input);
      addButton(item, "Save", () => handleRenameRoleClick(role), true);
      addButton(item, "Cancel", () => startRenamingRole(null), false);
    } else {
      const name = document.createElement("strong");
      name.className = "staff-person role";
      name.textContent = role;
      item.appendChild(name);
      addButton(item, "Rename", () => startRenamingRole(role), false);
      addButton(item, "Remove", () => handleRemoveRoleClick(role), false);
    }
    list.appendChild(item);
  }
}

// role is the one to rename, or null to stop.
function startRenamingRole(role) {
  roleBeingRenamed = role;
  hideRoleError();
  renderRoleList();
  if (role !== null) {
    document.getElementById("role-rename").select(); // ready to type over
  }
}

function showRoleError(message) {
  const error = document.getElementById("role-error");
  error.textContent = message;
  error.hidden = false;
}

function hideRoleError() {
  document.getElementById("role-error").hidden = true;
}

function showPeriodSettingsError(message) {
  const error = document.getElementById("period-settings-error");
  error.textContent = message;
  error.hidden = false;
}

function hidePeriodSettingsError() {
  document.getElementById("period-settings-error").hidden = true;
}

function renderTemplateList() {
  const list = document.getElementById("template-list");
  list.innerHTML = "";
  if (templates.length === 0) {
    list.insertAdjacentHTML("beforeend", `<li class="empty">No templates yet.</li>`);
  }
  for (const template of templates) {
    const item = document.createElement("li");
    const info = document.createElement("div");
    info.className = "staff-person";
    const title = document.createElement("strong");
    title.textContent = `${weekdaysText(template.weekdays)}, ${timeRangeText(template.start, template.end)}`;
    const people = document.createElement("div");
    people.className = "template-people";
    const role = document.createElement("span");
    role.className = "role";
    role.textContent = template.role;
    const names = template.usualPeople.map((name) => name || "open").join(", ");
    people.append(role, ` · ${template.usualPeople.length} needed: ${names}`);
    info.append(title, people);
    item.appendChild(info);
    addButton(item, "Edit", () => openTemplatePanel(template), false);
    addButton(item, "Remove", () => handleRemoveTemplateClick(template.id), false);
    list.appendChild(item);
  }
}

// ----- The template panel -----

// template is the one to edit, or null to add a new one.
function openTemplatePanel(template) {
  templateIdBeingEdited = template ? template.id : null;
  document.getElementById("template-form").reset();
  document.getElementById("template-title").textContent = template ? "Edit template" : "Add template";
  document.getElementById("template-submit").textContent = template ? "Save changes" : "Add template";
  // Something to start from when adding: Mon–Fri, one person.
  const start = template || { weekdays: [1, 2, 3, 4, 5], start: "", end: "", role: roles[0], usualPeople: [null] };
  for (const box of document.querySelectorAll("#template-weekdays input")) {
    box.checked = start.weekdays.includes(Number(box.value));
  }
  document.getElementById("template-start").value = start.start;
  document.getElementById("template-end").value = start.end;
  const select = document.getElementById("template-role");
  select.replaceChildren(...roles.map((role) => new Option(role, role)));
  select.value = start.role;
  document.getElementById("template-people").value = start.usualPeople.length;
  renderUsualPeople(start.usualPeople);
  hideTemplateError();
  document.getElementById("template-dialog").showModal();
}

function closeTemplatePanel() {
  document.getElementById("template-dialog").close();
}

// One dropdown per person needed, listing only people with the role. keepNames are the earlier picks.
function renderUsualPeople(keepNames) {
  const role = document.getElementById("template-role").value;
  const typed = Math.floor(Number(document.getElementById("template-people").value));
  const count = Math.min(Math.max(typed || 1, 1), 20);
  const people = employees.filter((e) => e.roles.includes(role));
  const box = document.getElementById("template-person-list");
  box.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const label = document.createElement("label");
    label.className = "field-label";
    label.htmlFor = `template-person-${i}`;
    label.textContent = `Usual person ${i + 1}`;
    const select = document.createElement("select");
    select.id = `template-person-${i}`;
    select.append(new Option("Nobody (leave open)", ""));
    for (const person of people) {
      select.append(new Option(person.name, person.name));
    }
    const kept = keepNames[i];
    select.value = kept && hasRole(kept, role) ? kept : "";
    const field = make("div", "field");
    field.append(label, select);
    box.appendChild(field);
  }
}

function readUsualPeople() {
  const selects = document.querySelectorAll("#template-person-list select");
  return [...selects].map((select) => select.value || null);
}

// What the panel says now, in the shape addTemplate and updateTemplate expect.
function readTemplateForm() {
  const boxes = document.querySelectorAll("#template-weekdays input:checked");
  return {
    weekdays: [...boxes].map((box) => Number(box.value)),
    start: document.getElementById("template-start").value,
    end: document.getElementById("template-end").value,
    role: document.getElementById("template-role").value,
    usualPeople: readUsualPeople(),
  };
}

function showTemplateError(message) {
  const error = document.getElementById("template-error");
  error.textContent = message;
  error.hidden = false;
}

function hideTemplateError() {
  document.getElementById("template-error").hidden = true;
}

// ===== Set up the controls once (called from setUp in js/app.js) =====

function setUpBuilder() {
  document.getElementById("builder-prev").addEventListener("click", () => handleBuilderStepClick(-1));
  document.getElementById("builder-next").addEventListener("click", () => handleBuilderStepClick(1));
  document.getElementById("builder-today").addEventListener("click", handleBuilderTodayClick);
  document.getElementById("add-shift-btn").addEventListener("click", handleToolbarAddClick);
  for (const button of document.querySelectorAll("[data-manager-view]")) {
    button.addEventListener("click", () => handleManagerViewClick(button.dataset.managerView));
  }

  // Filling spots
  document.getElementById("builder-auto-fill").addEventListener("click", handleAutoFillClick);
  document.getElementById("builder-undo-fill").addEventListener("click", handleUndoAutoFillClick);
  const spotDialog = document.getElementById("spot-dialog");
  document.getElementById("spot-back").addEventListener("click", () => openSpotPanel(spotDate));
  document.getElementById("spot-close").addEventListener("click", closeSpotPanel);
  closeOnBackdropClick(spotDialog, closeSpotPanel);
  const spotForm = document.getElementById("spot-form");
  spotForm.addEventListener("submit", handleSpotEditSubmit);
  spotForm.addEventListener("input", () => {
    document.getElementById("spot-error").hidden = true;
    updateSpotWarnings();
  });
  document.getElementById("spot-remove").addEventListener("click", handleSpotRemoveClick);
  spotDialog.addEventListener("close", () => {
    spotDate = null;
  });

  // Publishing
  document.getElementById("publish-reminder-btn").addEventListener("click", openDuePeriod);
  document.getElementById("builder-publish").addEventListener("click", openPublishPanel);
  document.getElementById("publish-back").addEventListener("click", closePublishPanel);
  document.getElementById("publish-confirm").addEventListener("click", handlePublishClick);
  closeOnBackdropClick(document.getElementById("publish-dialog"), closePublishPanel);

  // Starting a period, and starting over
  document.getElementById("builder-start-next").addEventListener("click", openStartPanel);
  document.getElementById("start-cancel").addEventListener("click", () => {
    isStartPanelOpen = false;
    hideBuilderMessages();
    render();
  });
  document.getElementById("start-form").addEventListener("submit", (event) => {
    event.preventDefault(); // stop the page from reloading
    handleStartPeriodClick();
  });
  document.getElementById("builder-start-over").addEventListener("click", openClearPanel);
  document.getElementById("clear-keep").addEventListener("click", closeClearPanel);
  document.getElementById("clear-confirm").addEventListener("click", handleStartOverConfirm);
  closeOnBackdropClick(document.getElementById("clear-dialog"), closeClearPanel);

  // Opening hours. Escape sends "cancel", which we stop. Pressing it twice closes the panel anyway
  // in Chrome, so "close" opens it again until the hours are saved.
  const hoursDialog = document.getElementById("hours-dialog");
  hoursDialog.addEventListener("cancel", (event) => event.preventDefault());
  hoursDialog.addEventListener("close", askForOpeningHours);
  document.getElementById("first-hours-form").addEventListener("submit", handleOpeningHoursSubmit);
  document.getElementById("first-start").addEventListener("input", renderFirstStartNote);
  document.getElementById("hours-form").addEventListener("submit", handleOpeningHoursSubmit);
  document.getElementById("hours-form").addEventListener("input", () => {
    isHoursFormTouched = true;
    document.getElementById("hours-saved").textContent = "";
  });
  // The tab links on phones
  document.getElementById("more-settings").addEventListener("click", () => goToTab("settings"));

  // Settings
  document.getElementById("period-weeks").addEventListener("change", handlePeriodSettingsChange);
  document.getElementById("release-days").addEventListener("change", handlePeriodSettingsChange);
  document.getElementById("period-settings-form").addEventListener("submit", (event) => event.preventDefault());
  document.getElementById("role-form").addEventListener("submit", (event) => {
    event.preventDefault();
    handleAddRoleClick();
  });
  document.getElementById("claims-need-approval").addEventListener("change", handleApprovalSettingChange);
  document.getElementById("template-add").addEventListener("click", () => openTemplatePanel(null));

  // Template panel
  const form = document.getElementById("template-form");
  for (const id of ["template-role", "template-people"]) {
    document.getElementById(id).addEventListener("input", () => renderUsualPeople(readUsualPeople()));
  }
  form.addEventListener("input", hideTemplateError);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    handleTemplateSubmit();
  });
  document.getElementById("template-cancel").addEventListener("click", closeTemplatePanel);
  closeOnBackdropClick(document.getElementById("template-dialog"), closeTemplatePanel);
}
