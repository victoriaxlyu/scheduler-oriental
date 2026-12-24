// The Builder page and the schedule settings, written by Claude.
// It loads before js/app.js, which draws the whole page as soon as it loads. The functions here
// use helpers from js/app.js, which is fine: they only run later, once every file has loaded.
// The click handlers are at the bottom of js/app.js, with the others.

// ===== State: what the Builder is showing =====

let builderPeriodStart = null;   // the start date of the period on screen, or null to pick for you
let builderWeek = 0;             // which week of the period: 0 is the first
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
  const short = { month: "short", day: "numeric" };
  const from = parseDate(period.start).toLocaleDateString("en-US", short);
  const to = parseDate(periodEndDate(period)).toLocaleDateString("en-US", short);
  return `${from} – ${to}`;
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
  const isDraft = period.status === "draft";

  const select = document.getElementById("builder-period");
  select.innerHTML = "";
  for (const p of periods) {
    select.append(new Option(`${shortPeriodText(p)} · ${capitalize(p.status)}`, p.start));
  }
  select.value = period.start;

  const status = document.getElementById("builder-status");
  const tag = document.createElement("span");
  tag.className = isDraft ? "tag tag-draft" : "tag tag-active";
  tag.textContent = isDraft ? "Draft" : "Published";
  const release = dayText(releaseDate(period, scheduleSettings));
  status.replaceChildren(tag, isDraft ? ` Due out ${release}` : ` Employees have been able to see it since ${dayText(period.publishedOn)}`);

  const isLast = period === periods[periods.length - 1];
  document.getElementById("builder-start-over").hidden = !isDraft || !isLast;
  document.getElementById("builder-start-next").hidden = isStartPanelOpen;
  // Auto-fill is for drafts only: in a published period, employees would see its picks at once.
  document.getElementById("builder-auto-fill").hidden = !isDraft || isStartPanelOpen;
  document.getElementById("builder-publish").hidden = !isDraft || isStartPanelOpen;
  document.getElementById("builder-undo-fill").hidden =
    !isDraft || !shiftsInPeriod(shifts, period).some(isAutoFilled);
  renderStartPanel();

  // Going to another period, or a shorter one, could leave builderWeek past the end.
  const weeks = period.days / 7;
  builderWeek = Math.min(builderWeek, weeks - 1);
  document.getElementById("builder-week").textContent = `Week ${builderWeek + 1} of ${weeks}`;
  document.getElementById("builder-prev").disabled = builderWeek === 0;
  document.getElementById("builder-next").disabled = builderWeek === weeks - 1;

  renderGrid(period);
  renderBuilderLegend();
  if (document.getElementById("publish-dialog").open) {
    renderChecklist(); // a spot may have just been fixed on top of the checklist
  }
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
  currentTab = "builder";
  if (reminder.started) {
    showBuilderPeriod(reminder.period.start);
    render();
  } else {
    openStartPanel(); // this also calls render()
  }
  window.scrollTo(0, 0);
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
  partOff: "◪",
  auto: "*",
  problem: "⚠\uFE0E", // \uFE0E asks for the plain symbol instead of the colored emoji
};

function renderGrid(period) {
  const dates = periodDates(period).slice(builderWeek * 7, builderWeek * 7 + 7);
  const table = document.createElement("table");
  table.className = "builder-table";

  const head = document.createElement("thead");
  const dayRow = document.createElement("tr");
  dayRow.className = "builder-days";
  dayRow.appendChild(headerCell("Person", "col"));
  for (const date of dates) {
    const cell = headerCell("", "col");
    const day = parseDate(date);
    const weekday = document.createElement("span");
    weekday.textContent = day.toLocaleDateString("en-US", { weekday: "short" });
    const number = document.createElement("span");
    number.className = "builder-date";
    number.textContent = day.getDate();
    cell.replaceChildren(weekday, number);
    cell.setAttribute("aria-label", dayText(date));
    if (date === todayText()) {
      cell.classList.add("is-today");
    }
    dayRow.appendChild(cell);
  }
  const openRow = document.createElement("tr");
  openRow.className = "builder-open";
  openRow.appendChild(headerCell("Open", "row"));
  for (const date of dates) {
    openRow.appendChild(openCell(date));
  }
  // Both rows go in the <thead>, so they can stay at the top together while the page scrolls.
  head.append(dayRow, openRow);

  const body = document.createElement("tbody");
  for (const person of availabilityStaff()) {
    const row = document.createElement("tr");
    const name = headerCell(person.name + (person.status === "invited" ? " ?" : ""), "row");
    const hours = document.createElement("span");
    hours.className = "builder-hours";
    hours.textContent = hoursText(hoursInPeriod(person.name, shifts, period));
    name.appendChild(hours);
    row.appendChild(name);
    for (const date of dates) {
      row.appendChild(personCell(person, date));
    }
    body.appendChild(row);
  }
  table.append(head, body);
  document.getElementById("builder-grid").replaceChildren(table);
}

function headerCell(text, scope) {
  const cell = document.createElement("th");
  cell.scope = scope; // "col" heads a column, "row" heads a row
  cell.textContent = text;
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

// Spots nobody has claimed come first, so they're the ones offered first.
function openSpotsOn(date) {
  const open = shiftsOn(date).filter((s) => s.assignedTo === null);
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

// The Open row: "2!" when two spots are open that day.
function openCell(date) {
  const count = openSpotsOn(date).length;
  if (count === 0) {
    const cell = document.createElement("td");
    cell.className = "builder-none";
    cell.textContent = "·";
    cell.setAttribute("aria-label", `${dayText(date)}: no open spots`);
    return cell;
  }
  // Phone: one count for the day. It lists the day's open spots, or goes straight to the people
  // when they're all the same shift.
  const { cell, button } = buttonCell(`${dayText(date)}: ${countText(count, "open spot")}${claimedText(openSpotsOn(date))}`, () => openSpotPanel(date));
  button.classList.add("has-open", "phone-only");
  addLine(button, "builder-count", `${count}!`);
  // Laptop: a button for each shift with open spots, e.g. "10:30 AM–3:30 PM Kitchen 2!".
  for (const group of groupShifts(openSpotsOn(date))) {
    const spot = document.createElement("button");
    spot.type = "button";
    spot.className = "builder-cell has-open laptop-only";
    spot.setAttribute("aria-label", `${dayText(date)}: ${countText(group.shifts.length, "open spot")}, ${spotText(group.shifts[0])}${claimedText(group.shifts)}`);
    spot.addEventListener("click", () => openPersonList(spotToFill(group).id));
    addLine(spot, "builder-spot-time", timeRangeText(group.shifts[0].start, group.shifts[0].end));
    addLine(spot, "role", group.shifts[0].role);
    addLine(spot, "builder-count", `${group.shifts.length}!${claimedText(group.shifts)}`);
    cell.appendChild(spot);
  }
  return cell;
}

// What someone marked for a day: "✓", "✕", "◪", "✓◪", or "" for nothing.
function availabilityMark(entries) {
  let mark = "";
  if (entries.preferred.length > 0) {
    mark += MARKS.preferred;
  }
  if (entries.off.length > 0) {
    mark += entries.off.some((e) => e.start === null) ? MARKS.off : MARKS.partOff;
  }
  return mark;
}

// One person on one day: their shifts, then what they marked.
function personCell(person, date) {
  const entries = entriesOn(person, date);
  const myShifts = shiftsOn(date).filter((s) => s.assignedTo === person.name);
  const codes = roleCodes(roles);

  // The same thing in words, for screen readers.
  const words = [];
  for (const shift of myShifts) {
    words.push(`${shift.role} ${timeRangeText(shift.start, shift.end)}`);
    words.push(...shiftProblems(shift, shifts, employees).map(friendlyWarning));
    if (isAutoFilled(shift)) {
      words.push("auto-filled");
    }
  }
  words.push(...uniqueTimes(entries.preferred).map((e) => `prefers ${entryTimeText(e)}`));
  words.push(...uniqueTimes(entries.off).map((e) => `off ${entryTimeText(e)}`));
  if (words.length === 0) {
    words.push("nothing marked");
  }

  // One shift opens Edit. Anything else opens the day's list, which has every shift and Add shift.
  const { cell, button } = buttonCell(`${person.name}, ${dayText(date)}: ${words.join(", ")}`, () => {
    if (myShifts.length === 1) {
      openEditShiftForm(myShifts[0].id);
    } else {
      openDayList(date);
    }
  });

  for (const shift of myShifts) {
    const hasProblem = shiftProblems(shift, shifts, employees).length > 0;
    const line = addLine(button, hasProblem ? "builder-shift has-problem" : "builder-shift", "");
    const flags = (hasProblem ? MARKS.problem : "") + (isAutoFilled(shift) ? MARKS.auto : "");
    addLine(line, "phone-only", codes[shift.role] || shift.role.slice(0, 2).toUpperCase());
    addLine(line, "laptop-only", timeRangeText(shift.start, shift.end));
    addLine(line, "laptop-only role", shift.role);
    addLine(line, "builder-flag", flags);
  }
  const mark = availabilityMark(entries);
  if (mark !== "") {
    const isOff = entries.off.length > 0;
    addLine(button, isOff ? "builder-mark off-label" : "builder-mark preferred-label", mark);
  } else if (myShifts.length === 0) {
    addLine(button, "builder-mark builder-none", "·");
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
  const groups = groupShifts(openSpotsOn(date));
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
    addLine(button, "spot-name role", group.shifts[0].role);
    addLine(button, "spot-detail", `${timeRangeText(group.shifts[0].start, group.shifts[0].end)} · ${group.shifts.length} open${claimedText(group.shifts)}`);
    button.addEventListener("click", () => openPersonList(spotToFill(group).id));
    choices.appendChild(button);
  }
}

// Everyone with the role: preferred first, then no preference, then off (sortedPeople).
function openPersonList(shiftId) {
  const shift = findShift(shiftId);
  showSpotPanel("Who works this?", true);
  fillShiftPreview(document.getElementById("spot-preview"), shift);
  const period = periodForDate(periods, shift.date);
  const choices = document.getElementById("spot-choices");
  // Someone may already be waiting for an answer. Say so before the manager picks anyone else.
  if (shift.claimedBy) {
    const note = document.createElement("p");
    note.className = "form-warning";
    note.textContent = `${shift.claimedBy} has claimed this and is waiting for your answer. Picking someone else cancels the claim.`;
    choices.appendChild(note);
    addButton(choices, `Approve ${shift.claimedBy}`, () => handleApproveInBuilderClick(shift.id), true);
  }
  const people = employees.filter((e) => e.roles.includes(shift.role));
  if (people.length === 0) {
    choices.insertAdjacentHTML("beforeend", `<p class="empty">Nobody has this role yet.</p>`);
  }
  for (const row of sortedPeople(people, [shift.date], shift.start, shift.end)) {
    const { person } = row;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "spot-choice";
    const mark = { preferred: `${MARKS.preferred} `, off: `${MARKS.off} `, none: "" }[row.preference];
    addLine(button, "spot-name", mark + personLabel(row, entriesOn(person, shift.date), 1));
    const details = [];
    if (period) {
      details.push(`${hoursText(hoursInPeriod(person.name, shifts, period))} this period`);
    }
    if (person.status === "invited") {
      details.push("invite pending");
    }
    addLine(button, "spot-detail", details.join(" · "));
    if (hasOverlap(person.name, shift, shifts)) {
      const busy = shiftsOn(shift.date).filter((s) => s.assignedTo === person.name && s.start < shift.end && shift.start < s.end);
      addLine(button, "spot-detail spot-busy", `${MARKS.problem} Already works ${busy.map(spotText).join(", ")}`);
    }
    button.addEventListener("click", () => handlePickPersonClick(shift.id, person.name));
    choices.appendChild(button);
  }
}

// Empties the panel and opens it. isPersonList adds the shift at the top, and Back if there's a
// list of spots to go back to.
function showSpotPanel(title, isPersonList) {
  document.getElementById("spot-title").textContent = title;
  document.getElementById("spot-preview").hidden = !isPersonList;
  const canGoBack = spotDate !== null && groupShifts(openSpotsOn(spotDate)).length > 1;
  document.getElementById("spot-back").hidden = !isPersonList || !canGoBack;
  document.getElementById("spot-choices").innerHTML = "";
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

// Every code and symbol, explained. Role codes follow the roles in Settings.
function renderBuilderLegend() {
  const legend = document.getElementById("builder-legend");
  legend.innerHTML = "";
  const codes = roleCodes(roles);
  const items = [
    ...roles.map((role) => [codes[role], capitalize(role)]),
    ["2!", "Open spots that day"],
    [MARKS.preferred, "Prefers to work"],
    [MARKS.off, "Off all day"],
    [MARKS.partOff, "Off part of the day"],
    [MARKS.problem, "Problem: off, double-booked or wrong role"],
    [MARKS.auto, "Auto-filled: check it"],
    ["·", "Nothing marked"],
    ["10h", "Hours in this period"],
    ["?", "Invite pending (after a name)"],
  ];
  for (const [code, meaning] of items) {
    const item = document.createElement("span");
    addLine(item, "legend-code", code);
    item.append(` ${meaning}`);
    legend.appendChild(item);
  }
}

// The three ways to start the next period.
function renderStartPanel() {
  document.getElementById("start-form").hidden = !isStartPanelOpen;
  const last = periods[periods.length - 1];
  document.getElementById("start-title").textContent = `Start ${shortPeriodText(nextPeriod(periods, scheduleSettings))}`;
  document.getElementById("start-copy-note").textContent =
    `The same shifts and people as ${shortPeriodText(last)}. Anyone unavailable is flagged.`;
}

function openStartPanel() {
  document.getElementById("start-form").reset(); // back to "Copy the last period"
  isStartPanelOpen = true;
  hideBuilderMessages();
  render();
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

// ===== Settings: period length, release date and templates (in Manage) =====

function renderScheduleSettings() {
  // Leave the numbers alone while an error is showing, so the typo stays visible.
  if (document.getElementById("period-settings-error").hidden) {
    document.getElementById("period-weeks").value = scheduleSettings.periodDays / 7;
    document.getElementById("release-days").value = scheduleSettings.releaseDaysBefore;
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
    box.append(label, select);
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
  document.getElementById("builder-period").addEventListener("change", (event) => {
    showBuilderPeriod(event.target.value);
    hideBuilderMessages();
    render();
  });
  document.getElementById("builder-prev").addEventListener("click", () => {
    builderWeek--;
    render();
  });
  document.getElementById("builder-next").addEventListener("click", () => {
    builderWeek++;
    render();
  });

  // Filling spots
  document.getElementById("builder-auto-fill").addEventListener("click", handleAutoFillClick);
  document.getElementById("builder-undo-fill").addEventListener("click", handleUndoAutoFillClick);
  const spotDialog = document.getElementById("spot-dialog");
  document.getElementById("spot-back").addEventListener("click", () => openSpotPanel(spotDate));
  document.getElementById("spot-close").addEventListener("click", closeSpotPanel);
  closeOnBackdropClick(spotDialog, closeSpotPanel);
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
