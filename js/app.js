// js/app.js builds the Schedule page.
// It loads after js/shifts.js (the rules) and js/sample-data.js, so it can use
// dropShift, claimShift, approveClaim, employees and shifts.

// ===== Labels shown next to shifts that stand out =====
const STATUS_LABELS = {
  scheduled: "",
  offered: "Needs cover",
  open: "Open",
  pending: "Pending approval",
};

const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ===== State: what the page is showing right now =====
// `let` because these change as you click around.
let currentUser = employees[0].name;
let currentTab = "schedule"; // "schedule", "available", "my-availability", "team-availability", "builder" or "manage"

// matchMedia checks a CSS media query from JavaScript.
// .matches is true on screens at least 768px wide (laptops).
const isLaptop = window.matchMedia("(min-width: 768px)").matches;

// `condition ? a : b` is a short if/else: a when true, b when false.
let currentView = isLaptop ? "week" : "list"; // "list", "week" or "month"

let focusDate = pickStartDate(); // which day, week or month to show
let scrollListToFocus = true;    // list view: jump to focusDate on the next render
let shiftIdBeingDropped = null;  // which shift the Drop panel is open for
let shiftFormMode = "add";       // the Add/Edit shift panel: "add" or "edit"
let shiftIdBeingEdited = null;   // which shift the Edit panel is open for
let shiftIdBeingRemoved = null;  // which shift the Remove panel is open for
// Grouped cards the person opened (or closed) stay that way after the page redraws.
// A Set is a list that holds each value once; .has(), .add() and .delete() work with it.
const openGroupKeys = new Set();
const closedGroupKeys = new Set(); // groups that start open for you, but you closed
let undoShift = null;            // the shift the Undo message is offering to put back
let undoTimer = null;            // the timer that hides the Undo message
const UNDO_SECONDS = 6;
let staffMode = "list";          // the Staff panel's view: "list", "add", "edit" or "invite"
let employeeBeingEdited = null;  // the name of the employee the Edit view is open for


// ===== Date helpers =====

// "2026-12-22" → a Date for Dec 22 in your own time zone.
// Watch out: new Date("2026-12-22") reads the text as midnight UTC, which in
// US time zones is still Dec 21. Splitting the text and calling
// new Date(year, monthIndex, day) avoids that. Months count from 0 (Jan = 0).
function parseDate(text) {
  // split("-") gives ["2026", "12", "22"]; map(Number) turns each into a number.
  // [year, month, day] = ... puts the three pieces into three variables.
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// A Date → "2026-12-22", the same format as the sample data.
function toDateText(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0"); // 3 → "03"
  const day = String(date.getDate()).padStart(2, "0");
  // A template literal: backticks, with ${...} for values dropped into the text.
  return `${year}-${month}-${day}`;
}

function todayText() {
  return toDateText(new Date());
}

// JavaScript handles overflow for you: Dec 31 + 1 day becomes Jan 1.
function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

// The Monday on or before a date. getDay() gives Sunday = 0 ... Saturday = 6.
function startOfWeek(date) {
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

// A Date → "Tue, Dec 22"
function formatDay(date) {
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}


// ===== Shift helpers =====

// .find() returns the first item where the arrow function returns true.
// (s) => s.id === id is an arrow function: a short way to write a function.
function findShift(id) {
  return shifts.find((s) => s.id === id);
}

// Dates like "2026-12-22" and times like "09:00" sort correctly as text,
// so joining them gives one text to compare. [...list] makes a copy first,
// because .sort() changes the array it's called on.
function sortByDateAndTime(list) {
  return [...list].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

// The shifts the current user may see: all of them for the manager, only published ones for
// employees. Anything an employee can look at must use this instead of `shifts`.
function shiftsForViewer() {
  return isManager() ? shifts : visibleShifts(shifts, periods);
}

// .filter() keeps only the items where the arrow function returns true.
function shiftsOn(dateText) {
  return sortByDateAndTime(shiftsForViewer().filter((s) => s.date === dateText));
}

// Is this date in a published period, so employees can see its shifts?
function isPublishedDate(dateText) {
  const period = periodForDate(periods, dateText);
  return period !== null && period.status === "published";
}

// Manager only: a "Draft" label for a day in a draft period. Returns null for other days.
function draftTag(dateText) {
  const period = periodForDate(periods, dateText);
  if (!isManager() || period === null || period.status !== "draft") {
    return null;
  }
  const tag = document.createElement("span");
  tag.className = "tag tag-draft";
  tag.textContent = "Draft";
  return tag;
}

// Does this person have this role? Employees can have several, so we check their list.
function hasRole(name, role) {
  const person = employees.find((e) => e.name === name);
  return Boolean(person && person.roles.includes(role));
}

// Was this person added in the Staff panel, without an account yet?
function isInvited(name) {
  const person = employees.find((e) => e.name === name);
  return Boolean(person && person.status === "invited");
}

function isManager() {
  return currentUser === "Manager";
}

// The employee object for whoever "Viewing as" is set to.
function currentEmployee() {
  return employees.find((e) => e.name === currentUser);
}

function needsCover(shift) {
  return shift.status === "offered" || shift.status === "open";
}

// Start at today if the sample data covers it, otherwise at the first sample shift.
// (This only picks a date to show, so it can look at every shift.)
function pickStartDate() {
  const sorted = sortByDateAndTime(shifts);
  const first = sorted[0].date;
  const last = sorted[sorted.length - 1].date;
  const today = todayText();
  if (today >= first && today <= last) {
    return parseDate(today);
  }
  return parseDate(first);
}

// The "who" part of a card, e.g. "Amy" or "Nobody assigned".
function whoText(shift) {
  if (shift.status === "pending") {
    const from = shift.assignedTo ? ` from ${shift.assignedTo}` : "";
    return `${shift.claimedBy} claimed it${from}`;
  }
  if (shift.assignedTo === null) {
    // droppedBy remembers who called off, since assignedTo is now empty.
    return shift.droppedBy ? `Nobody assigned (dropped by ${shift.droppedBy})` : "Nobody assigned";
  }
  return shift.assignedTo;
}


// ===== Building pieces of the page =====

// One shift as a card, with the buttons the current user is allowed to see.
// showClaim is true only on the Available Shifts tab.
function shiftCard(shift, showClaim) {
  const card = document.createElement("div");
  card.className = `shift-card status-${shift.status}`;

  // Built piece by piece with textContent, because names and roles were typed by people.
  const top = document.createElement("div");
  top.className = "shift-top";
  const time = document.createElement("span");
  time.className = "shift-time";
  time.textContent = `${formatTime(shift.start)} – ${formatTime(shift.end)}`;
  top.appendChild(time);
  const label = STATUS_LABELS[shift.status];
  if (label) {
    const badge = document.createElement("span");
    badge.className = `badge badge-${shift.status}`;
    badge.textContent = label;
    top.appendChild(badge);
  }

  const meta = document.createElement("div");
  meta.className = "shift-meta";
  const role = document.createElement("span");
  role.className = "role";
  role.textContent = shift.role;
  meta.append(role, ` · ${whoText(shift)}`);
  if (isInvited(shift.assignedTo)) {
    const invite = document.createElement("span");
    invite.className = "tag tag-invited";
    invite.textContent = "Invite pending";
    meta.append(" ", invite);
  }

  const actions = document.createElement("div");
  actions.className = "card-actions";
  card.append(top, meta, actions);

  const details = dropDetails(shift);
  if (details) {
    card.insertBefore(details, actions); // put it just above the buttons
  }

  // Did the current user drop this shift, with nobody claiming it yet?
  const droppedByMe = needsCover(shift) && shift.droppedBy === currentUser;

  if (shift.status === "scheduled" && shift.assignedTo === currentUser) {
    addButton(actions, "Drop", () => openDropPanel(shift.id), false);
  }
  if (droppedByMe) {
    addButton(actions, "Cancel drop", () => handleCancelDropClick(shift.id), false);
  }
  if (showClaim && needsCover(shift) && !droppedByMe && shift.assignedTo !== currentUser && hasRole(currentUser, shift.role)) {
    // isUnavailableFor is yours (js/shifts.js). Instead of a Claim that would be refused, say why.
    let reason = "";
    if (isUnavailableFor(currentEmployee(), shift)) {
      reason = "You marked this time unavailable";
    } else if (hasOverlap(currentUser, shift, shifts)) {
      reason = "You already work at that time";
    }
    if (reason !== "") {
      const note = document.createElement("span");
      note.className = "unavailable-note";
      note.textContent = reason;
      actions.appendChild(note);
    } else {
      addButton(actions, "Claim", () => handleClaimClick(shift.id), true);
    }
  }
  if (shift.status === "pending" && currentUser === "Manager") {
    addButton(actions, "Approve", () => handleApproveClick(shift.id), true);
    addButton(actions, "Decline", () => handleDeclineClick(shift.id), false);
  }
  if (isManager()) {
    addButton(actions, "Edit", () => openEditShiftForm(shift.id), false);
    addButton(actions, "Remove", () => openRemovePanel(shift.id), false);
  }

  if (actions.children.length === 0) {
    actions.remove(); // no buttons, so no empty space
  }
  return card;
}

// Manager only: who dropped the shift, whether it was an emergency, and why.
// Returns null (nothing to show) for everyone else.
function dropDetails(shift) {
  const isDropped = needsCover(shift) || shift.status === "pending";
  if (currentUser !== "Manager" || !shift.droppedBy || !isDropped) {
    return null;
  }

  // The reason was typed by a person, so it goes in with textContent, never innerHTML.
  // textContent shows text exactly as typed: "<b>" appears as the letters <b>,
  // instead of being treated as HTML.
  const box = document.createElement("div");
  box.className = "drop-info";

  const who = document.createElement("span");
  who.textContent = `Dropped by ${shift.droppedBy}`;

  const tag = document.createElement("span");
  tag.className = shift.dropWasEmergency ? "tag tag-emergency" : "tag tag-regular";
  tag.textContent = shift.dropWasEmergency ? "Emergency" : "Regular drop";

  const reason = document.createElement("div");
  reason.className = "drop-reason";
  reason.textContent = `Reason: ${shift.dropReason}`;

  box.append(who, " ", tag, reason); // append() can add several things at once
  return box;
}

function addButton(parent, text, onClick, isPrimary) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  if (isPrimary) {
    button.className = "btn-primary";
  }
  // addEventListener runs onClick every time this button is clicked.
  button.addEventListener("click", onClick);
  parent.appendChild(button);
}

// Does this group involve the current user (their shift, their claim or their drop)?
function groupInvolvesMe(group) {
  return group.shifts.some((s) =>
    s.assignedTo === currentUser || s.claimedBy === currentUser || s.droppedBy === currentUser);
}

// Several spots for the same shift, as one card that opens to show each person.
// <details> and <summary> are built into HTML: clicking the summary opens and closes it.
function shiftGroupCard(group) {
  const first = group.shifts[0];
  const filled = filledCount(group);
  const total = group.shifts.length;

  const box = document.createElement("details");
  box.className = "shift-group";
  if (group.shifts.some(needsCover)) {
    box.classList.add("has-cover");
  }

  const summary = document.createElement("summary");
  const top = document.createElement("div");
  top.className = "shift-top";
  const time = document.createElement("span");
  time.className = "shift-time";
  time.textContent = `${formatTime(first.start)} – ${formatTime(first.end)}`;
  top.appendChild(time);
  if (group.shifts.some(needsCover)) {
    const badge = document.createElement("span");
    badge.className = "badge badge-open";
    badge.textContent = "Needs cover";
    top.appendChild(badge);
  }
  const meta = document.createElement("div");
  meta.className = "shift-meta";
  const role = document.createElement("span");
  role.className = "role";
  role.textContent = first.role;
  meta.append(role, ` · ${filled} of ${total} filled`);
  summary.append(top, meta);
  box.appendChild(summary);

  const spots = document.createElement("div");
  spots.className = "group-spots";
  for (const shift of group.shifts) {
    spots.appendChild(shiftCard(shift, false));
  }
  box.appendChild(spots);

  // Open if the person opened it before, or if it's theirs (unless they closed it).
  box.open = openGroupKeys.has(group.key) ||
    (groupInvolvesMe(group) && !closedGroupKeys.has(group.key));

  // "toggle" fires after it opens or closes; remember which, for the next render().
  box.addEventListener("toggle", () => {
    if (box.open) {
      openGroupKeys.add(group.key);
      closedGroupKeys.delete(group.key);
    } else {
      openGroupKeys.delete(group.key);
      closedGroupKeys.add(group.key);
    }
  });
  return box;
}

// Adds shift cards to parent. On the schedule, spots of the same shift share one grouped
// card. On Available Shifts (showClaim), each spot keeps its own card, so Claim is one tap.
function appendShiftCards(parent, list, showClaim) {
  if (showClaim) {
    for (const shift of list) {
      parent.appendChild(shiftCard(shift, true));
    }
    return;
  }
  for (const group of groupShifts(list)) {
    if (group.shifts.length === 1) {
      parent.appendChild(shiftCard(group.shifts[0], false));
    } else {
      parent.appendChild(shiftGroupCard(group));
    }
  }
}

// Shifts grouped under day headings, in time order. Days with no shifts are skipped.
// Used by List view and by the Available Shifts tab.
function renderDayGroups(container, list, showClaim) {
  container.innerHTML = "";
  const sorted = sortByDateAndTime(list);
  // Each date once, in order. new Set(...) drops repeats; [... ] turns it back into a list.
  const dates = [...new Set(sorted.map((s) => s.date))];

  for (const date of dates) {
    const group = document.createElement("section");
    group.className = "day-group";
    group.dataset.date = date; // becomes data-date="2026-12-22" in the HTML

    const heading = document.createElement("h2");
    heading.textContent = formatDay(parseDate(date));
    if (date === todayText()) {
      heading.textContent += " · Today";
    }
    const draft = draftTag(date);
    if (draft) {
      heading.append(" ", draft);
    }
    group.appendChild(heading);
    appendShiftCards(group, sorted.filter((s) => s.date === date), showClaim);
    container.appendChild(group);
  }
}


// ===== The three Schedule views =====

function renderList() {
  const view = document.getElementById("schedule-view");
  view.className = "list-view";
  renderDayGroups(view, shiftsForViewer(), false);

  // Jump to focusDate, or the next day after it that has shifts.
  if (scrollListToFocus) {
    scrollListToFocus = false;
    const target = toDateText(focusDate);
    for (const group of view.querySelectorAll(".day-group")) {
      if (group.dataset.date >= target) {
        group.scrollIntoView({ block: "start" });
        break; // stop the loop: we found it
      }
    }
  }
}

function renderWeek() {
  const view = document.getElementById("schedule-view");
  view.className = "week-grid";
  view.innerHTML = "";

  const monday = startOfWeek(focusDate);
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const dateText = toDateText(date);

    const column = document.createElement("section");
    column.className = "week-day";
    if (dateText === todayText()) {
      column.classList.add("is-today");
    }

    const heading = document.createElement("h3");
    heading.textContent = formatDay(date);
    const draft = draftTag(dateText);
    if (draft) {
      heading.append(" ", draft);
    }
    column.appendChild(heading);

    if (isManager()) {
      const addButtonForDay = document.createElement("button");
      addButtonForDay.type = "button";
      addButtonForDay.className = "add-day-btn";
      addButtonForDay.textContent = "+ Add";
      addButtonForDay.setAttribute("aria-label", `Add a shift on ${formatDay(date)}`);
      addButtonForDay.addEventListener("click", () => openAddShiftForm(dateText));
      column.appendChild(addButtonForDay);
    }

    const dayShifts = shiftsOn(dateText);
    if (dayShifts.length === 0) {
      column.insertAdjacentHTML("beforeend", `<p class="empty">No shifts</p>`);
    }
    appendShiftCards(column, dayShifts, false);
    view.appendChild(column);
  }
}

function renderMonth() {
  const view = document.getElementById("schedule-view");
  view.className = "month-grid";
  view.innerHTML = "";

  for (const name of WEEKDAY_NAMES) {
    view.insertAdjacentHTML("beforeend", `<div class="month-weekday">${name}</div>`);
  }

  const year = focusDate.getFullYear();
  const month = focusDate.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const lastOfMonth = new Date(year, month + 1, 0); // "day 0" of next month = last day of this one

  // Fill whole weeks, Monday to Sunday, so the grid has no gaps.
  let date = startOfWeek(firstOfMonth);
  const end = addDays(startOfWeek(lastOfMonth), 6);
  while (date <= end) {
    view.appendChild(monthDayCell(date, month));
    date = addDays(date, 1);
  }
}

// One day in the month grid. Phones see colored dots; laptops see short chips.
// Tapping a day opens List view at that day, or, for the manager, the Add shift panel.
function monthDayCell(date, month) {
  const dateText = toDateText(date);
  const dayShifts = shiftsOn(dateText);
  const coverCount = dayShifts.filter(needsCover).length;

  const cell = document.createElement("button");
  cell.type = "button";
  cell.className = "month-day";
  if (date.getMonth() !== month) {
    cell.classList.add("other-month");
  }
  if (dateText === todayText()) {
    cell.classList.add("is-today");
  }
  // Screen readers read this instead of the dots.
  cell.setAttribute("aria-label", `${formatDay(date)}: ${dayShifts.length} shifts, ${coverCount} need cover`);

  // Built with textContent, because chips can show people's names.
  const dayNumber = document.createElement("span");
  dayNumber.className = "day-number";
  dayNumber.textContent = date.getDate();
  const dots = document.createElement("span");
  dots.className = "dots";
  for (const shift of dayShifts) {
    const dot = document.createElement("span");
    dot.className = `dot status-${shift.status}`;
    dots.appendChild(dot);
  }
  cell.append(dayNumber, dots);
  const draft = draftTag(dateText);
  if (draft) {
    cell.appendChild(draft);
    cell.setAttribute("aria-label", `${cell.getAttribute("aria-label")}, draft`);
  }
  if (coverCount > 0) {
    const flag = document.createElement("span");
    flag.className = "cover-flag";
    flag.textContent = "Cover";
    cell.appendChild(flag);
  }

  // One chip per shift, or per group: "10:30 AM Kitchen 2/3".
  const chips = document.createElement("span");
  chips.className = "chips";
  for (const group of groupShifts(dayShifts)) {
    const first = group.shifts[0];
    const chip = document.createElement("span");
    if (group.shifts.length === 1) {
      chip.className = `chip status-${first.status}`;
      chip.textContent = `${formatTime(first.start)} ${STATUS_LABELS[first.status] || first.assignedTo}`;
    } else {
      const cover = group.shifts.some(needsCover);
      chip.className = `chip status-${cover ? "open" : "scheduled"}`;
      const role = document.createElement("span");
      role.className = "role"; // CSS capitalizes it: "Kitchen"
      role.textContent = first.role;
      chip.append(`${formatTime(first.start)} `, role, ` ${filledCount(group)}/${group.shifts.length}`);
    }
    chips.appendChild(chip);
  }
  cell.appendChild(chips);

  cell.addEventListener("click", () => {
    if (isManager()) {
      openAddShiftForm(dateText);
      return;
    }
    focusDate = date;
    currentView = "list";
    scrollListToFocus = true;
    render();
  });
  return cell;
}


// ===== Available Shifts tab =====

function renderAvailable() {
  const container = document.getElementById("available-list");
  const list = shiftsForViewer().filter((s) => needsCover(s) || s.status === "pending");
  if (list.length === 0) {
    container.innerHTML = `<p class="empty">No shifts need cover right now.</p>`;
    return;
  }
  renderDayGroups(container, list, true);
}


// ===== Redraw everything from the current state =====
// Every click changes a state variable and then calls render().

function render() {
  upcomingPeriod = findUpcomingPeriod(periods, scheduleSettings, todayText());
  // Employees get My Availability; the manager gets Team Availability in its place.
  // If "Viewing as" just changed, swap to the matching tab.
  if (isManager() && currentTab === "my-availability") {
    currentTab = "team-availability";
  } else if (!isManager() && currentTab === "team-availability") {
    currentTab = "my-availability";
  } else if (!isManager() && (currentTab === "manage" || currentTab === "builder")) {
    currentTab = "schedule"; // employees don't have these tabs
  }
  for (const tab of document.querySelectorAll(".tab")) {
    tab.setAttribute("aria-selected", tab.dataset.tab === currentTab);
  }
  document.querySelector('[data-tab="my-availability"]').hidden = isManager();
  document.querySelector('[data-tab="team-availability"]').hidden = !isManager();
  document.querySelector('[data-tab="builder"]').hidden = !isManager();
  document.querySelector('[data-tab="manage"]').hidden = !isManager();
  document.getElementById("builder-tab").hidden = currentTab !== "builder";
  document.getElementById("manage-tab").hidden = currentTab !== "manage";
  document.getElementById("schedule-tab").hidden = currentTab !== "schedule";
  document.getElementById("available-tab").hidden = currentTab !== "available";
  document.getElementById("my-availability-tab").hidden = currentTab !== "my-availability";
  document.getElementById("team-availability-tab").hidden = currentTab !== "team-availability";

  // [data-view] picks only the Schedule tab's List/Week/Month buttons.
  for (const button of document.querySelectorAll("[data-view]")) {
    button.setAttribute("aria-pressed", button.dataset.view === currentView);
  }
  document.getElementById("date-nav").hidden = currentView === "list";
  document.getElementById("schedule-legend").hidden = currentView === "list";
  document.getElementById("add-shift-btn").hidden = !isManager();

  if (currentView === "list") {
    renderList();
  } else if (currentView === "week") {
    renderWeek();
  } else {
    renderMonth();
  }
  updateRangeLabel();
  renderAvailable();
  if (isManager()) {
    renderTeamAvailability();
    renderBuilder();
    renderManage();
    renderScheduleSettings();
  } else {
    renderMyAvailability();
  }

  renderConfirmation();
  renderPublishReminder();
  renderDayList();

  const coverCount = shiftsForViewer().filter(needsCover).length;
  document.getElementById("available-count").textContent = coverCount > 0 ? coverCount : "";
}

function updateRangeLabel() {
  const label = document.getElementById("range-label");
  if (currentView === "week") {
    const monday = startOfWeek(focusDate);
    const sunday = addDays(monday, 6);
    const short = { month: "short", day: "numeric" };
    label.textContent = `${monday.toLocaleDateString("en-US", short)} – ${sunday.toLocaleDateString("en-US", short)}, ${sunday.getFullYear()}`;
  } else if (currentView === "month") {
    label.textContent = focusDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }
}

// Prev (-1) and Next (+1) move one week or one month.
function moveFocus(step) {
  if (currentView === "week") {
    focusDate = addDays(focusDate, 7 * step);
  } else {
    focusDate = new Date(focusDate.getFullYear(), focusDate.getMonth() + step, 1);
  }
  render();
}


// ===== Availability (phase 4) =====
// The rules (adding, removing, "is this person unavailable?") are in js/shifts.js.
// This part draws the two tabs: My Availability (employees) and Team Availability (manager).

// The calendars start on the month the upcoming period starts.
// Every period, for deciding which dates are late or closed: the started ones, plus the upcoming
// one, which might not be started yet.
function availabilityPeriods() {
  return [...periods, upcomingPeriod];
}

// The period employees mark availability for. render() works it out again on every redraw,
// because the manager can start new periods.
let upcomingPeriod = findUpcomingPeriod(periods, scheduleSettings, todayText());
const periodFirstMonth = new Date(parseDate(upcomingPeriod.start).getFullYear(), parseDate(upcomingPeriod.start).getMonth(), 1);
let myAvailView = "month";              // My Availability: "list" or "month"
let myAvailMonth = periodFirstMonth;    // which month My Availability shows
const selectedDays = new Set();         // "YYYY-MM-DD" days the employee has tapped
let teamView = isLaptop ? "month" : "list"; // Team Availability: "list" or "month"
let teamMonth = periodFirstMonth;       // which month the team Month view shows
let availabilityEdit = null;            // the entry being edited, as { entry, kind }, or null
let availabilityPlan = null;            // what the preview panel is showing (from planAvailability), or null
let dayListDate = null;                 // the day the day list panel is open for, or null
const hiddenPeople = new Set();         // names the manager unticked in the filters

// "2027-01-04" → "Mon, Jan 4"
function dayText(dateText) {
  return formatDay(parseDate(dateText));
}

// Everyone whose availability the manager can look at (all staff, not the manager).
function availabilityStaff() {
  return employees.filter((e) => e.name !== "Manager");
}

// The banner at the top of both tabs: what period, when it's due, and whether it's closed.
// Returns { text, kind } where kind is "on-time", "late" or "closed" (used for the color).
function availabilityStatus() {
  const period = periodText();
  const due = dayText(availabilityDueDate(upcomingPeriod, availabilitySettings));
  if (!isPastDue(upcomingPeriod, availabilitySettings, todayText())) {
    return { text: `Availability for ${period} is due ${due}.`, kind: "on-time" };
  }
  if (availabilitySettings.allowLateChanges) {
    return { text: `Availability for ${period} was due ${due}. Changes are still allowed, but they're marked late.`, kind: "late" };
  }
  return { text: `Availability for ${period} closed on ${due}. Ask the manager if something changes.`, kind: "closed" };
}

function showBanner(id) {
  const banner = document.getElementById(id);
  const status = availabilityStatus();
  banner.textContent = status.text;
  banner.className = `avail-banner banner-${status.kind}`;
}

function lateTag() {
  const tag = document.createElement("span");
  tag.className = "tag tag-late";
  tag.textContent = "Late";
  return tag;
}

// "Mon, Jan 11 – Sun, Jan 24"
function periodText() {
  return `${dayText(upcomingPeriod.start)} – ${dayText(periodEndDate(upcomingPeriod))}`;
}

// ----- Confirming availability -----

// The employee's Confirm box on My Availability, and the reminder on the other tabs.
function renderConfirmation() {
  const person = currentEmployee();
  const status = isManager() ? "confirmed" : confirmationStatus(person, upcomingPeriod); // yours (js/shifts.js)
  const due = dayText(availabilityDueDate(upcomingPeriod, availabilitySettings));
  const isLate = isPastDue(upcomingPeriod, availabilitySettings, todayText());
  const request = isLate
    ? `Your availability for ${periodText()} isn't confirmed. It was due ${due}, so confirming now is marked late.`
    : `Please confirm your availability for ${periodText()} by ${due}.`;

  const reminder = document.getElementById("confirm-reminder");
  reminder.hidden = status !== "missing" || currentTab === "my-availability";
  reminder.classList.toggle("banner-late", isLate);
  document.getElementById("confirm-reminder-text").textContent = request;
  if (isManager()) {
    return;
  }

  const box = document.getElementById("confirm-box");
  const text = document.getElementById("confirm-text");
  const button = document.getElementById("confirm-btn");
  box.classList.toggle("is-confirmed", status !== "missing");
  button.hidden = status !== "missing";
  button.textContent = `Confirm availability for ${periodText()}`;
  if (status === "missing") {
    text.textContent = `${request} Mark any times below first. If there are none, just confirm.`;
  } else {
    const confirmation = person.confirmations.find((c) => c.periodStart === upcomingPeriod.start);
    text.textContent = `✓ You confirmed your availability for ${periodText()} on ${dayText(confirmation.confirmedOn)}.`;
    if (status === "late") {
      text.append(" ", lateTag());
    }
  }
}

// The manager's list of who has and hasn't confirmed. It shows everyone, whatever the filters say.
function renderTeamConfirmed() {
  const box = document.getElementById("team-confirmed");
  const staff = availabilityStaff();
  const groups = { missing: [], late: [], confirmed: [] };
  for (const person of staff) {
    groups[confirmationStatus(person, upcomingPeriod)].push(person);
  }
  const heading = document.createElement("h3");
  heading.textContent = `Confirmed for ${periodText()}: ${staff.length - groups.missing.length} of ${staff.length}`;
  box.replaceChildren(heading);

  const nameAndDate = (person) => {
    const confirmation = person.confirmations.find((c) => c.periodStart === upcomingPeriod.start);
    return `${person.name} (${dayText(confirmation.confirmedOn)})`;
  };
  const nameOnly = (person) => person.name + (person.status === "invited" ? " (invite pending)" : "");
  const addLine = (title, people, describe, isLate) => {
    if (people.length === 0) {
      return;
    }
    const line = document.createElement("p");
    line.className = "confirm-line";
    const words = document.createElement("strong");
    words.textContent = `${title}: `;
    line.append(words, people.map(describe).join(", "));
    if (isLate) {
      line.append(" ", lateTag());
    }
    box.appendChild(line);
  };
  addLine("✕ Not yet", groups.missing, nameOnly, false);
  addLine("✓ Confirmed late", groups.late, nameAndDate, true);
  addLine("✓ Confirmed", groups.confirmed, nameAndDate, false);
}

// ----- My Availability (employee) -----

function selectedDatesList() {
  return [...selectedDays].sort(); // "YYYY-MM-DD" sorts by date as text
}

function clearDaySelection() {
  selectedDays.clear();
}

// Empties the dates, repeat and note after saving. Leaves Unavailable/Preferred and the
// times alone, because the next entry is often similar.
function clearAvailabilityForm() {
  clearDaySelection();
  for (const id of ["avail-from", "avail-to", "avail-until", "avail-note"]) {
    document.getElementById(id).value = "";
  }
  document.getElementById("avail-repeat").checked = false;
}

// Puts the whole form back to how it starts: Unavailable, All day and empty boxes.
function resetAvailabilityForm() {
  availabilityEdit = null;
  clearDaySelection();
  document.getElementById("avail-form").reset();
  hideAvailError();
}

// Edit: fills the form in from an entry. Saving goes to handleEditAvailabilitySubmit.
function startAvailabilityEdit(entry, kind) {
  resetAvailabilityForm();
  availabilityEdit = { entry, kind };
  // Only dates that can still change, so a repeat that has started continues from its next date.
  const { open } = splitDates(entry, availabilityPeriods(), availabilitySettings, todayText());
  document.getElementById(kind === "preferred" ? "avail-kind-preferred" : "avail-kind-off").checked = true;
  document.getElementById("avail-from").value = open[0];
  if (entry.start !== null) {
    document.getElementById("avail-part-day").checked = true;
    document.getElementById("avail-start").value = entry.start;
    document.getElementById("avail-end").value = entry.end;
  }
  if (open.length > 1) {
    document.getElementById("avail-repeat").checked = true;
    document.getElementById("avail-until").value = entry.repeatUntil;
  }
  document.getElementById("avail-note").value = entry.note || "";
  render();
  document.getElementById("avail-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

// Written by Claude. Like handleMarkAvailabilitySubmit, but the plan replaces the entry being edited.
function handleEditAvailabilitySubmit() {
  try {
    openPreview(planAvailability(currentEmployee(), readAvailabilityKind(), readAvailabilityEntries(),
      availabilityEdit, availabilityPeriods(), availabilitySettings, todayText()));
  } catch (error) {
    showAvailError(friendlyWarning(error.message));
  }
}

// ----- The preview: what will change, before it's saved -----

// Shows a plan from planAvailability (js/shifts.js). Confirm saves it; Go back forgets it.
function openPreview(plan) {
  availabilityPlan = plan;
  const list = document.getElementById("preview-list");
  list.replaceChildren();
  for (const change of plan.changes) {
    const isPreferred = change.kind === "preferred";
    const item = document.createElement("li");
    const mark = document.createElement("span");
    mark.className = isPreferred ? "preferred-mark" : "off-mark";
    mark.textContent = isPreferred ? "✓" : "✕";
    const text = document.createElement("span");
    text.textContent = changeText(change, dayText); // textContent, because it can include a note
    item.append(mark, text);
    list.appendChild(item);
  }

  const skipped = document.getElementById("preview-skipped");
  skipped.hidden = plan.skipped.length === 0;
  skipped.textContent = `Skipped, because availability is closed: ${plan.skipped.map(dayText).join("; ")}.`;

  const nothingChanges = plan.changes.length === 0;
  document.getElementById("preview-message").textContent = nothingChanges
    ? "These times are already marked, so nothing would change."
    : "Nothing is saved until you confirm.";
  document.getElementById("preview-confirm").hidden = nothingChanges;
  document.getElementById("preview-error").hidden = true;
  document.getElementById("preview-dialog").showModal();
}

// Closes the preview and forgets the plan. The form stays filled in.
function closePreview() {
  availabilityPlan = null;
  document.getElementById("preview-dialog").close();
}

function showPreviewError(message) {
  const error = document.getElementById("preview-error");
  error.textContent = message;
  error.hidden = false;
}

// After saving: an edit is over, so reset the whole form. After adding, keep the times and
// Unavailable/Preferred, because the next entry is often similar.
function finishAvailabilityForm() {
  if (availabilityEdit) {
    resetAvailabilityForm();
  } else {
    clearAvailabilityForm();
  }
}

// Tells the employee which dates didn't change because they're closed.
// An empty list hides the message.
function showSkippedDates(dates) {
  const message = document.getElementById("avail-skipped");
  message.hidden = dates.length === 0;
  if (dates.length > 0) {
    message.textContent = `Skipped, because availability is closed: ${dates.map(dayText).join("; ")}. Your other dates were changed.`;
    message.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

// "unavailable" or "preferred", from the toggle at the top of the form.
function readAvailabilityKind() {
  return document.getElementById("avail-kind-preferred").checked ? "preferred" : "unavailable";
}

// Reads the All day / Part of the day choice.
// Returns { start: null, end: null } for all day, or { start: "09:00", end: "12:00" }.
function readAvailabilityForm() {
  if (document.getElementById("avail-all-day").checked) {
    return { start: null, end: null };
  }
  const start = document.getElementById("avail-start").value; // "" if left empty
  const end = document.getElementById("avail-end").value;
  if (!start || !end) {
    throw new Error("Pick a start and end time");
  }
  return { start, end };
}

// The days the form is about: the tapped days, or every day from From to To.
// Throws if the range is bad.
function readAvailabilityDates() {
  const from = document.getElementById("avail-from").value;
  const to = document.getElementById("avail-to").value;
  if (document.getElementById("avail-repeat").checked && from) {
    return [from]; // a repeat starts on From; Until says where it ends
  }
  if (from || to) {
    return datesInRange(from, to, [0, 1, 2, 3, 4, 5, 6]); // every weekday
  }
  return selectedDatesList();
}

// Everything in the form, as a list of entries ready for planAvailability:
// [{ date, start, end, repeatUntil, note }], one per day (or one per weekly repeat).
// Throws an Error with a message for the form if something is missing.
function readAvailabilityEntries() {
  const dates = readAvailabilityDates();
  if (dates.length === 0) {
    throw new Error("Tap a day on the calendar, or pick a From date");
  }
  const { start, end } = readAvailabilityForm();
  let repeatUntil = null;
  if (document.getElementById("avail-repeat").checked) {
    repeatUntil = document.getElementById("avail-until").value;
    if (!repeatUntil) {
      throw new Error("Pick the date the repeat ends");
    }
  }
  const note = document.getElementById("avail-note").value.trim();
  return dates.map((date) => ({ date, start, end, repeatUntil, note }));
}

function showAvailError(message) {
  const error = document.getElementById("avail-error");
  error.textContent = message;
  error.hidden = false;
}

// Hides the messages from the last thing they did: the error and any skipped dates.
function hideAvailError() {
  document.getElementById("avail-error").hidden = true;
  document.getElementById("avail-skipped").hidden = true;
}

function showAvailListError(message) {
  const error = document.getElementById("avail-list-error");
  error.textContent = message;
  error.hidden = false;
}

function myShiftsOn(dateText) {
  return shiftsOn(dateText).filter((s) => s.assignedTo === currentUser);
}

function renderMyAvailability() {
  const person = currentEmployee();
  showBanner("my-avail-banner");

  for (const button of document.querySelectorAll("[data-my-view]")) {
    button.setAttribute("aria-pressed", button.dataset.myView === myAvailView);
  }
  document.getElementById("my-avail-nav").hidden = myAvailView !== "month";
  document.getElementById("my-avail-month-view").hidden = myAvailView !== "month";
  document.getElementById("my-avail-list-view").hidden = myAvailView !== "list";

  document.getElementById("my-avail-month").textContent =
    myAvailMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const grid = document.getElementById("my-avail-calendar");
  grid.innerHTML = "";
  for (const name of WEEKDAY_NAMES) {
    grid.insertAdjacentHTML("beforeend", `<div class="month-weekday">${name}</div>`);
  }
  const year = myAvailMonth.getFullYear();
  const month = myAvailMonth.getMonth();
  let date = startOfWeek(new Date(year, month, 1));
  const end = addDays(startOfWeek(new Date(year, month + 1, 0)), 6);
  while (date <= end) {
    grid.appendChild(myAvailDayCell(person, date, month));
    date = addDays(date, 1);
  }

  renderAvailabilityForm();
  renderMyAvailabilityList(person);
}

// The parts of the form that change with what's picked.
function renderAvailabilityForm() {
  const kind = readAvailabilityKind();
  const repeats = document.getElementById("avail-repeat").checked;
  document.getElementById("avail-submit").textContent = availabilityEdit ? "Save changes" : `Mark ${kind}`;
  document.getElementById("avail-clear").textContent = availabilityEdit ? "Cancel edit" : "Clear";
  const editing = document.getElementById("avail-editing");
  editing.hidden = !availabilityEdit;
  if (availabilityEdit) {
    const { entry } = availabilityEdit;
    editing.textContent = entry.repeatUntil
      ? `Editing: ${repeatText(entry)}. Past dates stay as they are.`
      : `Editing: ${dayText(entry.date)}, ${entryTimeText(entry)}`;
  }
  document.getElementById("avail-to-field").hidden = repeats;
  document.getElementById("avail-until-field").hidden = !repeats;
  document.getElementById("avail-times").hidden = document.getElementById("avail-all-day").checked;

  let dates = [];
  try {
    dates = readAvailabilityDates();
  } catch (error) {
    // A bad range: the error shows when they press the button.
  }
  const selected = document.getElementById("avail-selected");
  if (dates.length === 0) {
    selected.textContent = `No days picked yet. ${myAvailView === "month" ? "Tap days on the calendar, or enter" : "Enter"} dates below.`;
  } else {
    const shown = dates.slice(0, 5).map(dayText).join(", ");
    const more = dates.length > 5 ? ` and ${dates.length - 5} more` : "";
    selected.textContent = `${dates.length} ${dates.length === 1 ? "day" : "days"} picked: ${shown}${more}${repeats ? ", repeating weekly" : ""}`;
  }

  // Unavailable only: a reminder about shifts on those days.
  const note = document.getElementById("avail-shift-note");
  const working = kind === "unavailable" ? formShifts(dates) : [];
  note.hidden = working.length === 0;
  if (working.length > 0) {
    const lines = working.slice(0, 5).map((s) => `You work ${timeRangeText(s.start, s.end)} on ${dayText(s.date)}.`);
    if (working.length > 5) {
      lines.push(`…and ${working.length - 5} more shifts.`);
    }
    lines.push(`Marking yourself unavailable doesn't drop ${working.length === 1 ? "it" : "them"}. To get out of a shift, use Drop on the Schedule tab.`);
    note.textContent = lines.join("\n");
  }
}

// My shifts on the days the form covers, including every week of a repeat.
function formShifts(dates) {
  const until = document.getElementById("avail-until").value;
  if (document.getElementById("avail-repeat").checked && until) {
    try {
      const repeats = dates.map((date) => ({ date, repeatUntil: until }));
      repeats.forEach(checkRepeat); // a bad end date throws, before we list any weeks
      if (until <= lastMarkableDate(todayText())) {
        dates = repeats.flatMap(entryDates); // flatMap: one list of every week of every repeat
      }
    } catch (error) {
      // Just check the days themselves; the error shows when they press the button.
    }
  }
  let times;
  try {
    times = readAvailabilityForm();
  } catch (error) {
    return []; // Part of the day, but no times yet
  }
  return dates.flatMap((date) => myShiftsDuring(date, times));
}

// My shifts on a day that overlap a time window (or any shift, if the window is the whole day).
function myShiftsDuring(dateText, times) {
  return myShiftsOn(dateText).filter((s) =>
    times.start === null || (times.start < s.end && s.start < times.end));
}

// The same time can be on one day twice (a repeat, plus a day with its own note). The calendars
// say it once.
function uniqueTimes(entries) {
  return entries.filter((entry, i) =>
    entries.findIndex((e) => e.start === entry.start && e.end === entry.end) === i);
}

// A person's entries on one day, repeats included: { off: [...], preferred: [...] }.
function entriesOn(person, dateText) {
  return {
    off: (person.unavailable || []).filter((u) => entryCoversDate(u, dateText)),
    preferred: (person.preferred || []).filter((p) => entryCoversDate(p, dateText)),
  };
}

// One day on the My Availability calendar. Tapping it selects or deselects it.
function myAvailDayCell(person, date, month) {
  const dateText = toDateText(date);
  const entries = entriesOn(person, dateText);
  const working = myShiftsOn(dateText);
  const isPast = dateText < todayText();

  const cell = document.createElement("button");
  cell.type = "button";
  cell.className = "month-day avail-day";
  if (date.getMonth() !== month) cell.classList.add("other-month");
  if (dateText === todayText()) cell.classList.add("is-today");
  if (isInPeriod(dateText, upcomingPeriod)) cell.classList.add("in-period");
  // Red outline if off at all that day, green if only preferred.
  if (entries.off.length > 0) cell.classList.add("is-off");
  else if (entries.preferred.length > 0) cell.classList.add("is-preferred");
  // aria-pressed tells screen readers this button is "on" (selected) or "off".
  cell.setAttribute("aria-pressed", selectedDays.has(dateText));
  cell.disabled = isPast || dateText > lastMarkableDate(todayText()); // at most a year ahead

  const dayNumber = document.createElement("span");
  dayNumber.className = "day-number";
  dayNumber.textContent = date.getDate();
  cell.appendChild(dayNumber);

  if (selectedDays.has(dateText)) {
    const picked = document.createElement("span");
    picked.className = "selected-label";
    picked.textContent = "Selected";
    cell.appendChild(picked);
  }
  // One line per entry: "✕ Off 1:25–3:00 PM" or "✓ Prefers all day".
  for (const entry of uniqueTimes(entries.off)) {
    const off = document.createElement("span");
    off.className = "off-label";
    off.textContent = `✕ Off ${entryTimeText(entry)}`;
    cell.appendChild(off);
  }
  for (const entry of uniqueTimes(entries.preferred)) {
    const preferred = document.createElement("span");
    preferred.className = "preferred-label";
    preferred.textContent = `✓ Prefers ${entryTimeText(entry)}`;
    cell.appendChild(preferred);
  }
  if (working.length > 0) {
    const mark = document.createElement("span");
    mark.className = "shift-mark";
    mark.textContent = "Shift";
    cell.appendChild(mark);
  }

  let label = formatDay(date);
  if (entries.off.length > 0) label += `, unavailable ${entries.off.map(entryTimeText).join(", ")}`;
  if (entries.preferred.length > 0) label += `, preferred ${entries.preferred.map(entryTimeText).join(", ")}`;
  if (working.length > 0) label += ", you have a shift";
  cell.setAttribute("aria-label", label);

  cell.addEventListener("click", () => {
    // A Set's .has() checks, .delete() removes, .add() adds.
    if (selectedDays.has(dateText)) {
      selectedDays.delete(dateText);
    } else {
      selectedDays.add(dateText);
    }
    // Tapped days and typed dates are two ways to pick; the last one used wins.
    document.getElementById("avail-from").value = "";
    document.getElementById("avail-to").value = "";
    hideAvailError();
    render();
  });
  return cell;
}

// "Mar 30", with the year added if it isn't the same year as the entry starts.
function untilText(entry) {
  const options = { month: "short", day: "numeric" };
  if (entry.repeatUntil.slice(0, 4) !== entry.date.slice(0, 4)) {
    options.year = "numeric";
  }
  return parseDate(entry.repeatUntil).toLocaleDateString("en-US", options);
}

// "Every Tuesday 9:00 AM–12:00 PM, until Mar 30 (except Tue, Jan 12)"
function repeatText(entry) {
  const weekday = parseDate(entry.date).toLocaleDateString("en-US", { weekday: "long" });
  const skipped = entry.skipDates || [];
  let except = "";
  if (skipped.length > 0) {
    const more = skipped.length > 4 ? ` and ${skipped.length - 4} more` : "";
    except = ` (except ${skipped.slice(0, 4).map(dayText).join("; ")}${more})`;
  }
  return `Every ${weekday} ${entryTimeText(entry)}, until ${untilText(entry)}${except}`;
}

// List view: my unavailable and preferred times that aren't over yet, in date order,
// each with Remove (unless the period is closed).
function renderMyAvailabilityList(person) {
  const list = document.getElementById("my-avail-list");
  list.innerHTML = "";
  const rows = [
    ...(person.unavailable || []).map((entry) => ({ entry, kind: "unavailable" })),
    ...(person.preferred || []).map((entry) => ({ entry, kind: "preferred" })),
  ]
    .filter((row) => entryLastDate(row.entry) >= todayText())
    .sort((a, b) => (a.entry.date + (a.entry.start || "")).localeCompare(b.entry.date + (b.entry.start || "")));
  if (rows.length === 0) {
    list.innerHTML = `<li class="empty">Nothing marked. You're available every day.</li>`;
    return;
  }
  for (const { entry, kind } of rows) {
    list.appendChild(myAvailabilityItem(entry, kind));
  }
}

function myAvailabilityItem(entry, kind) {
  const item = document.createElement("li");
  const text = document.createElement("div");
  text.className = "avail-entry";
  const tag = document.createElement("span");
  tag.className = kind === "preferred" ? "tag tag-preferred" : "tag tag-off";
  tag.textContent = kind === "preferred" ? "✓ Preferred" : "✕ Unavailable";
  const when = document.createElement("strong");
  when.textContent = entry.repeatUntil ? repeatText(entry) : dayText(entry.date);
  text.append(tag, " ", when);
  if (!entry.repeatUntil) {
    text.append(` · ${capitalize(entryTimeText(entry))}`);
  }
  if (entry.late) {
    text.append(" ", lateTag());
  }
  if (entry.note) {
    text.appendChild(noteLine(entry.note));
  }
  // Still on a shift then? Remind them it isn't dropped.
  if (kind === "unavailable") {
    const working = entryDates(entry)
      .filter((date) => date >= todayText())
      .flatMap((date) => myShiftsDuring(date, entry));
    if (working.length > 0) {
      const more = working.length > 1 ? ` (and ${working.length - 1} more)` : "";
      const warn = document.createElement("div");
      warn.className = "avail-entry-note";
      warn.textContent = `You still work ${timeRangeText(working[0].start, working[0].end)} on ${dayText(working[0].date)}${more}. Use Drop on the Schedule tab if you can't make it.`;
      text.appendChild(warn);
    }
  }
  item.appendChild(text);

  if (splitDates(entry, availabilityPeriods(), availabilitySettings, todayText()).open.length === 0) {
    const closed = document.createElement("span");
    closed.className = "tag tag-regular";
    closed.textContent = "Closed";
    item.appendChild(closed);
    return item;
  }
  addButton(item, "Edit", () => startAvailabilityEdit(entry, kind), false);
  if (kind === "preferred") {
    addButton(item, "Remove", () => handleRemovePreferredClick(entry), false);
  } else {
    // handleRemoveUnavailableClick is yours (bottom of file).
    addButton(item, "Remove", () => handleRemoveUnavailableClick(entry), false);
  }
  return item;
}

// A note someone typed. textContent shows it exactly as typed, never as HTML.
function noteLine(note) {
  const line = document.createElement("div");
  line.className = "entry-note-text";
  line.textContent = `Note: ${note}`;
  return line;
}

// Like your handleRemoveUnavailableClick, for a preferred time.
function handleRemovePreferredClick(entry) {
  try {
    const skipped = removePreferred(currentEmployee(), entry, availabilityPeriods(), availabilitySettings, todayText());
    document.getElementById("avail-list-error").hidden = true;
    resetAvailabilityForm(); // in case this entry was being edited
    render();
    showSkippedDates(skipped);
  } catch (error) {
    showAvailListError(error.message);
  }
}

// ----- Team Availability (manager) -----

function showAvailSettingsError(message) {
  const error = document.getElementById("avail-settings-error");
  error.textContent = message;
  error.hidden = false;
}

function hideAvailSettingsError() {
  document.getElementById("avail-settings-error").hidden = true;
}

function visiblePeople() {
  return availabilityStaff().filter((e) => !hiddenPeople.has(e.name));
}

// Sorts people into four groups for one day. Each person is in exactly one, and someone
// working that day is always under working. Each row is { person, entries, shifts }.
function dayPeople(dateText, people) {
  const groups = { working: [], preferred: [], off: [], none: [] };
  const wholeDay = { date: dateText, start: null, end: null };
  for (const person of [...people].sort((a, b) => a.name.localeCompare(b.name))) {
    const row = {
      person,
      entries: entriesOn(person, dateText),
      shifts: shiftsOn(dateText).filter((s) => s.assignedTo === person.name),
    };
    if (row.shifts.length > 0) {
      groups.working.push(row);
    } else {
      // preferenceFor is yours (js/shifts.js). It returns "preferred", "off" or "none", which are
      // also the names of the groups, so groups[...] picks the right one.
      groups[preferenceFor(person, wholeDay)].push(row);
    }
  }
  return groups;
}

// How many spots that day have nobody assigned.
function unfilledCount(dateText) {
  return shiftsOn(dateText).filter((s) => s.assignedTo === null).length;
}

function unfilledTag(count) {
  const tag = document.createElement("span");
  tag.className = "tag tag-unfilled";
  tag.textContent = `${count} unfilled`;
  return tag;
}

// "2 of 3 filled"
function filledText(group) {
  return `${filledCount(group)} of ${group.shifts.length} filled`;
}

// One person's line: "Ben  ✕ Off 9:00 AM–12:00 PM  Late", with their notes below.
function dayPersonItem(row) {
  const item = document.createElement("li");
  const text = document.createElement("div");
  text.className = "avail-entry";
  const name = document.createElement("strong");
  name.textContent = row.person.name;
  text.appendChild(name);
  if (row.person.status === "invited") {
    const tag = document.createElement("span");
    tag.className = "tag tag-invited";
    tag.textContent = "Invite pending";
    text.append(" ", tag);
  }
  for (const shift of row.shifts) {
    const role = document.createElement("span");
    role.className = "role";
    role.textContent = shift.role;
    text.append(` · ${timeRangeText(shift.start, shift.end)} `, role);
  }
  const lines = [
    ...row.entries.off.map((entry) => ({ entry, className: "tag tag-off", words: "✕ Off" })),
    ...row.entries.preferred.map((entry) => ({ entry, className: "tag tag-preferred", words: "✓ Prefers" })),
  ];
  const seen = new Set(); // times already shown, so a time marked twice is said once
  for (const { entry, className, words } of lines) {
    const said = `${words} ${entryTimeText(entry)}`;
    if (seen.has(said)) {
      continue;
    }
    seen.add(said);
    const tag = document.createElement("span");
    tag.className = className;
    tag.textContent = said;
    text.append(" ", tag);
    if (entry.late) {
      text.append(" ", lateTag());
    }
  }
  for (const { entry } of lines) {
    if (entry.note) {
      text.appendChild(noteLine(entry.note));
    }
  }
  item.appendChild(text);
  return item;
}

// A day's shifts, then its people in four groups. Used by the List view, the day list panel
// and the Add shift panel. Tapping a spot calls your handleTeamShiftClick. canEdit is false in
// the Add shift panel, where opening Edit would throw away what the manager is typing.
function daySummary(dateText, people, canEdit) {
  const box = document.createElement("div");
  box.className = "day-summary";

  const groups = groupShifts(shiftsOn(dateText));
  if (groups.length === 0) {
    box.insertAdjacentHTML("beforeend", `<p class="empty">No shifts yet.</p>`);
  }
  for (const group of groups) {
    const first = group.shifts[0];
    const card = document.createElement("div");
    card.className = "team-shift";
    const title = document.createElement("div");
    title.className = "team-shift-title";
    const role = document.createElement("span");
    role.className = "role";
    role.textContent = first.role;
    title.append(`${timeRangeText(first.start, first.end)} `, role, ` · ${filledText(group)}`);
    card.appendChild(title);
    const spots = document.createElement("div");
    spots.className = "team-spots";
    for (const shift of group.shifts) {
      const spot = document.createElement(canEdit ? "button" : "span");
      spot.className = shift.assignedTo === null ? "team-spot is-unfilled" : "team-spot";
      const label = STATUS_LABELS[shift.status];
      spot.textContent = shift.assignedTo || "Unfilled";
      if (label && shift.status !== "open") {
        spot.textContent += ` · ${label}`;
      }
      if (canEdit) {
        spot.type = "button";
        spot.setAttribute("aria-label", `Edit ${first.role} shift, ${spot.textContent}`);
        spot.addEventListener("click", () => handleTeamShiftClick([shift.id]));
      }
      spots.appendChild(spot);
    }
    card.appendChild(spots);
    box.appendChild(card);
  }

  const byGroup = dayPeople(dateText, people);
  const titles = [["working", "Working"], ["preferred", "✓ Preferred"], ["off", "✕ Off"], ["none", "No preference"]];
  for (const [key, title] of titles) {
    if (byGroup[key].length === 0) {
      continue;
    }
    const heading = document.createElement("h4");
    heading.className = `people-heading people-${key}`;
    heading.textContent = `${title} (${byGroup[key].length})`;
    if (key === "none" && byGroup.none.every((row) => row.entries.off.length + row.entries.preferred.length === 0)) {
      // Nothing to say about these people, so one line of names keeps the list short.
      const names = document.createElement("p");
      names.className = "people-names";
      names.textContent = byGroup.none
        .map((row) => row.person.name + (row.person.status === "invited" ? " (invite pending)" : ""))
        .join(", ");
      box.append(heading, names);
      continue;
    }
    const list = document.createElement("ul");
    list.className = "avail-list";
    for (const row of byGroup[key]) {
      list.appendChild(dayPersonItem(row));
    }
    box.append(heading, list);
  }
  return box;
}

// ----- The day list panel -----

function openDayList(dateText) {
  dayListDate = dateText;
  renderDayList();
  document.getElementById("day-dialog").showModal();
}

function closeDayList() {
  document.getElementById("day-dialog").close();
}

// Runs from render() too, so the panel is up to date after Add or Edit saves on top of it.
function renderDayList() {
  if (dayListDate === null) {
    return;
  }
  // The filters belong to Team Availability. The Builder always shows everyone.
  const people = currentTab === "builder" ? availabilityStaff() : visiblePeople();
  document.getElementById("day-title").textContent = dayText(dayListDate);
  document.getElementById("day-summary").replaceChildren(daySummary(dayListDate, people, true));
}

// Tapping a day on Team Availability. A phone's Month view only has room for counts, so it
// lists the day first; everywhere else goes straight to Add shift.
function handleTeamDayClick(dateText) {
  if (teamView === "month" && !isLaptop) {
    openDayList(dateText);
  } else {
    openAddShiftForm(dateText);
  }
}

function renderTeamAvailability() {
  showBanner("team-avail-banner");

  renderTeamConfirmed();
  renderTeamFilters();

  for (const button of document.querySelectorAll("[data-team-view]")) {
    button.setAttribute("aria-pressed", button.dataset.teamView === teamView);
  }
  document.getElementById("team-month-nav").hidden = teamView !== "month";
  document.getElementById("team-legend").hidden = teamView !== "month";
  document.getElementById("team-month").textContent =
    teamMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const view = document.getElementById("team-avail-view");
  view.innerHTML = "";
  if (teamView === "list") {
    view.className = "";
    renderTeamList(view);
  } else {
    view.className = "month-grid avail-grid";
    renderTeamMonth(view);
  }
}

// ----- Manage (manager): Staff, Requests and Settings -----

function renderManage() {
  const staff = availabilityStaff();
  const invited = staff.filter((e) => e.status === "invited").length;
  document.getElementById("manage-staff-count").textContent =
    `${staff.length} ${staff.length === 1 ? "employee" : "employees"}${invited > 0 ? `, ${invited} with an invite pending` : ""}`;

  // Each pending card has your Approve button (see shiftCard).
  const requests = document.getElementById("requests-list");
  const pending = shifts.filter((s) => s.status === "pending");
  if (pending.length === 0) {
    requests.innerHTML = `<p class="empty">No requests waiting.</p>`;
  } else {
    renderDayGroups(requests, pending, false);
  }

  // Settings box. Leave the number alone while an error is showing, so the typo stays visible.
  const daysInput = document.getElementById("avail-due-days");
  if (document.getElementById("avail-settings-error").hidden) {
    daysInput.value = availabilitySettings.dueDaysBefore;
  }
  document.getElementById("avail-allow-late").checked = availabilitySettings.allowLateChanges;
  const due = availabilityDueDate(upcomingPeriod, availabilitySettings);
  const dayCount = Math.round((parseDate(due) - parseDate(todayText())) / 86400000); // ms in a day
  let when = "today";
  if (dayCount > 0) when = `in ${dayCount} ${dayCount === 1 ? "day" : "days"}`;
  if (dayCount < 0) when = `${-dayCount} ${dayCount === -1 ? "day" : "days"} ago`;
  document.getElementById("avail-settings-note").textContent =
    `Due ${dayText(due)} (${when}) for the period starting ${dayText(upcomingPeriod.start)}.`;
}

// Role boxes tick or untick everyone with that role. People boxes decide who shows.
function renderTeamFilters() {
  const staff = availabilityStaff();
  const roleBox = document.getElementById("team-role-filters");
  roleBox.innerHTML = "";
  for (const role of roles) {
    const people = staff.filter((e) => e.roles.includes(role));
    const shownCount = people.filter((e) => !hiddenPeople.has(e.name)).length;
    const input = filterCheckbox(roleBox, capitalize(role), shownCount > 0 && shownCount === people.length);
    // indeterminate shows a dash: some of this role are shown, some aren't.
    input.indeterminate = shownCount > 0 && shownCount < people.length;
    input.disabled = people.length === 0;
    input.addEventListener("change", () => {
      for (const person of people) {
        if (input.checked) {
          hiddenPeople.delete(person.name);
        } else {
          hiddenPeople.add(person.name);
        }
      }
      render();
    });
  }

  const peopleBox = document.getElementById("team-people-filters");
  peopleBox.innerHTML = "";
  for (const person of staff) {
    const input = filterCheckbox(peopleBox, person.name, !hiddenPeople.has(person.name));
    input.addEventListener("change", () => {
      if (input.checked) {
        hiddenPeople.delete(person.name);
      } else {
        hiddenPeople.add(person.name);
      }
      render();
    });
  }
  document.getElementById("team-filter-count").textContent = `(${visiblePeople().length} of ${staff.length})`;
}

// Adds a "[✓] text" chip to box and returns its checkbox.
function filterCheckbox(box, text, checked) {
  const label = document.createElement("label");
  label.className = "filter-chip";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  label.append(input, ` ${text}`);
  box.appendChild(label);
  return input;
}

// List: every day of the period, then other upcoming days that have something on them.
function renderTeamList(view) {
  let date = parseDate(upcomingPeriod.start);
  for (let i = 0; i < upcomingPeriod.days; i++) {
    view.appendChild(teamDayGroup(toDateText(date)));
    date = addDays(date, 1);
  }

  // Weekly repeats don't add days here, or one repeat could fill the list for months.
  const otherDates = new Set(shifts.map((s) => s.date));
  for (const person of visiblePeople()) {
    for (const entry of [...(person.unavailable || []), ...(person.preferred || [])]) {
      if (!entry.repeatUntil) {
        otherDates.add(entry.date);
      }
    }
  }
  const upcoming = [...otherDates]
    .filter((d) => d >= todayText() && !isInPeriod(d, upcomingPeriod))
    .sort();
  if (upcoming.length > 0) {
    const heading = document.createElement("h3");
    heading.className = "avail-heading";
    heading.textContent = "Other dates (outside this period)";
    view.appendChild(heading);
    for (const dateText of upcoming) {
      view.appendChild(teamDayGroup(dateText));
    }
  }
}

// One day in the List view: a heading you can tap to add a shift, then the day's summary.
function teamDayGroup(dateText) {
  const group = document.createElement("section");
  group.className = "day-group team-day-group";
  const heading = document.createElement("h2");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "team-day-heading";
  const words = document.createElement("span");
  words.textContent = dayText(dateText);
  const unfilled = unfilledCount(dateText);
  if (unfilled > 0) {
    group.classList.add("has-unfilled");
    words.append(" ", unfilledTag(unfilled));
  }
  const add = document.createElement("span");
  add.className = "team-day-add";
  add.textContent = "+ Add shift";
  button.append(words, add);
  button.addEventListener("click", () => handleTeamDayClick(dateText));
  heading.appendChild(button);
  group.append(heading, daySummary(dateText, visiblePeople(), true));
  return group;
}

// Month: shifts and names on each day (laptop), or counts (phone).
function renderTeamMonth(view) {
  for (const name of WEEKDAY_NAMES) {
    view.insertAdjacentHTML("beforeend", `<div class="month-weekday">${name}</div>`);
  }
  const year = teamMonth.getFullYear();
  const month = teamMonth.getMonth();
  let date = startOfWeek(new Date(year, month, 1));
  const end = addDays(startOfWeek(new Date(year, month + 1, 0)), 6);
  while (date <= end) {
    view.appendChild(teamDayCell(date, month));
    date = addDays(date, 1);
  }
}

// A button can't hold other buttons, and the shifts inside a day are buttons. So the day is a
// <div>, and its date is a real button for keyboards and screen readers.
function teamDayCell(date, month) {
  const dateText = toDateText(date);
  const groups = groupShifts(shiftsOn(dateText));
  const unfilled = unfilledCount(dateText);
  const people = visiblePeople().map((person) => ({ person, entries: entriesOn(person, dateText) }));
  const off = people.filter((p) => p.entries.off.length > 0);
  const preferred = people.filter((p) => p.entries.preferred.length > 0); // can also be off for part of the day
  const isLate = (p) => [...p.entries.off, ...p.entries.preferred].some((entry) => entry.late);
  const hasLate = people.some(isLate);

  const cell = document.createElement("div");
  cell.className = "month-day avail-day team-day";
  if (date.getMonth() !== month) cell.classList.add("other-month");
  if (dateText === todayText()) cell.classList.add("is-today");
  if (isInPeriod(dateText, upcomingPeriod)) cell.classList.add("in-period");
  if (unfilled > 0) cell.classList.add("has-unfilled");

  const dayButton = document.createElement("button");
  dayButton.type = "button";
  dayButton.className = "day-number day-number-btn";
  dayButton.textContent = date.getDate();
  dayButton.setAttribute("aria-label",
    `${formatDay(date)}: ${groups.length} shifts, ${unfilled} unfilled, ${preferred.length} preferred, ${off.length} off${hasLate ? ", some late" : ""}`);
  cell.appendChild(dayButton);
  if (unfilled > 0) {
    const tag = unfilledTag(unfilled);
    tag.classList.add("laptop-only"); // phones say it in the counts below
    cell.appendChild(tag);
  }

  // Phone: counts. Laptop: chips (css/styles.css shows one or the other).
  const counts = document.createElement("span");
  counts.className = "team-counts";
  const addCount = (className, text) => {
    const line = document.createElement("span");
    line.className = className;
    line.textContent = text;
    counts.appendChild(line);
  };
  if (groups.length > 0) addCount("count-shifts", `${groups.length} ${groups.length === 1 ? "shift" : "shifts"}`);
  if (unfilled > 0) addCount("count-unfilled", `${unfilled} unfilled`);
  if (preferred.length > 0) addCount("preferred-label", `✓ ${preferred.length}`);
  if (off.length > 0) addCount("off-label", `✕ ${off.length} off`);
  if (hasLate) addCount("late-flag", "Late");
  cell.appendChild(counts);

  const chips = document.createElement("span");
  chips.className = "chips";
  for (const group of groups) {
    const first = group.shifts[0];
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = filledCount(group) < group.shifts.length ? "team-chip-shift is-unfilled" : "team-chip-shift";
    const role = document.createElement("span");
    role.className = "role";
    role.textContent = first.role;
    chip.append(`${formatTime(first.start)} `, role, ` · ${filledText(group)}`);
    chip.addEventListener("click", (event) => {
      event.stopPropagation(); // don't also count as a click on the day around it
      handleTeamShiftClick(group.shifts.map((s) => s.id));
    });
    chips.appendChild(chip);
  }
  const addPersonChip = (p, className, mark, entries) => {
    const chip = document.createElement("span");
    chip.className = `chip ${className}`;
    const late = entries.some((entry) => entry.late) ? " · Late" : "";
    const short = uniqueTimes(entries).map((e) => (e.start === null ? "all day" : shortTimeRange(e.start, e.end))).join(", ");
    chip.textContent = `${mark} ${p.person.name} ${short}${late}`; // "✕ Ben 9–12 · Late"
    chip.title = `${p.person.name}, ${uniqueTimes(entries).map(entryTimeText).join(", ")}${late}`; // on hover
    chips.appendChild(chip);
  };
  for (const p of preferred) addPersonChip(p, "chip-preferred", "✓", p.entries.preferred);
  for (const p of off) addPersonChip(p, "chip-off", "✕", p.entries.off);
  cell.appendChild(chips);

  // A click on the date button reaches this too, because clicks travel up to the parent.
  cell.addEventListener("click", () => handleTeamDayClick(dateText));
  return cell;
}

function setUpAvailability() {
  // My Availability
  document.getElementById("my-avail-prev").addEventListener("click", () => {
    myAvailMonth = new Date(myAvailMonth.getFullYear(), myAvailMonth.getMonth() - 1, 1);
    render();
  });
  document.getElementById("my-avail-next").addEventListener("click", () => {
    myAvailMonth = new Date(myAvailMonth.getFullYear(), myAvailMonth.getMonth() + 1, 1);
    render();
  });
  const form = document.getElementById("avail-form");
  for (const button of document.querySelectorAll("[data-my-view]")) {
    button.addEventListener("click", () => {
      myAvailView = button.dataset.myView;
      render();
    });
  }
  // Typing dates replaces the tapped days: the last way used wins.
  for (const id of ["avail-from", "avail-to"]) {
    document.getElementById(id).addEventListener("change", clearDaySelection);
  }
  // Any choice in the form can show or hide other parts, so redraw.
  form.addEventListener("change", () => {
    hideAvailError();
    render();
  });
  form.addEventListener("input", hideAvailError);
  document.getElementById("avail-clear").addEventListener("click", () => {
    if (availabilityEdit) {
      resetAvailabilityForm();
    } else {
      clearAvailabilityForm();
      hideAvailError();
    }
    render();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault(); // stop the page from reloading
    if (availabilityEdit) {
      handleEditAvailabilitySubmit();
    } else {
      handleMarkAvailabilitySubmit();
    }
  });
  document.getElementById("confirm-btn").addEventListener("click", handleConfirmAvailabilityClick);
  document.getElementById("confirm-reminder-btn").addEventListener("click", () => {
    currentTab = "my-availability";
    render();
    window.scrollTo(0, 0);
  });

  // The preview panel. Go back, Escape and tapping outside all leave everything as it was.
  const previewDialog = document.getElementById("preview-dialog");
  document.getElementById("preview-back").addEventListener("click", closePreview);
  document.getElementById("preview-confirm").addEventListener("click", handleConfirmPreviewClick); // yours
  closeOnBackdropClick(previewDialog, closePreview);
  previewDialog.addEventListener("close", () => {
    availabilityPlan = null;
  });

  // The day list panel
  const dayDialog = document.getElementById("day-dialog");
  document.getElementById("day-close").addEventListener("click", closeDayList);
  document.getElementById("day-add").addEventListener("click", () => openAddShiftForm(dayListDate));
  closeOnBackdropClick(dayDialog, closeDayList);
  dayDialog.addEventListener("close", () => {
    dayListDate = null;
  });

  // Team Availability, and its settings on the Manage tab
  // "change" fires when the number box loses focus (or Enter), and when the toggle is flipped.
  document.getElementById("avail-due-days").addEventListener("change", handleAvailabilitySettingsChange);
  document.getElementById("avail-allow-late").addEventListener("change", handleAvailabilitySettingsChange);
  document.getElementById("avail-settings-form").addEventListener("submit", (event) => event.preventDefault());

  document.getElementById("team-show-all").addEventListener("click", () => {
    hiddenPeople.clear();
    render();
  });
  document.getElementById("team-show-none").addEventListener("click", () => {
    for (const person of availabilityStaff()) {
      hiddenPeople.add(person.name);
    }
    render();
  });
  for (const button of document.querySelectorAll("[data-team-view]")) {
    button.addEventListener("click", () => {
      teamView = button.dataset.teamView;
      render();
    });
  }
  document.getElementById("team-prev").addEventListener("click", () => {
    teamMonth = new Date(teamMonth.getFullYear(), teamMonth.getMonth() - 1, 1);
    render();
  });
  document.getElementById("team-next").addEventListener("click", () => {
    teamMonth = new Date(teamMonth.getFullYear(), teamMonth.getMonth() + 1, 1);
    render();
  });
}


// ===== Drop panel =====

const NEXT_STEP_NORMAL =
  "Your shift will be offered to coworkers. It stays your responsibility until someone covers it " +
  "and it's confirmed. If nobody does, you still need to work it.";
const NEXT_STEP_EMERGENCY =
  "Your manager will be alerted right away. The shift opens up for anyone with the right role, " +
  "and it helps if you can ask around for a cover too.";

// Fills the panel with this shift's details, clears last time's answers, and opens it.
function openDropPanel(shiftId) {
  const shift = findShift(shiftId);
  shiftIdBeingDropped = shiftId;

  fillShiftPreview(document.getElementById("drop-preview"), shift);
  document.getElementById("drop-form").reset(); // empties the text box and unticks the checkbox
  hideDropError();
  updateDropNextStep();

  // showModal() opens the dialog on top of the page. Esc closes it.
  document.getElementById("drop-dialog").showModal();
}

function closeDropPanel() {
  document.getElementById("drop-dialog").close();
}

// The "what happens next" message follows the checkbox.
function updateDropNextStep() {
  const isEmergency = document.getElementById("drop-emergency").checked;
  const message = document.getElementById("drop-next");
  message.textContent = isEmergency ? NEXT_STEP_EMERGENCY : NEXT_STEP_NORMAL;
  // classList.toggle(name, true/false) adds or removes a class.
  message.classList.toggle("emergency", isEmergency);
}

// Shows an error inside the form, e.g. showDropError("A reason is required").
function showDropError(message) {
  const error = document.getElementById("drop-error");
  error.textContent = message;
  error.hidden = false;
  document.getElementById("drop-reason").focus();
}

function hideDropError() {
  document.getElementById("drop-error").hidden = true;
}


// ===== Add / Edit shift panel (manager only) =====

// Role choices come from the roles list (the manager's Settings), never typed here.
function fillRoleOptions(selectedRole) {
  const select = document.getElementById("shift-role");
  select.innerHTML = "";
  for (const role of roles) {
    // new Option(text, value) makes an <option>.
    select.append(new Option(role, role));
  }
  select.value = selectedRole;
}

// ----- One dropdown per person -----

// How many people the form asks for: a whole number from 1 to 20.
// (The box could hold "2.5" or be empty, so we tidy it here.)
function peopleCount() {
  const typed = Math.floor(Number(document.getElementById("shift-people").value));
  if (!typed || typed < 1) {
    return 1;
  }
  return Math.min(typed, 20);
}

// The names picked in the dropdowns, in order. "Leave open" becomes null.
// e.g. ["Ben", null, null]
function readPersonPicks() {
  const selects = document.querySelectorAll("#shift-person-list select");
  return [...selects].map((select) => select.value || null);
}

// The form's dates, or [] while they don't make sense yet.
function shiftDatesOrNone() {
  try {
    return readShiftDates().filter(Boolean); // drops "" when the date is empty
  } catch (error) {
    return [];
  }
}

// Draws `count` dropdowns. Each lists "Leave open" plus only the employees with this role:
// preferred first, then no preference, then off, e.g. "Amy (preferred)", "Ben (off 9–12)".
// keepNames are the earlier picks: each one stays if that person still has the role.
function renderPersonDropdowns(count, role, keepNames) {
  const list = document.getElementById("shift-person-list");
  list.innerHTML = "";
  const people = employees.filter((e) => e.roles.includes(role));
  const dates = shiftDatesOrNone();
  const rows = sortedPeople(people, dates,
    document.getElementById("shift-start").value, document.getElementById("shift-end").value);
  for (let i = 0; i < count; i++) {
    const id = `shift-person-${i}`;
    const label = document.createElement("label");
    label.className = "field-label";
    label.htmlFor = id; // htmlFor is how JavaScript writes the label's "for" attribute
    label.textContent = shiftFormMode === "edit" ? "Employee" : `Person ${i + 1}`;

    const select = document.createElement("select");
    select.id = id;
    select.append(new Option("Leave open", ""));
    for (const row of rows) {
      const { person } = row;
      const entries = dates.length === 1 ? entriesOn(person, dates[0]) : { off: [], preferred: [] };
      const invited = person.status === "invited" ? " (invite pending)" : "";
      select.append(new Option(personLabel(row, entries, dates.length) + invited, person.name));
    }
    const kept = keepNames[i];
    select.value = kept && hasRole(kept, role) ? kept : "";

    list.append(label, select);
  }
}

// Redraws the dropdowns after the role, dates, times or number of people change, keeping picks.
function refreshPersonDropdowns() {
  const count = shiftFormMode === "edit" ? 1 : peopleCount();
  renderPersonDropdowns(count, document.getElementById("shift-role").value, readPersonPicks());
}

// Add only: the From day's shifts and people, at the top of the panel. It shows everyone,
// whatever the Team Availability filters say, so nobody is missed.
function renderShiftDay() {
  const box = document.getElementById("shift-day");
  const dateText = document.getElementById("shift-date").value;
  box.hidden = shiftFormMode === "edit" || !dateText;
  if (box.hidden) {
    return;
  }
  document.getElementById("shift-day-title").textContent = `Shifts and people on ${dayText(dateText)}`;
  document.getElementById("shift-day-summary").replaceChildren(daySummary(dateText, availabilityStaff(), false));
}

// ----- Several days (Add only) -----

// The weekday boxes that are ticked, as numbers (Sunday 0 ... Saturday 6).
function readWeekdays() {
  const boxes = document.querySelectorAll("#shift-weekdays-field input:checked");
  return [...boxes].map((box) => Number(box.value));
}

// Ticks just one weekday box, e.g. the weekday of the From date.
function tickOnlyWeekday(dayNumber) {
  for (const box of document.querySelectorAll("#shift-weekdays-field input")) {
    box.checked = Number(box.value) === dayNumber;
  }
}

// The weekday boxes only matter once there's a To date.
function updateWeekdayVisibility() {
  const hasTo = document.getElementById("shift-to").value !== "";
  document.getElementById("shift-weekdays-field").hidden = shiftFormMode === "edit" || !hasTo;
}

// Every date this form would add to. Throws (with a message for the form) if the range is bad.
function readShiftDates() {
  const from = document.getElementById("shift-date").value;
  if (shiftFormMode === "edit") {
    return [from];
  }
  return datesInRange(from, document.getElementById("shift-to").value, readWeekdays());
}

// ----- Opening, reading and closing the panel -----

// A removal still waiting for Undo becomes final now. Call this before adding shifts: a new shift
// could get the removed shift's id (the highest id + 1), and Undo would then fail.
function finishPendingRemoval() {
  if (undoShift) {
    finalizeRemoval(undoShift);
    hideUndoToast();
  }
}

// Opens the panel in "add" mode with the date filled in, e.g. openAddShiftForm("2026-12-22").
function openAddShiftForm(dateText) {
  finishPendingRemoval();
  shiftFormMode = "add";
  shiftIdBeingEdited = null;
  document.getElementById("shift-form").reset();
  document.getElementById("shift-title").textContent = "Add shift";
  document.getElementById("shift-submit").textContent = "Add shift";
  document.getElementById("shift-date-label").textContent = "From";
  document.getElementById("shift-to-field").hidden = false;
  document.getElementById("shift-people-field").hidden = false;
  document.getElementById("shift-date").value = dateText;
  tickOnlyWeekday(parseDate(dateText).getDay());
  updateWeekdayVisibility();
  fillRoleOptions(roles[0]);
  renderPersonDropdowns(1, roles[0], []);
  hideShiftFormError();
  renderShiftDay();
  updateShiftWarnings();
  document.getElementById("shift-dialog").showModal();
}

// Opens the panel in "edit" mode, filled in from the shift. Edit changes one shift,
// so there's one date and one person.
function openEditShiftForm(shiftId) {
  const shift = findShift(shiftId);
  shiftFormMode = "edit";
  shiftIdBeingEdited = shiftId;
  document.getElementById("shift-form").reset();
  document.getElementById("shift-title").textContent = "Edit shift";
  document.getElementById("shift-submit").textContent = "Save changes";
  document.getElementById("shift-date-label").textContent = "Date";
  document.getElementById("shift-to-field").hidden = true;
  document.getElementById("shift-people-field").hidden = true;
  updateWeekdayVisibility();
  document.getElementById("shift-date").value = shift.date;
  document.getElementById("shift-start").value = shift.start;
  document.getElementById("shift-end").value = shift.end;
  fillRoleOptions(shift.role);
  renderPersonDropdowns(1, shift.role, [shift.assignedTo]);
  hideShiftFormError();
  renderShiftDay();
  updateShiftWarnings();
  document.getElementById("shift-dialog").showModal();
}

function closeShiftForm() {
  document.getElementById("shift-dialog").close();
}

// The panel's details for its first date, in the shape addShift and editShift expect:
// { date, start, end, role, assignedTo }
// assignedTo is a list, one entry per person (null for an open spot).
// For several days, copy it with a different date: { ...readShiftForm(), date: "2026-12-23" }
function readShiftForm() {
  return {
    date: document.getElementById("shift-date").value,
    start: document.getElementById("shift-start").value,
    end: document.getElementById("shift-end").value,
    role: document.getElementById("shift-role").value,
    assignedTo: readPersonPicks(),
  };
}

// Shows which days will be added, and any warnings (unavailable, overlapping).
// Warnings never stop a save. Runs every time something in the form changes.
// Turns "Amy already works 09:00–15:00 on 2026-12-16" into
// "Amy already works 9:00 AM–3:00 PM on Wed, Dec 16", to match the form.
function friendlyWarning(text) {
  return text
    .replace(/\d{4}-\d{2}-\d{2}/g, (date) => formatDay(parseDate(date)))
    // What's left of a whole day that was cut: 00:00–13:00 is "before", 17:00–23:59 is "after".
    .replace(/00:00–(\d{2}:\d{2})/g, (match, end) => `before ${formatTime(end)}`)
    .replace(/(\d{2}:\d{2})–23:59/g, (match, start) => `after ${formatTime(start)}`)
    .replace(/\d{2}:\d{2}/g, (time) => formatTime(time));
}

// Once someone is picked in one Person dropdown, disable them in the others.
function syncPersonOptions() {
  const selects = [...document.querySelectorAll("#shift-person-list select")];
  const picked = selects.map((select) => select.value).filter(Boolean);
  for (const select of selects) {
    for (const option of select.options) {
      option.disabled = option.value !== "" && option.value !== select.value && picked.includes(option.value);
    }
  }
}

// With warnings the main button says "Save anyway" in amber, so overriding is deliberate.
function updateSubmitButton(hasWarnings) {
  const button = document.getElementById("shift-submit");
  const normalText = shiftFormMode === "edit" ? "Save changes" : "Add shift";
  button.textContent = hasWarnings ? "Save anyway" : normalText;
  button.classList.toggle("btn-warning", hasWarnings);
  button.classList.toggle("btn-primary", !hasWarnings);
}

function updateShiftWarnings() {
  syncPersonOptions();
  const formDate = document.getElementById("shift-date").value;
  document.getElementById("shift-draft-note").hidden = !formDate || isPublishedDate(formDate);
  const summary = document.getElementById("shift-dates-summary");
  const box = document.getElementById("shift-warning");
  let dates;
  try {
    dates = readShiftDates();
  } catch (error) {
    // A bad date range: the error shows when they press Add. Nothing to warn about yet.
    summary.hidden = true;
    box.hidden = true;
    updateSubmitButton(false);
    return;
  }

  if (shiftFormMode === "add" && dates.length > 1) {
    const first = formatDay(parseDate(dates[0]));
    const last = formatDay(parseDate(dates[dates.length - 1]));
    summary.textContent = `Adds to ${dates.length} days, ${first} to ${last}.`;
    summary.hidden = false;
  } else {
    summary.hidden = true;
  }

  const base = readShiftForm();
  // The dropdowns block repeats, but if one still gets through, say so right away.
  const picks = base.assignedTo.filter(Boolean);
  const twice = picks.find((name, i) => picks.indexOf(name) !== i);
  if (twice) {
    showShiftFormError(`${twice} is picked twice`);
  }
  const ignoreId = shiftFormMode === "edit" ? shiftIdBeingEdited : null;
  let warnings = [];

  // Edit: the person on this shift may have lost this role in the Staff panel. Their name
  // can't be picked, so the dropdown shows "Leave open". Say so before they save.
  if (shiftFormMode === "edit") {
    const assignee = findShift(shiftIdBeingEdited).assignedTo;
    if (assignee !== null && !hasRole(assignee, base.role) && base.assignedTo[0] === null) {
      warnings.push(`${assignee} no longer works ${base.role}, so saving leaves this shift open`);
    }
  }
  for (const date of dates) {
    // { ...base, date } copies base with a different date.
    warnings = warnings.concat(shiftWarnings({ ...base, date }, shifts, employees, ignoreId));
  }
  // Format first, then drop repeats (a long range can produce the same warning twice).
  warnings = [...new Set(warnings.map(friendlyWarning))];
  updateSubmitButton(warnings.length > 0);
  if (warnings.length === 0) {
    box.hidden = true;
    return;
  }
  const shown = warnings.slice(0, 6); // a long range could list many; show the first few
  if (warnings.length > shown.length) {
    shown.push(`…and ${warnings.length - shown.length} more`);
  }
  box.textContent = "Heads up (you can still save):\n" + shown.join("\n");
  box.hidden = false;
}

function showShiftFormError(message) {
  const error = document.getElementById("shift-error");
  error.textContent = message;
  error.hidden = false;
}

function hideShiftFormError() {
  document.getElementById("shift-error").hidden = true;
}

// Runs when the panel's main button is pressed.
// Edit is done here; Add goes to your handleAddShiftSubmit (bottom of file).
function handleShiftFormSubmit(event) {
  event.preventDefault(); // stop the page from reloading
  if (shiftFormMode === "add") {
    handleAddShiftSubmit();
    return;
  }
  try {
    editShift(findShift(shiftIdBeingEdited), readShiftForm(), employees, roles);
    // TODO (phase 6): if the period is published, notify the affected people and label the shift "Changed".
    closeShiftForm();
    render();
  } catch (error) {
    showShiftFormError(error.message);
  }
}


// ===== Remove shift panel (manager only) =====

function openRemovePanel(shiftId) {
  const shift = findShift(shiftId);
  shiftIdBeingRemoved = shiftId;
  fillShiftPreview(document.getElementById("remove-preview"), shift);

  let message = shift.assignedTo
    ? `${shift.assignedTo} is assigned to this shift and will no longer have it.`
    : "Nobody is assigned to this shift.";
  if (shift.claimedBy) {
    message += ` ${shift.claimedBy}'s claim will be cancelled too.`;
  }
  document.getElementById("remove-message").textContent = message;

  document.getElementById("remove-error").hidden = true;
  document.getElementById("remove-dialog").showModal();
}

function closeRemovePanel() {
  document.getElementById("remove-dialog").close();
}

function showRemoveError(message) {
  const error = document.getElementById("remove-error");
  error.textContent = message;
  error.hidden = false;
}


// ===== Undo after Remove (manager only) =====

// Shows "Removed Kitchen Tue, Dec 22 10:30 AM" with an Undo button for a few seconds.
// removedShift is what removeShift returned.
function showUndoToast(removedShift) {
  // A new removal while the last message is still up: that earlier removal is now final.
  if (undoShift) {
    finalizeRemoval(undoShift);
  }
  undoShift = removedShift;

  const day = formatDay(parseDate(removedShift.date));
  document.getElementById("undo-message").textContent =
    `Removed ${capitalize(removedShift.role)} ${day} ${formatTime(removedShift.start)}`;
  document.getElementById("undo-toast").hidden = false;

  // setTimeout runs a function once, after a delay in milliseconds (1000 = 1 second).
  // It returns a number we keep, so clearTimeout can cancel it if Undo is pressed.
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    finalizeRemoval(undoShift);
    hideUndoToast();
  }, UNDO_SECONDS * 1000);
}

// Hides the message and forgets the shift. Undo is no longer possible.
function hideUndoToast() {
  clearTimeout(undoTimer);
  undoTimer = null;
  undoShift = null;
  document.getElementById("undo-toast").hidden = true;
}

// Shows an error inside the message, e.g. if Undo fails.
function showUndoError(message) {
  document.getElementById("undo-message").textContent = message;
}

// The removal can't be undone any more, so now it's safe to tell the employee.
// (If Undo was pressed, this never runs, so nobody hears about a removal that didn't stick.)
function finalizeRemoval(shift) {
  if (shift) {
    notifyShiftRemoved(shift);
  }
}

function notifyShiftRemoved(shift) {
  if (shift.assignedTo === null) {
    return; // nobody was assigned, so nobody to tell
  }
  // TODO (phase 6): tell shift.assignedTo their shift was removed (notifications don't exist yet).
}

// "kitchen" → "Kitchen"
function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}


// ===== Staff panel (manager only) =====

// Shows one of the panel's views and hides the others.
function showStaffView(mode) {
  staffMode = mode;
  document.getElementById("staff-list-view").hidden = mode !== "list";
  document.getElementById("staff-form-view").hidden = mode !== "add" && mode !== "edit";
  document.getElementById("staff-invite-view").hidden = mode !== "invite";
  const titles = { list: "Staff", add: "Add employee", edit: "Edit employee", invite: "Invite link" };
  document.getElementById("staff-title").textContent = titles[mode];
}

function openStaffPanel() {
  showStaffList();
  document.getElementById("staff-dialog").showModal();
}

function closeStaffPanel() {
  document.getElementById("staff-dialog").close();
}

// The list: each employee with their roles, Active/Invited, and an Edit button.
// Names and emails were typed by a person, so they go in with textContent.
function showStaffList() {
  const list = document.getElementById("staff-list");
  list.innerHTML = "";
  for (const person of employees.filter((e) => e.name !== "Manager")) {
    const item = document.createElement("li");

    const info = document.createElement("div");
    info.className = "staff-person";
    const name = document.createElement("strong");
    name.textContent = person.name;
    const personRoles = document.createElement("div");
    personRoles.className = "staff-roles";
    personRoles.textContent = person.roles.join(", "); // ["kitchen", "cashier"] → "kitchen, cashier"
    info.append(name, personRoles);

    const status = document.createElement("span");
    status.className = person.status === "invited" ? "tag tag-invited" : "tag tag-active";
    status.textContent = person.status === "invited" ? "Invited" : "Active";

    item.append(info, status);
    addButton(item, "Edit", () => showEditEmployeeForm(person.name), false);
    list.appendChild(item);
  }
  showStaffView("list");
}

// One checkbox per role, from the roles list. checkedRoles are ticked.
function fillRoleCheckboxes(checkedRoles) {
  const box = document.getElementById("staff-roles");
  box.innerHTML = "";
  for (const role of roles) {
    const label = document.createElement("label");
    label.className = "checkbox-row";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = role;
    checkbox.checked = checkedRoles.includes(role);
    checkbox.addEventListener("change", updateStaffWarning);
    label.append(checkbox, " ", role);
    box.appendChild(label);
  }
}

function showAddEmployeeForm() {
  employeeBeingEdited = null;
  document.getElementById("staff-new-fields").hidden = false;
  document.getElementById("staff-who").hidden = true;
  document.getElementById("staff-name").value = "";
  document.getElementById("staff-email").value = "";
  fillRoleCheckboxes([]);
  hideStaffMessages();
  document.getElementById("staff-save").textContent = "Add employee";
  showStaffView("add");
  document.getElementById("staff-name").focus();
}

// Edit changes roles only. Name and email are shown but can't change, because shifts
// refer to people by name.
function showEditEmployeeForm(name) {
  const person = employees.find((e) => e.name === name);
  employeeBeingEdited = name;
  document.getElementById("staff-new-fields").hidden = true;
  const who = document.getElementById("staff-who");
  who.textContent = `${person.name} · ${person.email}`;
  who.hidden = false;
  fillRoleCheckboxes(person.roles);
  hideStaffMessages();
  document.getElementById("staff-save").textContent = "Save changes";
  showStaffView("edit");
}

// The roles whose boxes are ticked, e.g. ["kitchen"].
function checkedRoles() {
  const boxes = document.querySelectorAll("#staff-roles input:checked");
  return [...boxes].map((box) => box.value);
}

// What the form holds, in the shape addEmployee expects.
function readEmployeeForm() {
  return {
    name: document.getElementById("staff-name").value,
    email: document.getElementById("staff-email").value,
    roles: checkedRoles(),
    inviteToken: makeInviteToken(),
  };
}

// A random code for the invite link. crypto.randomUUID() makes one like
// "3b241101-e2bb-4255-8caf-4136c566a962". Older browsers may not have it, so there's a fallback.
function makeInviteToken() {
  if (window.crypto && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// Edit only: warn if a role being removed still has shifts. Saving is still allowed.
function updateStaffWarning() {
  const warning = document.getElementById("staff-warning");
  if (staffMode !== "edit") {
    warning.hidden = true;
    return;
  }
  // Past shifts are done, so only today and later count.
  const leftOver = shiftsOutsideRoles(employeeBeingEdited, checkedRoles(), shifts)
    .filter((s) => s.date >= todayText());
  if (leftOver.length === 0) {
    warning.hidden = true;
    return;
  }
  // Count them per role, e.g. { kitchen: 3 }.
  const counts = {};
  for (const shift of leftOver) {
    counts[shift.role] = (counts[shift.role] || 0) + 1;
  }
  const lines = Object.keys(counts).map((role) => {
    const word = counts[role] === 1 ? "shift" : "shifts";
    return `${employeeBeingEdited} still has ${counts[role]} ${role} ${word}.`;
  });
  warning.textContent = lines.join("\n") + "\nYou can still save. Those shifts keep their person until you edit them.";
  warning.hidden = false;
}

function showStaffError(message) {
  const error = document.getElementById("staff-error");
  error.textContent = message;
  error.hidden = false;
}

function hideStaffMessages() {
  document.getElementById("staff-error").hidden = true;
  document.getElementById("staff-warning").hidden = true;
}

// After adding someone: show their (placeholder) invite link with a Copy button.
function showInviteLink(employee) {
  // location.href is this page's address; the part after # is ignored by the page for now.
  const pageAddress = location.href.split("#")[0];
  document.getElementById("staff-invite-link").value = `${pageAddress}#invite=${employee.inviteToken}`;
  document.getElementById("staff-invite-intro").textContent =
    `${employee.name} was added with status Invited. They can be given shifts now.`;
  document.getElementById("staff-copy-status").textContent = "";
  showStaffView("invite");
  // TODO (phase 5): send this link to employee.email instead of only showing it here.
}

// Copies the link. navigator.clipboard isn't available everywhere (for example some
// pages opened straight from a file), so if it fails we select the text for the person to copy.
// async/await: writeText takes a moment, and await waits for it before moving on.
async function copyInviteLink() {
  const input = document.getElementById("staff-invite-link");
  const status = document.getElementById("staff-copy-status");
  try {
    await navigator.clipboard.writeText(input.value);
    status.textContent = "Copied";
  } catch (error) {
    input.select();
    status.textContent = "Select and copy the link";
  }
}

// Runs when Save is pressed (or Enter in the form). Adding and editing are your handlers.
function handleStaffFormSubmit(event) {
  event.preventDefault();
  if (staffMode === "add") {
    handleAddEmployeeSubmit();
  } else if (staffMode === "edit") {
    handleEditEmployeeSubmit();
  }
  // In the list and invite views, Enter does nothing.
}


// ===== Shared by all the panels =====

// The date, time and role at the top of a panel.
// Built with textContent, so a role name is shown as typed and never read as HTML.
function fillShiftPreview(container, shift) {
  const date = document.createElement("div");
  date.className = "preview-date";
  date.textContent = formatDay(parseDate(shift.date));
  const details = document.createElement("div");
  const role = document.createElement("span");
  role.className = "role";
  role.textContent = shift.role;
  details.append(`${formatTime(shift.start)} – ${formatTime(shift.end)} · `, role);
  container.replaceChildren(date, details);
}

// Tapping the dimmed area outside a panel closes it.
// The panel's padding is on its <form>, so a click whose target is the <dialog>
// itself can only be a click outside the panel.
function closeOnBackdropClick(dialog, closePanel) {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      closePanel();
    }
  });
}


// ===== Set up the controls once when the page loads =====

function setUp() {
  const select = document.getElementById("user-select");
  // Only Active employees can be picked: Invited ones have no account yet.
  for (const person of employees.filter((e) => e.status === "active")) {
    const option = document.createElement("option");
    option.value = person.name;
    option.textContent = person.name;
    select.appendChild(option);
  }
  select.value = currentUser;
  select.addEventListener("change", () => {
    currentUser = select.value;
    // Groups opened for the last person shouldn't stay open for the next one.
    openGroupKeys.clear();
    closedGroupKeys.clear();
    // Undo is a manager's tool: switching away makes the removal final.
    if (!isManager()) {
      finishPendingRemoval();
    }
    hideBuilderMessages();
    // Whatever is typed on My Availability belongs to the last person.
    resetAvailabilityForm();
    hideAvailError();
    document.getElementById("avail-list-error").hidden = true;
    render();
  });

  for (const tab of document.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => {
      currentTab = tab.dataset.tab;
      render();
      window.scrollTo(0, 0);
    });
  }

  for (const button of document.querySelectorAll("[data-view]")) {
    button.addEventListener("click", () => {
      currentView = button.dataset.view;
      scrollListToFocus = currentView === "list";
      render();
    });
  }

  document.getElementById("prev-btn").addEventListener("click", () => moveFocus(-1));
  document.getElementById("next-btn").addEventListener("click", () => moveFocus(1));
  document.getElementById("today-btn").addEventListener("click", () => {
    focusDate = new Date();
    render();
  });

  // Drop panel
  const dialog = document.getElementById("drop-dialog");
  document.getElementById("drop-emergency").addEventListener("change", updateDropNextStep);
  document.getElementById("drop-reason").addEventListener("input", hideDropError);
  document.getElementById("drop-keep").addEventListener("click", closeDropPanel);
  // "submit" fires when "Drop shift" is pressed. handleDropSubmit is yours (bottom of file).
  document.getElementById("drop-form").addEventListener("submit", handleDropSubmit);
  closeOnBackdropClick(dialog, closeDropPanel);
  dialog.addEventListener("close", () => {
    shiftIdBeingDropped = null;
  });

  // Add / Edit shift panel
  const shiftDialog = document.getElementById("shift-dialog");
  document.getElementById("add-shift-btn").addEventListener("click", () => openAddShiftForm(toDateText(focusDate)));
  document.getElementById("shift-to").addEventListener("input", updateWeekdayVisibility);
  document.getElementById("shift-date").addEventListener("change", () => {
    const from = document.getElementById("shift-date").value;
    if (from && document.getElementById("shift-to").value === "") {
      tickOnlyWeekday(parseDate(from).getDay());
    }
  });
  // Any change anywhere in the form: clear the old error and recheck the warnings.
  // ("input" fires while typing; "change" fires when a dropdown or checkbox changes.)
  for (const eventName of ["input", "change"]) {
    document.getElementById("shift-form").addEventListener(eventName, (event) => {
      hideShiftFormError();
      // Everything except picking a person can change who's preferred or off, so sort again.
      // .closest() looks for a matching parent: here, "was this one of the person dropdowns?"
      if (!event.target.closest("#shift-person-list")) {
        refreshPersonDropdowns();
        renderShiftDay();
      }
      updateShiftWarnings();
    });
  }
  document.getElementById("shift-cancel").addEventListener("click", closeShiftForm);
  document.getElementById("shift-form").addEventListener("submit", handleShiftFormSubmit);
  closeOnBackdropClick(shiftDialog, closeShiftForm);
  shiftDialog.addEventListener("close", () => {
    shiftIdBeingEdited = null;
  });

  // Undo after Remove: your handler gets the shift the message is offering back.
  document.getElementById("undo-btn").addEventListener("click", () => handleUndoRemove(undoShift));

  // Staff panel
  document.getElementById("staff-btn").addEventListener("click", openStaffPanel);
  document.getElementById("staff-close").addEventListener("click", closeStaffPanel);
  document.getElementById("staff-add").addEventListener("click", showAddEmployeeForm);
  document.getElementById("staff-back").addEventListener("click", showStaffList);
  document.getElementById("staff-done").addEventListener("click", showStaffList);
  document.getElementById("staff-copy").addEventListener("click", copyInviteLink);
  document.getElementById("staff-form").addEventListener("submit", handleStaffFormSubmit);
  document.getElementById("staff-form").addEventListener("input", () => {
    document.getElementById("staff-error").hidden = true;
  });
  closeOnBackdropClick(document.getElementById("staff-dialog"), closeStaffPanel);

  // Remove shift panel
  const removeDialog = document.getElementById("remove-dialog");
  document.getElementById("remove-keep").addEventListener("click", closeRemovePanel);
  // "Remove shift" calls your handleRemoveConfirm (bottom of file).
  document.getElementById("remove-confirm").addEventListener("click", handleRemoveConfirm);
  closeOnBackdropClick(removeDialog, closeRemovePanel);
  removeDialog.addEventListener("close", () => {
    shiftIdBeingRemoved = null;
  });

  setUpAvailability();
  setUpBuilder();
}

setUp();
render();


// =====================================================================
// YOUR TURN: button click handlers
// The buttons already call these functions with the shift's id.
// Fill in the bodies. Each one ends by calling render() so the page updates.
// =====================================================================

// Runs when "Drop shift" is pressed in the Drop panel.
// (The Drop button itself now opens the panel: openDropPanel above.)
function handleDropSubmit(event) {
  event.preventDefault();
  const shift = findShift(shiftIdBeingDropped);
  const reason = document.getElementById("drop-reason").value.trim();
  const isEmergency = document.getElementById("drop-emergency").checked;
  try {
    dropShift(shift, reason, isEmergency);
    closeDropPanel();
    render();
  } catch (error) {
    showDropError(error.message);
  }
}

// Runs when "Cancel drop" is pressed on a shift you dropped that nobody has claimed.
function handleCancelDropClick(shiftId) {
  const shift = findShift(shiftId);
  try {
    cancelDrop(shift);
    render();
  } catch (error) {
    alert(error.message);
  }
} 

function handleClaimClick(shiftId) {
  const shift = findShift(shiftId);
  try {
    claimShift(shift, currentUser, employees, shifts);
    // Approval is off in Settings: confirm the claim straight away.
    if (!scheduleSettings.claimsNeedApproval) {
      approveClaim(shift, shifts);
      // TODO (phase 6): tell the manager.
    }
    render();
  } catch (error) {
    alert(error.message);
  }
}

function handleApproveClick(shiftId) {
  const shift = findShift(shiftId);
  try {
    approveClaim(shift, shifts);
    render();
  } catch (error) {
    alert(error.message);
  }
}

// Runs when "Add shift" is pressed in the Add shift panel.
// (handleShiftFormSubmit calls this; Edit is already handled there.)
function handleAddShiftSubmit() {
  try {
    const dates = readShiftDates();   // e.g. ["2026-12-21", "2026-12-22", ...]; throws if the range is bad
    const base = readShiftForm();     // { date, start, end, role, assignedTo: ["Ben", null] }
  // 1. Check every date first, so a problem adds nothing at all:
    for (const date of dates) {
      checkShiftDetails({ ...base, date }, employees, roles);
    }
  // 2. Add shifts, { ...base, date } is a copy of base with a different date.
    for (const date of dates) {
      addShift(shifts, { ...base, date }, employees, roles);
    }
    closeShiftForm();
    render();
  } catch (error) {
    showShiftFormError(error.message);   // e.g. "Amy is picked twice"
  }
  // Warnings (unavailable, overlapping) are already shown by the form and don't block saving.
}

// Runs when "Remove shift" is pressed in the Remove panel.
function handleRemoveConfirm() {
  // shiftIdBeingRemoved holds the id of the shift the panel is showing.
  // removeShift returns the shift it took out; keep it so Undo can put it back.
  try {
    const removed = removeShift(shifts, shiftIdBeingRemoved);
    closeRemovePanel();
    render();
    showUndoToast(removed);   // "Removed ..." with Undo for a few seconds
  } catch (error) {
    showRemoveError(error.message);   // shows inside the panel
  }
}

// Runs when "Add employee" is pressed in the Staff panel.
function handleAddEmployeeSubmit() {
  try {
    const newEmployee = addEmployee(employees, readEmployeeForm(), roles);
    showInviteLink(newEmployee);   // shows the placeholder link and Copy button
    render();
  } catch (error) {
    showStaffError(error.message); // e.g. "Enter a valid email address"
  }
}

// Runs when "Save changes" is pressed while editing an employee's roles.
function handleEditEmployeeSubmit() {
  // employeeBeingEdited holds the name of the person being edited.
  try {
    const person = employees.find((e) => e.name === employeeBeingEdited);
    if (!person) {
      throw new Error("Employee not found");
    }
    setEmployeeRoles(person, checkedRoles(), roles);
    showStaffList();   // back to the list, showing the new roles
    render();          // shift dropdowns and Claim buttons use roles, so redraw
  } catch (error) {
    showStaffError(error.message);
  }
}

// Runs when Undo is pressed. shift is the one removeShift returned.
function handleUndoRemove(shift) {
  try {
    restoreShift(shifts, shift);   // puts it back (from js/shifts.js)
    hideUndoToast();               // also cancels the timer, so nobody is notified
    render();
  } catch (error) {
     showUndoError(error.message);  // e.g. "That shift is already back"
  }
}


// =====================================================================
// YOUR TURN (phase 4): availability click handlers
// The page already calls these. 
// =====================================================================

// Runs when "Mark unavailable" or "Mark preferred" is pressed on My Availability.
// (The page already stopped the form from reloading the page.)
// It only opens the preview. Your handleConfirmPreviewClick (next) does the saving.
function handleMarkAvailabilitySubmit() {
  try {
    openPreview(planAvailability(currentEmployee(), readAvailabilityKind(), readAvailabilityEntries(),
      null, availabilityPeriods(), availabilitySettings, todayText())); // null: nothing is being edited
  } catch (error) {
    showAvailError(friendlyWarning(error.message));
  }
}

// Runs when "Confirm changes" is pressed in the preview.
// availabilityPlan is the plan the preview is showing: { unavailable, preferred, changes, skipped }.
function handleConfirmPreviewClick() {
  try {
    const plan = availabilityPlan;
    applyPlan(currentEmployee(), plan);
    const skipped = plan.skipped;
    closePreview();
    finishAvailabilityForm();
    render();
    showSkippedDates(skipped);
  } catch (error) {
    showPreviewError(error.message);
  }
}


// Runs when Remove is pressed next to an unavailable time in the My Availability list.
// entry is that item from currentEmployee().unavailable.
function handleRemoveUnavailableClick(entry) {
  try {
    const skipped = removeUnavailable(currentEmployee(), entry, availabilityPeriods(), availabilitySettings, todayText());
    document.getElementById("avail-list-error").hidden = true;
    resetAvailabilityForm();      // in case this entry was being edited
    render();
    showSkippedDates(skipped);    // closed dates of a repeat stay; say which
  } catch (error) {
    showAvailListError(error.message);   // shows above the list
  }
}

// Runs when "Confirm availability for ..." is pressed on My Availability.
function handleConfirmAvailabilityClick() {
  confirmAvailability(currentEmployee(), upcomingPeriod, availabilitySettings, todayText());
  render(); // the button and the reminder disappear, because confirmationStatus changed
}

// Runs when the manager taps a shift on Team Availability.
// shiftIds is a list of ids: one for a single spot, e.g. [12], or several when they tap a whole
// "2 of 3 filled" shift in the Month view, e.g. [43, 44, 45].
function handleTeamShiftClick(shiftIds) {
  if (shiftIds.length === 1) {
    openEditShiftForm(shiftIds[0]);
    return;
  }
  // Edit changes one spot, so show the day and let the manager pick which.
  openDayList(findShift(shiftIds[0]).date);
}

// Runs when the manager changes the due days or flips "Allow changes after the due date".
function handleAvailabilitySettingsChange() {
  const daysText = document.getElementById("avail-due-days").value;
  const days = Number(daysText);
  const allowLate = document.getElementById("avail-allow-late").checked;

  if (daysText === "" || !Number.isInteger(days) || days < 0) {
    showAvailSettingsError("Enter a whole number of days, 0 or more");
    return;
  }

  availabilitySettings.dueDaysBefore = days;
  availabilitySettings.allowLateChanges = allowLate;
  hideAvailSettingsError();
  render();
}


// =====================================================================
// Schedule Builder click handlers (phase 4), written by Claude
// Like yours above: read the page, call a rule, then render().
// =====================================================================

// Runs when "Start period" is pressed, with one of the three ways picked.
function handleStartPeriodClick() {
  const how = document.querySelector('input[name="start-how"]:checked').value; // "copy", "templates" or "empty"
  finishPendingRemoval();
  try {
    const result = startPeriod(periods, shifts, how, { templates, employees, roles, settings: scheduleSettings });
    showBuilderPeriod(result.period.start);
    render();
    showBuilderMessage(startedText(result));
  } catch (error) {
    showBuilderError(error.message); // e.g. "Add a template first, in Manage under Settings"
  }
}

// Runs when "Clear draft" is pressed in the Start over panel. Then the three ways show again.
function handleStartOverConfirm() {
  finishPendingRemoval(); // or Undo could put a shift back into the cleared draft
  try {
    const period = builderPeriod();
    startOver(periods, shifts, period);
    // New shifts can reuse the cleared ones' ids, so forget which ones Auto-fill filled.
    autoFilled = autoFilled.filter((item) => !isInPeriod(item.date, period));
    closeClearPanel();
    showBuilderPeriod(null);
    openStartPanel(); // this also calls render()
  } catch (error) {
    closeClearPanel();
    showBuilderError(error.message);
  }
}

// Runs when the manager changes the period length or the release day in Settings.
function handlePeriodSettingsChange() {
  // An empty box would become 0 (Number("") is 0), so turn it into NaN, "not a number".
  const readNumber = (id) => {
    const text = document.getElementById(id).value;
    return text === "" ? NaN : Number(text);
  };
  try {
    setPeriodSettings(scheduleSettings, { weeks: readNumber("period-weeks"), releaseDaysBefore: readNumber("release-days") });
    hidePeriodSettingsError();
    render();
  } catch (error) {
    showPeriodSettingsError(error.message);
  }
}

// Runs when the template panel's main button is pressed, to add or to save changes.
function handleTemplateSubmit() {
  try {
    if (templateIdBeingEdited === null) {
      addTemplate(templates, readTemplateForm(), employees, roles);
    } else {
      updateTemplate(templates, templateIdBeingEdited, readTemplateForm(), employees, roles);
    }
    closeTemplatePanel();
    render();
  } catch (error) {
    showTemplateError(error.message);
  }
}

function handleRemoveTemplateClick(id) {
  removeTemplate(templates, id);
  render();
}

// Runs when a person is tapped in the spot panel. Someone who's off can still be picked:
// the grid then flags it.
function handlePickPersonClick(shiftId, name) {
  const shift = findShift(shiftId);
  try {
    // { ...shift, assignedTo: [name] } copies the shift with the new person, as the Edit form would.
    editShift(shift, { ...shift, assignedTo: [name] }, employees, roles);
  } catch (error) {
    showSpotError(error.message);
    return;
  }
  goToNextSpot();
}

// Runs when "Approve Amy" is pressed in the spot panel, for a spot someone has claimed.
function handleApproveInBuilderClick(shiftId) {
  try {
    approveClaim(findShift(shiftId), shifts);
  } catch (error) {
    showSpotError(error.message); // e.g. "Amy already works at that time"
    return;
  }
  goToNextSpot();
}

// Redraws the page. If the spot came from a day with more open spots, goes on to the next one.
function goToNextSpot() {
  render();
  if (spotDate !== null && openSpotsOn(spotDate).length > 0) {
    openSpotPanel(spotDate);
  } else {
    closeSpotPanel();
  }
}

// Runs when "Auto-fill open spots" is pressed. canWork is yours (js/shifts.js): it decides who
// can take a spot. Until it's written, this shows its message and changes nothing.
function handleAutoFillClick() {
  try {
    const { filled, openCount } = autoFill(shifts, builderPeriod(), availabilityStaff(), todayText(), canWork);
    autoFilled = [...autoFilled, ...filled]; // keep earlier ones, so their * and Undo still work
    render();
    if (openCount === 0) {
      showBuilderMessage("There are no open spots to fill.");
      return;
    }
    const left = openCount - filled.length;
    showBuilderMessage(`Filled ${filled.length} of ${countText(openCount, "open spot")}. ` +
      (left > 0 ? `Nobody is free for the other ${left}. ` : "") + "Check the ones marked * before you publish.");
  } catch (error) {
    showBuilderError(error.message);
  }
}

function handleUndoAutoFillClick() {
  const inPeriod = autoFilled.filter((item) => isInPeriod(item.date, builderPeriod()));
  undoAutoFill(shifts, inPeriod);
  autoFilled = autoFilled.filter((item) => !inPeriod.includes(item));
  render();
  showBuilderMessage("Undid Auto-fill. Spots you changed yourself were left as they are.");
}

// Runs when "Publish" (or "Publish anyway") is pressed in the checklist.
function handlePublishClick() {
  const period = builderPeriod();
  try {
    publishPeriod(period, todayText());
    // TODO (phase 6): send each person ONE notification for the period, not one per shift.
    autoFilled = autoFilled.filter((item) => !isInPeriod(item.date, period)); // the review is over
    closePublishPanel();
    showBuilderPeriod(period.start); // stay on this period; the page would move to the next draft
    render();
    showBuilderMessage(`Published ${shortPeriodText(period)}. Employees can see it now.`);
  } catch (error) {
    showPublishError(error.message);
  }
}

// Runs when "Decline" is pressed on a claim. The shift needs cover again.
function handleDeclineClick(shiftId) {
  // The button only shows on pending shifts, which is all declineClaim checks for.
  declineClaim(findShift(shiftId));
  // TODO (phase 6): tell the person who claimed it.
  render();
}

function handleAddRoleClick() {
  const input = document.getElementById("role-new");
  try {
    addRole(roles, input.value);
    input.value = "";
    hideRoleError();
    render();
  } catch (error) {
    showRoleError(error.message);
  }
}

// Runs when Save is pressed next to a role's new name.
function handleRenameRoleClick(role) {
  finishPendingRemoval(); // a removed shift waiting for Undo would come back with the old name
  try {
    renameRole(roles, role, document.getElementById("role-rename").value, employees, shifts, templates);
    // Auto-fill's notes about what it filled keep the role too. Without this, their * would go away.
    const newName = document.getElementById("role-rename").value.trim();
    autoFilled = autoFilled.map((item) => (item.role === role ? { ...item, role: newName } : item));
    startRenamingRole(null);
    render();
  } catch (error) {
    showRoleError(error.message);
  }
}

function handleRemoveRoleClick(role) {
  finishPendingRemoval(); // or Undo could bring back a shift whose role is gone
  try {
    removeRole(roles, role, employees, shifts, templates, todayText());
    hideRoleError();
    render();
  } catch (error) {
    showRoleError(error.message);
  }
}

function handleApprovalSettingChange() {
  scheduleSettings.claimsNeedApproval = document.getElementById("claims-need-approval").checked;
  render();
}
