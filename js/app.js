// js/app.js builds the Schedule page.
// It loads after the rules (js/shifts.js and others) and js/state.js, so it can use them and the lists
// it draws: employees, shifts, periods and so on. startApp, near the bottom, starts everything.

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
let store = null;             // where the data comes from and goes to (js/demo-store.js or js/db.js)
let loadedState = null;       // the data as it was last loaded, to compare the manager's changes with
let currentUser = null;       // the name of whoever is viewing
let currentTab = "schedule"; // "schedule", "open-shifts", "my-availability", "staff", "requests", "settings" or "more"
let managerView = "week";    // the manager's Schedule: "week" or "availability"

// True on screens 768px wide or more, the same line css/styles.css uses. setUp() keeps it up to date
// when the window is resized or a tablet is turned.
const laptopQuery = window.matchMedia("(min-width: 768px)");
let isLaptop = laptopQuery.matches;

// `condition ? a : b` is a short if/else: a when true, b when false.
let currentView = "week";        // "list" (laptop only), "week" or "month"

let focusDate = null;            // which day, week or month to show
let scrollListToFocus = true;    // List view: jump to focusDate on the next render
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
let staffMode = "add";           // the Staff panel's view: "add", "edit", "newlink", "deactivate", "reactivate" or "invite"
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
  return Boolean(currentEmployee()?.isManager); // ?. gives undefined instead of an error if there's nobody
}

// Who is looking, in the way droppedByFor (js/schedule.js) asks for it: it calls any manager "Manager".
function viewerName() {
  return isManager() ? "Manager" : currentUser;
}

// The employee object for whoever is viewing.
function currentEmployee() {
  return employees.find((e) => e.name === currentUser);
}

function needsCover(shift) {
  return shift.status === "offered" || shift.status === "open";
}

// Start at today if there are shifts around it (or none at all), otherwise at the first shift.
// (This only picks a date to show, so it can look at every shift.)
function pickStartDate() {
  if (shifts.length === 0) {
    return new Date();
  }
  const sorted = sortByDateAndTime(shifts);
  const first = sorted[0].date;
  const last = sorted[sorted.length - 1].date;
  const today = todayText();
  if (today >= first && today <= last) {
    return parseDate(today);
  }
  return parseDate(first);
}

// Someone may already be waiting for an answer. Says so, with an Approve button, before the manager
// picks anyone else. Returns a list of elements, empty when nobody has claimed the shift.
function claimNotice(shift, onApprove) {
  if (!shift.claimedBy) {
    return [];
  }
  const button = make("button", "btn-primary btn-wide", `Approve ${shift.claimedBy}`);
  button.type = "button";
  button.addEventListener("click", onApprove);
  return [make("p", "form-warning", `${shift.claimedBy} has claimed this and is waiting for your answer. Picking someone else cancels the claim.`), button];
}

// The "who" part of a card, e.g. "Amy" or "Nobody assigned". Coworkers never see who called in
// sick: droppedByFor (js/schedule.js) decides which names this viewer may see.
function whoText(shift) {
  if (shift.status === "pending") {
    const from = shift.assignedTo ? ` from ${shift.assignedTo}` : "";
    return `${shift.claimedBy} claimed it${from}`;
  }
  if (shift.assignedTo === null) {
    const name = droppedByFor(shift, viewerName());
    return name ? `Nobody assigned (dropped by ${name})` : "Nobody assigned";
  }
  return shift.assignedTo;
}


// ===== Building pieces of the page =====

// render() replaces the buttons it draws, so the one you just pressed is gone and the keyboard would
// start again from the top of the page. This puts the focus on the new one.
function focusOn(selector) {
  const element = document.querySelector(selector);
  if (element) {
    element.focus({ preventScroll: true });
  }
}

// Makes an element, e.g. make("p", "empty", "No shifts"). The text goes in with textContent, so
// names and notes people typed are never read as HTML.
function make(tag, className, text = "") {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

// Each role's color, by its place in the roles list: the first is green, the second gold, and later
// ones share three soft colors. The place stays the same when the manager renames a role.
function roleClass(role) {
  const index = roles.indexOf(role);
  return `role-color-${index < 2 ? index + 1 : 3 + ((index - 2) % 3)}`;
}

function roleChip(role) {
  return make("span", `role-chip role ${roleClass(role)}`, role);
}

// The round badge with someone's initials. Screen readers skip it, because the name is next to it.
function avatar(name) {
  const badge = make("span", "avatar", initials(name));
  badge.setAttribute("aria-hidden", "true");
  return badge;
}

// A day's heading: "Fri, Dec 25", or "Today · Thu, Dec 24".
function headingDay(dateText) {
  const text = formatDay(parseDate(dateText));
  return dateText === todayText() ? `Today · ${text}` : text;
}

// "Dec 21"
function shortDate(date) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// "Jan 11 – 17", or "Dec 28 – Jan 3" when the month changes.
function dateRangeText(from, to) {
  const sameMonth = from.getMonth() === to.getMonth() && from.getFullYear() === to.getFullYear();
  return `${shortDate(from)} – ${sameMonth ? to.getDate() : shortDate(to)}`;
}

function periodRangeText(period) {
  return dateRangeText(parseDate(period.start), parseDate(periodEndDate(period)));
}

// A green text button, like "See all".
function addLinkButton(parent, text, onClick) {
  const button = make("button", "link-btn", text);
  button.type = "button";
  button.addEventListener("click", onClick);
  parent.appendChild(button);
}

// A ⋯ button that opens a small menu. items is [{ text, onClick }].
// <details> opens and closes by itself; setUp() closes it when you click somewhere else.
function menuButton(label, items) {
  const menu = make("details", "menu");
  const summary = make("summary", "icon-btn", "⋯");
  summary.setAttribute("aria-label", label);
  const list = make("div", "menu-list");
  for (const { text, onClick } of items) {
    addButton(list, text, () => {
      menu.open = false;
      onClick();
    }, false);
  }
  menu.append(summary, list);
  return menu;
}

// One shift as a card in the Everyone view, with Drop or Cancel drop if it's yours. An open one
// taps open to Claim.
function shiftCard(shift) {
  const opens = canOpenToClaim(shift);
  const card = make(opens ? "details" : "div", `shift-card status-${shift.status} ${roleClass(shift.role)}`);
  const head = opens ? card.appendChild(make("summary", "")) : card;
  const top = make("div", "shift-top");
  top.appendChild(make("span", "shift-time", timeRangeText(shift.start, shift.end)));
  if (STATUS_LABELS[shift.status]) {
    top.appendChild(make("span", `tag tag-${shift.status}`, statusLabel(shift)));
  }
  const meta = make("div", "shift-meta");
  meta.append(roleChip(shift.role), ` ${whoText(shift)}`);
  if (isInvited(shift.assignedTo)) {
    meta.append(" ", make("span", "tag tag-invited", "Invite pending"));
  }
  head.append(top, meta);
  if (isMyShift(shift)) {
    addMyShiftButtons(card, shift); // js/my-pages.js
  } else if (opens) {
    card.appendChild(claimArea(shift));
  }
  return card;
}

// Manager only: who dropped the shift, whether it was an emergency, and why.
// Returns null (nothing to show) for everyone else.
function dropDetails(shift) {
  const isDropped = needsCover(shift) || shift.status === "pending";
  if (!isManager() || !shift.droppedBy || !isDropped) {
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
  time.textContent = timeRangeText(first.start, first.end);
  top.appendChild(time);
  if (group.shifts.some(needsCover)) {
    top.appendChild(make("span", "tag tag-need", "Needs cover"));
  }
  const meta = document.createElement("div");
  meta.className = "shift-meta";
  meta.append(roleChip(first.role), ` ${filled} of ${total} filled`);
  summary.append(top, meta);
  box.appendChild(summary);

  const spots = document.createElement("div");
  spots.className = "group-spots";
  for (const shift of group.shifts) {
    spots.appendChild(shiftCard(shift));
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

// Adds shift cards to parent. Spots of the same shift share one grouped card.
function appendShiftCards(parent, list) {
  for (const group of groupShifts(list)) {
    parent.appendChild(group.shifts.length === 1 ? shiftCard(group.shifts[0]) : shiftGroupCard(group));
  }
}

// Shifts grouped under day headings, in time order. Days with no shifts are skipped.
function renderDayGroups(container, list) {
  container.innerHTML = "";
  const sorted = sortByDateAndTime(list);
  // Each date once, in order. new Set(...) drops repeats; [... ] turns it back into a list.
  const dates = [...new Set(sorted.map((s) => s.date))];

  for (const date of dates) {
    const group = document.createElement("section");
    group.className = "day-group";
    group.dataset.date = date; // becomes data-date="2026-12-22" in the HTML

    const heading = document.createElement("h2");
    heading.textContent = headingDay(date);
    group.appendChild(heading);
    appendShiftCards(group, sorted.filter((s) => s.date === date));
    container.appendChild(group);
  }
}


// ===== Everyone: the whole team's shifts, in three views =====

function renderList() {
  const view = document.getElementById("schedule-view");
  view.className = "list-view";
  renderDayGroups(view, shiftsForViewer());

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

// Laptop: the same columns as My shifts, with everyone in them.
function renderWeek() {
  const view = document.getElementById("schedule-view");
  view.className = "everyone-week";
  view.replaceChildren();

  const monday = startOfWeek(focusDate);
  for (let i = 0; i < 7; i++) {
    const dateText = toDateText(addDays(monday, i));
    const column = make("section", "card my-day");
    if (dateText === todayText()) {
      column.classList.add("is-today");
    }
    column.append(dateBlock(dateText), ...shiftsOn(dateText).map(weekShiftBlock)); // dateBlock: js/my-pages.js
    view.appendChild(column);
  }
}

// Phone: the week as one list to scroll down, a heading per day.
function renderPhoneWeek() {
  const view = document.getElementById("schedule-view");
  view.className = "day-list";
  view.replaceChildren();

  const monday = startOfWeek(focusDate);
  for (let i = 0; i < 7; i++) {
    const dateText = toDateText(addDays(monday, i));
    const day = make("section", dateText === todayText() ? "day-group is-today" : "day-group");
    day.appendChild(make("h2", "", headingDay(dateText)));
    const dayShifts = shiftsOn(dateText);
    if (dayShifts.length === 0) {
      day.appendChild(make("p", "empty", "No shifts"));
    }
    day.append(...dayShifts.map(weekShiftBlock));
    view.appendChild(day);
  }
}

// Is this your shift, or one you dropped?
function isMyShift(shift) {
  return shift.assignedTo === currentUser || shift.droppedBy === currentUser;
}

// An open or dropped shift of someone else's, still to come: tapping it shows Claim, or why not.
function canOpenToClaim(shift) {
  return !isMyShift(shift) && needsCover(shift) && shift.date >= todayText();
}

// Why you can't claim this shift, or null if you can. The same checks, in the same order, as
// claimShift (js/shifts.js).
function claimProblem(shift) {
  const person = currentEmployee();
  if (!person.roles.includes(shift.role)) {
    return `${capitalize(shift.role)} only`;
  }
  if (isUnavailableFor(person, shift)) {
    return "You marked this time as Can't work";
  }
  if (hasOverlap(person.name, shift, shifts)) {
    return "You already work then";
  }
  return null;
}

function claimArea(shift) {
  const problem = claimProblem(shift);
  if (problem) {
    const isCantWork = isUnavailableFor(currentEmployee(), shift) && currentEmployee().roles.includes(shift.role);
    return make("p", isCantWork ? "cant-claim is-off" : "cant-claim", problem);
  }
  const actions = make("div", "card-actions");
  addButton(actions, "Claim shift", () => handleClaimClick(shift.id), true);
  return actions;
}

// The status tag's words. A claim of your own says what you're waiting for.
function statusLabel(shift) {
  return shift.status === "pending" && shift.claimedBy === currentUser ? "Waiting for approval" : STATUS_LABELS[shift.status];
}

// One person's shift in a week. Yours opens to show Drop shift or Cancel drop, and an open one
// shows Claim.
function weekShiftBlock(shift) {
  const isMine = isMyShift(shift);
  const opens = isMine || canOpenToClaim(shift);
  const block = make(opens ? "details" : "div", `shift-block status-${shift.status} ${roleClass(shift.role)}`);
  const head = opens ? block.appendChild(make("summary", "")) : block;
  head.append(make("span", "shift-block-time", timeRangeText(shift.start, shift.end)), roleChip(shift.role),
    make("span", "shift-block-name", whoText(shift)));
  if (STATUS_LABELS[shift.status]) {
    head.appendChild(make("span", `tag tag-${shift.status}`, statusLabel(shift)));
  }
  if (isInvited(shift.assignedTo)) {
    head.appendChild(make("span", "tag tag-invited", "Invite pending"));
  }
  if (isMine) {
    addMyShiftButtons(block, shift); // js/my-pages.js
  } else if (opens) {
    block.appendChild(claimArea(shift));
  }
  return block;
}

// Everyone's Month (laptop).
function renderMonth(view) {
  view.className = "month-grid card";
  view.innerHTML = "";

  for (const name of WEEKDAY_NAMES) {
    view.insertAdjacentHTML("beforeend", `<div class="month-weekday">${name}</div>`);
  }

  for (const date of monthGridDates(focusDate)) {
    view.appendChild(monthDayCell(date, focusDate.getMonth()));
  }
}

// One day in the month grid, with a short chip per shift. Tapping it opens List there.
function monthDayCell(date, month) {
  const dateText = toDateText(date);
  const dayShifts = shiftsOn(dateText);
  const coverCount = dayShifts.filter(needsCover).length;

  const cell = make("button", "month-day");
  cell.type = "button";
  if (date.getMonth() !== month) {
    cell.classList.add("other-month");
  }
  if (dateText === todayText()) {
    cell.classList.add("is-today");
  }
  // Screen readers read this instead of the chips.
  cell.setAttribute("aria-label", `${formatDay(date)}: ${dayShifts.length} shifts, ${coverCount} need cover`);

  // Built with textContent, because chips can show people's names.
  cell.appendChild(make("span", "day-number", date.getDate()));

  // One chip per shift, or per group: "10:30 AM Kitchen 2/3".
  const chips = make("span", "chips");
  for (const group of groupShifts(dayShifts)) {
    const first = group.shifts[0];
    const chip = document.createElement("span");
    if (group.shifts.length === 1) {
      chip.className = `chip status-${first.status} ${roleClass(first.role)}`;
      chip.textContent = `${formatTime(first.start)} ${STATUS_LABELS[first.status] || first.assignedTo}`;
    } else {
      const cover = group.shifts.some(needsCover);
      chip.className = `chip status-${cover ? "open" : "scheduled"} ${roleClass(first.role)}`;
      const role = document.createElement("span");
      role.className = "role"; // CSS capitalizes it: "Kitchen"
      role.textContent = first.role;
      chip.append(`${formatTime(first.start)} `, role, ` ${filledCount(group)}/${group.shifts.length}`);
    }
    chips.appendChild(chip);
  }
  cell.appendChild(chips);

  cell.addEventListener("click", () => {
    focusDate = date;
    currentView = "list";
    scrollListToFocus = true;
    render();
  });
  return cell;
}


// ===== Redraw everything from the current state =====
// Every click changes a state variable and then calls render().

function render() {
  upcomingPeriod = findUpcomingPeriod(periods, scheduleSettings, todayText());
  fixCurrentTab();
  renderNavigation();
  for (const id of ["open-shifts", "my-availability", "staff", "requests", "settings", "more"]) {
    document.getElementById(`${id}-tab`).hidden = currentTab !== id;
  }
  // Schedule is one tab with two pages: the employees' and the manager's.
  document.getElementById("schedule-tab").hidden = currentTab !== "schedule" || isManager();
  document.getElementById("builder-tab").hidden = currentTab !== "schedule" || !isManager();

  if (isManager()) {
    renderTeamAvailability();
    renderBuilder();
    renderStaffList();
    renderRequests();
    renderAvailabilitySettings();
    renderScheduleSettings();
    renderDayList();
  } else {
    clearManagerPages();
    renderSchedule();
    renderOpenShifts();
    renderMyAvailability();
  }

  renderConfirmation();
  renderPublishReminder();
  askForOpeningHours();
}

// A hidden page's text is still in the page. The manager's pages and panels show drop reasons, sick
// calls and people's notes, so empty them when an employee is viewing. They're redrawn when the
// manager comes back. (An employee's store never
// loads them either, so this only clears what the demo's last viewer left behind.)
function clearManagerPages() {
  for (const id of ["requests-list", "builder-grid", "team-avail-view", "team-confirmed",
    "shift-drop-info", "shift-day-summary", "shift-person-list", "shift-warning", "day-summary",
    "spot-preview", "spot-choices", "publish-checklist", "remove-preview", "remove-message"]) {
    document.getElementById(id).replaceChildren();
  }
}

// The tabs each person has. More is for phones, where the bar has room for four.
function tabsForViewer() {
  if (isManager()) {
    return isLaptop ? ["schedule", "staff", "requests", "settings"] : ["schedule", "requests", "staff", "more"];
  }
  return isLaptop ? ["schedule", "open-shifts", "my-availability"] : ["schedule", "open-shifts", "my-availability", "more"];
}

// "Viewing as" or the screen size may have changed. If this tab is gone, go to Schedule.
function fixCurrentTab() {
  const isSettingsOnPhone = currentTab === "settings" && isManager(); // opened from More
  if (!tabsForViewer().includes(currentTab) && !isSettingsOnPhone) {
    currentTab = "schedule";
  }
}

function renderNavigation() {
  const shown = tabsForViewer();
  for (const tab of document.querySelectorAll(".tab")) {
    tab.hidden = !shown.includes(tab.dataset.tab);
    const isCurrent = tab.dataset.tab === currentTab || (tab.dataset.tab === "more" && currentTab === "settings");
    // aria-current tells screen readers which page this is, and css/styles.css colors it.
    if (isCurrent) {
      tab.setAttribute("aria-current", "page");
    } else {
      tab.removeAttribute("aria-current");
    }
  }
  document.getElementById("schedule-tab-label").textContent = isLaptop && !isManager() ? "My schedule" : "Schedule";

  // Red counts: what this person can act on. "" hides the badge.
  const openCount = isManager() ? 0 : claimableShifts().length;
  const requestCount = shifts.filter((s) => s.status === "pending").length;
  showCount("open-shifts-count", openCount, "you can claim");
  showCount("requests-count", requestCount, "waiting");

  // "Viewing as" (demo) or the person's name and Sign out (real accounts) moves between the top bar
  // (laptop) and the More page (phone).
  document.getElementById("user-picker").hidden = !store.isDemo;
  document.getElementById("account-box").hidden = store.isDemo;
  document.getElementById("account-name").textContent = currentUser;
  document.getElementById("account-avatar").textContent = initials(currentUser);
  const picker = document.getElementById(store.isDemo ? "user-picker" : "account-box");
  const home = isLaptop ? document.querySelector(".top-bar") : document.getElementById("more-user");
  if (picker.parentElement !== home) {
    home.appendChild(picker);
  }
  document.getElementById("user-avatar").textContent = initials(currentUser);
  document.getElementById("more-settings").hidden = !isManager();
}

function showCount(id, count, words) {
  const badge = document.getElementById(id);
  badge.textContent = count > 0 ? count : "";
  badge.setAttribute("aria-label", count > 0 ? `${count} ${words}` : "");
}

// The employees' Schedule: My shifts, or Everyone in one of its three views.
function renderSchedule() {
  for (const button of document.querySelectorAll("[data-scope]")) {
    button.setAttribute("aria-pressed", button.dataset.scope === scheduleScope);
  }
  document.getElementById("my-schedule").hidden = scheduleScope !== "mine";
  document.getElementById("everyone-schedule").hidden = scheduleScope !== "everyone";
  if (scheduleScope === "mine") {
    // Someone else's cards could still be here from before "Viewing as" changed.
    document.getElementById("schedule-view").replaceChildren();
    renderMySchedule(); // js/my-pages.js
    return;
  }

  for (const button of document.querySelectorAll("[data-view]")) {
    button.setAttribute("aria-pressed", button.dataset.view === currentView);
  }
  const view = everyoneView();
  document.getElementById("date-nav").hidden = view === "list";
  if (view === "list") {
    renderList();
  } else if (view === "month") {
    renderMonth(document.getElementById("schedule-view"));
  } else if (isLaptop) {
    renderWeek();
  } else {
    renderPhoneWeek();
  }
  updateRangeLabel();
  renderEveryoneLegend();
}

// Which of Everyone's views is showing. A phone only has the week.
function everyoneView() {
  return isLaptop ? currentView : "week";
}

// The legend covers only the shifts this view shows.
function renderEveryoneLegend() {
  const view = everyoneView();
  let dates = null; // List shows every date
  if (view === "week") {
    const monday = startOfWeek(focusDate);
    dates = [0, 1, 2, 3, 4, 5, 6].map((i) => toDateText(addDays(monday, i)));
  } else if (view === "month") {
    dates = monthGridDates(focusDate).map(toDateText);
  }
  const shown = dates === null ? shiftsForViewer() : shiftsForViewer().filter((s) => dates.includes(s.date));
  fillShiftLegend(document.getElementById("schedule-legend"), shown); // js/my-pages.js
}

// Every day in a month calendar: whole weeks, Monday to Sunday, so the grid has no gaps.
function monthGridDates(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const end = addDays(startOfWeek(new Date(year, month + 1, 0)), 6); // "day 0" of next month = last day of this one
  const dates = [];
  for (let date = startOfWeek(new Date(year, month, 1)); date <= end; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

function updateRangeLabel() {
  const monday = startOfWeek(focusDate);
  document.getElementById("range-label").textContent = everyoneView() === "week"
    ? dateRangeText(monday, addDays(monday, 6))
    : focusDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

// Prev (-1) and Next (+1) move one week or one month.
function moveFocus(step) {
  if (everyoneView() === "week") {
    focusDate = addDays(focusDate, 7 * step);
  } else {
    focusDate = new Date(focusDate.getFullYear(), focusDate.getMonth() + step, 1);
  }
  scrollListToFocus = true;
  render();
}


// ===== Availability (phase 4) =====
// The rules (adding, removing, "is this person unavailable?") are in js/shifts.js.
// This part draws the two pages: Availability (employees) and Team Availability (in the manager's Schedule).

// Every period, for deciding which dates are late or closed: the started ones, plus the upcoming
// one, which might not be started yet.
function availabilityPeriods() {
  return hasScheduleDates() ? [...periods, upcomingPeriod] : [];
}

// False in a new cafe until the manager picks when the first schedule starts. Until then upcomingPeriod is
// only a guess that keeps the pages working: nothing is due, so nothing can be late.
function hasScheduleDates() {
  return periods.length > 0 || Boolean(scheduleSettings.firstPeriodStart);
}

// The period employees mark availability for. render() works it out again on every redraw,
// because the manager can start new periods.
let upcomingPeriod = null;
let myAvailView = "month";              // Availability: "list" or "month"
let myAvailMonth = null;                // which month Availability shows
let availDay = null;                    // the day the employee tapped, like "2027-01-12", or null
let isAvailFormOpen = false;            // is the form for adding or editing a time showing?
let teamView = isLaptop ? "month" : "list"; // Team Availability: "list" or "month"
let teamMonth = null;                   // which month the team Month view shows
let availabilityEdit = null;            // the entry being edited, as { entry, kind }, or null
let availabilityPlan = null;            // what the preview panel is showing (from planAvailability), or null
let dayListDate = null;                 // the day the day list panel is open for, or null
const hiddenPeople = new Set();         // names the manager unticked in the filters

// "2027-01-04" → "Mon, Jan 4"
function dayText(dateText) {
  return formatDay(parseDate(dateText));
}

// Everyone who works here now (not the manager, and not people who've left).
function availabilityStaff() {
  return employees.filter((e) => !e.isManager && e.status !== "inactive");
}

// The banner at the top of both tabs: what period, when it's due, and whether it's closed.
// Returns { text, kind } where kind is "on-time", "late" or "closed" (used for the color).
function availabilityStatus() {
  if (!hasScheduleDates()) {
    return { text: "", kind: "on-time" };
  }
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
  return banner;
}

// The pill next to the title: "✓ Jan 11–24 confirmed", or "Due Mon, Jan 4".
function renderAvailabilityPill() {
  const pill = document.getElementById("avail-status");
  pill.hidden = !hasScheduleDates();
  const status = confirmationStatus(currentEmployee(), upcomingPeriod);
  const isConfirmed = status !== "missing";
  pill.className = isConfirmed ? "pill pill-done" : "pill pill-due";
  pill.textContent = isConfirmed
    ? `✓ ${periodRangeText(upcomingPeriod).replace(" – ", "–")} confirmed`
    : `Due ${dayText(availabilityDueDate(upcomingPeriod, availabilitySettings))}`;
  if (status === "late") {
    pill.append(" ", lateTag());
  }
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

// The employee's Confirm box on Availability, and the reminder on the other tabs.
function renderConfirmation() {
  const person = currentEmployee();
  const status = isManager() || !hasScheduleDates() ? "confirmed" : confirmationStatus(person, upcomingPeriod); // yours (js/shifts.js)
  const due = dayText(availabilityDueDate(upcomingPeriod, availabilitySettings));
  const isLate = isPastDue(upcomingPeriod, availabilitySettings, todayText());
  const request = isLate
    ? `Your availability for ${periodText()} isn't confirmed. It was due ${due}, so confirming now is marked late.`
    : `Please confirm your availability for ${periodText()} by ${due}.`;

  const reminder = document.getElementById("confirm-reminder");
  // My schedule on a laptop says it in the sidebar already.
  const isInSidebar = isLaptop && currentTab === "schedule" && scheduleScope === "mine";
  reminder.hidden = status !== "missing" || currentTab === "my-availability" || isInSidebar;
  document.getElementById("confirm-reminder-text").textContent = request;
  if (isManager()) {
    return;
  }

  // The box asks until they confirm. After that, the pill by the title says it's done.
  document.getElementById("confirm-box").hidden = status !== "missing";
  document.getElementById("confirm-btn").textContent = `Confirm ${periodRangeText(upcomingPeriod)}`;
  document.getElementById("confirm-text").textContent = `${request} Mark any times below first. If there are none, just confirm.`;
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

// ----- Availability (employee) -----

let areAvailTimesTyped = false; // until then, From and To follow the day's opening hours

// Closes the form and puts it back to how it starts: Can't work, All day and empty boxes.
function resetAvailabilityForm() {
  availabilityEdit = null;
  isAvailFormOpen = false;
  areAvailTimesTyped = false;
  document.getElementById("avail-form").reset();
  hideAvailError();
}

// "+ Add preference": opens the form, for the tapped day if there is one.
function openAvailabilityForm() {
  resetAvailabilityForm();
  isAvailFormOpen = true;
  document.getElementById("avail-from").value = availDay || "";
  render();
  document.getElementById("avail-form").scrollIntoView({ behavior: "smooth", block: "nearest" });
  focusOn("#avail-form input:checked");
}

// Edit: fills the form in from an entry. Saving goes to handleEditAvailabilitySubmit.
function startAvailabilityEdit(entry, kind) {
  resetAvailabilityForm();
  isAvailFormOpen = true;
  availabilityEdit = { entry, kind };
  // Only dates that can still change, so a repeat that has started continues from its next date.
  const { open } = splitDates(entry, availabilityPeriods(), availabilitySettings, todayText());
  document.getElementById(kind === "preferred" ? "avail-kind-preferred" : "avail-kind-off").checked = true;
  document.getElementById("avail-from").value = open[0];
  if (entry.start !== null) {
    document.getElementById("avail-all-day").checked = false;
    document.getElementById("avail-start").value = entry.start;
    document.getElementById("avail-end").value = entry.end;
    areAvailTimesTyped = true; // keep the entry's own times
  }
  if (open.length > 1) {
    document.getElementById("avail-repeat").checked = true;
    document.getElementById("avail-until").value = entry.repeatUntil;
  }
  document.getElementById("avail-note").value = entry.note || "";
  render();
  document.getElementById("avail-form").scrollIntoView({ behavior: "smooth", block: "center" });
  focusOn("#avail-form input:checked");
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
  // Remember which version of their availability this was worked out from (see saveAvailability in js/db.js).
  availabilityPlan = { ...plan, version: currentEmployee().availabilityVersion };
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

// After saving, the form has done its job, so it closes.
function finishAvailabilityForm() {
  resetAvailabilityForm();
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

// Reads the All day box and the times.
// Returns { start: null, end: null } for all day, or { start: "09:00", end: "12:00" }.
function readAvailabilityForm() {
  if (document.getElementById("avail-all-day").checked) {
    return { start: null, end: null };
  }
  const start = snapTime(document.getElementById("avail-start").value); // "" if left empty
  const end = snapTime(document.getElementById("avail-end").value);
  if (!start || !end) {
    throw new Error("Pick a start and end time");
  }
  return { start, end };
}

// The days the form is about: every day from Date to To date, or [] if there's no date yet.
// Throws if the range is bad.
function readAvailabilityDates() {
  const from = document.getElementById("avail-from").value;
  const to = document.getElementById("avail-to").value;
  if (document.getElementById("avail-repeat").checked && from) {
    return [from]; // a repeat starts on Date; Until says where it ends
  }
  if (from || to) {
    return datesInRange(from, to, [0, 1, 2, 3, 4, 5, 6]); // every weekday
  }
  return [];
}

// Everything in the form, as a list of entries ready for planAvailability:
// [{ date, start, end, repeatUntil, note }], one per day (or one per weekly repeat).
// Throws an Error with a message for the form if something is missing.
function readAvailabilityEntries() {
  const dates = readAvailabilityDates();
  if (dates.length === 0) {
    throw new Error("Pick a date");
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
  const banner = showBanner("my-avail-banner");
  banner.hidden = availabilityStatus().kind === "on-time"; // the pill already says when it's due
  renderAvailabilityPill();

  for (const button of document.querySelectorAll("[data-my-view]")) {
    button.setAttribute("aria-pressed", button.dataset.myView === myAvailView);
  }
  document.getElementById("my-avail-month-view").hidden = myAvailView !== "month";
  document.getElementById("my-avail-list-view").hidden = myAvailView !== "list";

  document.getElementById("my-avail-month").textContent =
    myAvailMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const grid = document.getElementById("my-avail-calendar");
  grid.innerHTML = "";
  for (const name of WEEKDAY_NAMES) {
    grid.appendChild(make("div", "month-weekday", name[0])); // "M", "T", "W"...
  }
  const year = myAvailMonth.getFullYear();
  const month = myAvailMonth.getMonth();
  let date = startOfWeek(new Date(year, month, 1));
  const end = addDays(startOfWeek(new Date(year, month + 1, 0)), 6);
  while (date <= end) {
    grid.appendChild(myAvailDayCell(person, date, month));
    date = addDays(date, 1);
  }

  renderAvailabilityDay(person);
  renderAvailabilityForm();
  renderMyAvailabilityList(person);
}

// ----- The day bar -----

// A thin bar for one day, with a colored piece for each marked time and shift. entries is
// { off, preferred, work }. Returns null for no bar: nothing is on the day, or the cafe is closed.
// shiftsOn leaves draft shifts out for employees, so a bar can't hint at an unpublished one.
function dayBar(dateText, entries, isLarge) {
  const span = dayBarSpan(cafeSettings.openingHours, dateText, shiftsOn(dateText));
  if (span === null) {
    return null;
  }
  const segments = dayBarSegments(entries, span); // yours (js/hours.js)
  if (segments.length === 0) {
    return null; // no empty tracks
  }
  const bar = make("span", isLarge ? "day-bar is-large" : "day-bar");
  bar.setAttribute("aria-hidden", "true"); // the same thing is in words next to it
  for (const { kind, left, width } of segments) {
    const piece = make("span", `bar-piece bar-${kind}`);
    piece.style.left = `${left}%`;
    piece.style.width = `${width}%`;
    bar.appendChild(piece);
  }
  if (!isLarge) {
    return bar;
  }
  // The big one says what its two ends are.
  const box = make("div", "day-bar-box");
  const ends = make("div", "day-bar-ends");
  ends.append(make("span", "", formatTime(span.start)), make("span", "", formatTime(middleTime(span))),
    make("span", "", formatTime(span.end)));
  box.append(bar, ends);
  return box;
}

// The time halfway between span.start and span.end, like "15:30".
function middleTime(span) {
  const minutes = Math.round((hoursFromTime(span.start) + hoursFromTime(span.end)) * 30);
  const two = (n) => String(n).padStart(2, "0");
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

// Shifts as the { start, end } list that dayBarSegments draws as entries.work.
function workTimes(dayShifts) {
  return dayShifts.map(({ start, end }) => ({ start, end }));
}

// The opened day, then the button and the form. In Month they sit under the calendar. In List the
// opened day takes the place of the day cards.
function renderAvailabilityDay(person) {
  const isMonth = myAvailView === "month";
  document.getElementById("avail-panel").hidden = isMonth && availDay === null;
  document.getElementById("my-avail-list-view").hidden = isMonth || availDay !== null;
  const card = document.getElementById("avail-day-card");
  card.hidden = availDay === null;
  // One form at a time, so the button that opens it hides while it's open.
  document.getElementById("avail-add").hidden = isAvailFormOpen;
  document.getElementById("avail-form").hidden = !isAvailFormOpen;
  if (card.hidden) {
    return;
  }
  const entries = entriesOn(person, availDay);
  const head = make("div", "card-head");
  const longDay = parseDate(availDay).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const title = make("h2", "card-title", availDay === todayText() ? `Today · ${longDay}` : longDay);
  title.tabIndex = -1; // lets focusOn reach a heading, without adding it to the Tab order
  const leave = () => {
    const left = availDay;
    availDay = null;
    resetAvailabilityForm();
    render();
    focusOn(`${isMonth ? "#my-avail-calendar" : "#my-avail-list"} [data-avail-date="${left}"]`);
  };
  if (isMonth) {
    head.appendChild(title);
    addLinkButton(head, "Close", leave);
  } else {
    addLinkButton(head, "‹ All days", leave);
    head.appendChild(title);
  }
  card.replaceChildren(head);

  const bar = dayBar(availDay, { ...entries, work: workTimes(myShiftsOn(availDay)) }, true);
  if (bar) {
    card.appendChild(bar);
  } else if (cafeSettings.openingHours !== null && dayBarSpan(cafeSettings.openingHours, availDay, []) === null) {
    card.appendChild(make("p", "muted", "The cafe is closed this day."));
  }
  for (const shift of myShiftsOn(availDay)) {
    const line = make("p", "work-line");
    line.append(make("span", "legend-bar bar-work"), ` You work ${timeRangeText(shift.start, shift.end)}`);
    card.appendChild(line);
  }
  const list = make("ul", "row-list");
  for (const entry of entries.off) list.appendChild(myAvailabilityItem(entry, "unavailable"));
  for (const entry of entries.preferred) list.appendChild(myAvailabilityItem(entry, "preferred"));
  if (list.children.length === 0) {
    list.appendChild(make("li", "empty", "Nothing marked. You're available."));
  }
  card.appendChild(list);
  // Still on a shift at a time they can't work? Marking it doesn't drop the shift.
  for (const shift of clashingShifts(availDay, entries.off)) {
    card.appendChild(make("p", "note", `You still work ${timeRangeText(shift.start, shift.end)}. Use Drop shift on the Schedule tab if you can't make it.`));
  }
}

// My shifts on a day that overlap any of these "can't work" entries.
function clashingShifts(dateText, offEntries) {
  return myShiftsOn(dateText).filter((shift) =>
    offEntries.some((entry) => myShiftsDuring(dateText, entry).includes(shift)));
}

// The parts of the form that change with what's picked.
function renderAvailabilityForm() {
  const kind = readAvailabilityKind();
  const repeats = document.getElementById("avail-repeat").checked;
  document.getElementById("avail-submit").textContent = availabilityEdit ? "Save changes" : "Save";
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
  const from = document.getElementById("avail-from").value;
  if (!areAvailTimesTyped) {
    const times = defaultTimes(cafeSettings.openingHours, from);
    document.getElementById("avail-start").value = times.start;
    document.getElementById("avail-end").value = times.end;
  }
  document.getElementById("avail-repeat-label").textContent =
    from ? `Every ${parseDate(from).toLocaleDateString("en-US", { weekday: "long" })}` : "Every week";

  let dates = [];
  try {
    dates = readAvailabilityDates();
  } catch (error) {
    // A bad range: the error shows when they press the button.
  }
  // Say how many days a date range covers, because that's easy to get wrong.
  const selected = document.getElementById("avail-selected");
  selected.hidden = dates.length < 2;
  if (dates.length > 1) {
    selected.textContent = `${dates.length} days: ${dayText(dates[0])} to ${dayText(dates[dates.length - 1])}`;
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
    lines.push(`Marking yourself unavailable doesn't drop ${working.length === 1 ? "it" : "them"}. To get out of a shift, use Drop shift on the Schedule tab.`);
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

// One day on the Availability calendar. Tapping it opens the day underneath.
function myAvailDayCell(person, date, month) {
  const dateText = toDateText(date);
  const entries = entriesOn(person, dateText);
  const working = myShiftsOn(dateText);
  const isAllDay = (list) => list.some((entry) => entry.start === null);

  const cell = make("button", "month-day avail-day");
  cell.type = "button";
  if (date.getMonth() !== month) cell.classList.add("other-month");
  if (dateText === todayText()) cell.classList.add("is-today");
  if (dateText < todayText()) cell.classList.add("is-past");
  // A whole day shades the cell: light red for can't work, light blue for prefers.
  if (isAllDay(entries.off)) cell.classList.add("is-off");
  else if (isAllDay(entries.preferred)) cell.classList.add("is-preferred");
  cell.disabled = dateText < todayText() || dateText > lastMarkableDate(todayText()); // at most a year ahead

  cell.appendChild(make("span", "day-number", date.getDate()));
  const bar = dayBar(dateText, { ...entries, work: workTimes(working) }, false);
  if (bar) {
    cell.appendChild(bar);
  }

  let label = formatDay(date);
  if (entries.off.length > 0) label += `, can't work ${entries.off.map(entryTimeText).join(", ")}`;
  if (entries.preferred.length > 0) label += `, prefer ${entries.preferred.map(entryTimeText).join(", ")}`;
  if (working.length > 0) label += `, you work ${working.map((s) => timeRangeText(s.start, s.end)).join(", ")}`;
  cell.setAttribute("aria-label", label);
  cell.dataset.availDate = dateText;

  cell.addEventListener("click", () => handleAvailabilityDayClick(dateText));
  return cell;
}

function handleAvailabilityDayClick(dateText) {
  availDay = dateText;
  resetAvailabilityForm(); // the form waits for "+ Add preference"
  render();
  document.getElementById("avail-day-card").scrollIntoView({ behavior: "smooth", block: "start" });
  focusOn("#avail-day-card .card-title");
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

// List view: a card for each day from today on that has something marked, under its month.
function renderMyAvailabilityList(person) {
  const list = document.getElementById("my-avail-list");
  list.replaceChildren();
  const entries = [...(person.unavailable || []), ...(person.preferred || [])];
  // entryDates gives every week of a repeat. new Set drops days that are in two entries.
  const dates = [...new Set(entries.flatMap(entryDates))].filter((date) => date >= todayText()).sort();
  if (dates.length === 0) {
    list.appendChild(make("p", "empty", "Nothing marked. You're available every day."));
    return;
  }
  let month = "";
  for (const date of dates) {
    const thisMonth = parseDate(date).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    if (thisMonth !== month) {
      month = thisMonth;
      list.appendChild(make("h2", "section-label", month));
    }
    list.appendChild(availDayCard(person, date));
  }
}

// The hours a day's times are cut to when they're put into words: its day bar. null on a closed day.
function daySpan(dateText) {
  return dayBarSpan(cafeSettings.openingHours, dateText, shiftsOn(dateText));
}

// One day in the list: weekday and date, a row for each type marked, the day bar, and a quiet line about
// where it comes from. Tapping it opens the day.
function availDayCard(person, dateText) {
  const entries = entriesOn(person, dateText);
  const card = make("button", "card avail-card");
  card.type = "button";
  card.dataset.availDate = dateText;

  const words = make("span", "avail-card-words");
  const rows = make("span", "avail-rows");
  const span = daySpan(dateText);
  for (const [list, tag, label] of [[entries.off, "tag-off", "✕ Can't work"], [entries.preferred, "tag-preferred", "✓ Prefer"]]) {
    const times = hoursSummary(list, span); // js/labels.js
    if (times) {
      rows.append(make("span", `tag ${tag}`, label), make("span", "avail-times", times));
    }
  }
  if (rows.children.length === 0) {
    rows.appendChild(make("span", "avail-meta", "Only outside opening hours"));
  }
  words.appendChild(rows);
  const bar = dayBar(dateText, { ...entries, work: workTimes(myShiftsOn(dateText)) }, false);
  if (bar) {
    words.appendChild(bar);
  }
  if (clashingShifts(dateText, entries.off).length > 0) {
    words.appendChild(make("span", "avail-card-warn", "⚠ You have a shift"));
  }
  const all = [...entries.off, ...entries.preferred];
  const weekday = parseDate(dateText).toLocaleDateString("en-US", { weekday: "long" });
  const meta = [
    all.some((entry) => entry.repeatUntil) ? `Repeats every ${weekday}` : "",
    all.some((entry) => entry.late) ? "Late" : "",
  ].filter(Boolean).join(" · ");
  if (meta) {
    words.appendChild(make("span", "avail-meta", meta));
  }
  card.append(dateBlock(dateText), words, make("span", "chevron", "›")); // dateBlock: js/my-pages.js
  card.addEventListener("click", () => handleAvailabilityDayClick(dateText));
  return card;
}

// One entry in the opened day: icon, "Can't work · All day", where it comes from, and a ⋯ menu.
function myAvailabilityItem(entry, kind) {
  const isPreferred = kind === "preferred";
  const item = make("li", "");
  const icon = make("span", isPreferred ? "entry-icon is-preferred" : "entry-icon is-off", isPreferred ? "✓" : "✕");
  icon.setAttribute("aria-hidden", "true"); // the words next to it say the same
  const text = make("div", "avail-entry");
  const clipped = clipToHours(entry, daySpan(availDay));
  // A time outside the hours is still listed here, so it can be changed or removed.
  const times = clipped ? clipped.text : `${capitalize(entryTimeText(entry))}, outside opening hours`;
  const title = `${isPreferred ? "Prefer" : "Can't work"} · ${times}`;
  const weekday = parseDate(entry.date).toLocaleDateString("en-US", { weekday: "long" });
  const from = entry.repeatUntil ? `Every ${weekday} until ${untilText(entry)}` : "Just this day";
  const detail = [from, entry.note, entry.late ? "Late" : ""].filter(Boolean).join(" · ");
  text.append(make("strong", "", title), make("div", "entry-detail", detail));
  item.append(icon, text);

  if (splitDates(entry, availabilityPeriods(), availabilitySettings, todayText()).open.length === 0) {
    item.appendChild(make("span", "tag tag-regular", "Closed"));
    return item;
  }
  item.appendChild(menuButton(`Change ${title}, ${from}`, [
    { text: "Edit", onClick: () => startAvailabilityEdit(entry, kind) },
    // handleRemoveUnavailableClick is yours (bottom of file).
    { text: "Remove", onClick: () => (isPreferred ? handleRemovePreferredClick(entry) : handleRemoveUnavailableClick(entry)) },
  ]));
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
  return removeAvailabilityEntry(entry, removePreferred);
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
    ...row.entries.off.map((entry) => ({ entry, className: "tag tag-off", words: "✕ Can't work" })),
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
  const titles = [["working", "Working"], ["preferred", "✓ Preferred"], ["off", "✕ Can't work"], ["none", "No preference"]];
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
  // The filters belong to Team Availability. The other views always show everyone.
  const people = managerView === "availability" ? visiblePeople() : availabilityStaff();
  document.getElementById("day-title").textContent = headingDay(dayListDate);
  document.getElementById("day-summary").replaceChildren(daySummary(dayListDate, people, true));
}

// Tapping a day on Team Availability. Month lists who marked what, with "+ Add shift" under it;
// a day heading in List already shows that, so it goes straight to Add shift.
function handleTeamDayClick(dateText) {
  if (teamView === "month") {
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
  const onePerson = visiblePeople().length === 1;
  document.getElementById("team-legend-work").hidden = !onePerson;
  document.getElementById("team-legend").classList.toggle("is-counts", !onePerson); // no bar swatches
  document.getElementById("team-month").textContent =
    teamMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const view = document.getElementById("team-avail-view");
  view.innerHTML = "";
  if (teamView === "list") {
    view.className = "";
    renderTeamList(view);
  } else {
    view.className = "month-grid card";
    renderTeamMonth(view);
  }
}

// ----- Requests and Settings (manager) -----

// A card per claim, with your Approve button.
function renderRequests() {
  const page = document.getElementById("requests-list");
  const pending = sortByDateAndTime(shifts.filter((s) => s.status === "pending"));
  page.replaceChildren(...pending.map(requestCard));
  if (pending.length === 0) {
    page.appendChild(make("p", "empty", "No requests waiting."));
    return;
  }
  const sick = pending.some((s) => s.dropWasEmergency);
  page.prepend(shiftLegend(pending, { extra: sick ? [["legend-dot dot-need", "Sick or emergency"]] : [] }));
}

function requestCard(shift) {
  const card = make("section", "card request-card");
  const head = make("div", "card-head");
  head.append(make("span", "tag tag-pending", "Claim"), roleChip(shift.role));
  card.append(head, make("div", "card-time", `${headingDay(shift.date)} · ${timeRangeText(shift.start, shift.end)}`));
  const details = dropDetails(shift);
  if (details) {
    card.appendChild(details);
  }
  const claim = make("div", "claim-box");
  claim.appendChild(make("strong", "", `${shift.claimedBy} asked to take it`));
  const period = periodForDate(periods, shift.date);
  if (period) {
    claim.appendChild(make("div", "muted", `${hoursText(hoursInPeriod(shift.claimedBy, shifts, period))} in this period so far`));
  }
  const actions = make("div", "card-actions");
  addButton(actions, "Decline", () => handleDeclineClick(shift.id), false);
  addButton(actions, `Approve ${shift.claimedBy}`, () => handleApproveClick(shift.id), true);
  card.append(claim, actions);
  return card;
}

function renderAvailabilitySettings() {
  // Settings box. Leave the number alone while an error is showing, so the typo stays visible.
  // Leave it alone too while they're typing in it: another setting may have just been saved.
  const daysInput = document.getElementById("avail-due-days");
  if (document.getElementById("avail-settings-error").hidden && document.activeElement !== daysInput) {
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
  words.textContent = headingDay(dateText);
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
    `${formatDay(date)}: ${groups.length} shifts, ${unfilled} unfilled, ${preferred.length} preferred, ${off.length} can't work${hasLate ? ", some late" : ""}`);
  cell.appendChild(dayButton);
  // A bar is one person's day. With several people shown you couldn't tell whose time it is, so the
  // day has counts instead, and tapping it lists who marked what.
  const only = people.length === 1 ? people[0].person.name : null;
  if (only !== null) {
    const bar = dayBar(dateText, {
      ...people[0].entries,
      work: workTimes(shiftsOn(dateText).filter((s) => s.assignedTo === only)),
    }, false);
    if (bar) {
      cell.appendChild(bar);
    }
  } else {
    cell.classList.add("is-counts");
  }
  if (unfilled > 0) {
    const tag = unfilledTag(unfilled);
    tag.classList.add("laptop-only"); // phones say it in the counts below
    cell.appendChild(tag);
  }

  // Phone: counts. Laptop: chips, plus the counts when there are no name chips (css/styles.css).
  const counts = document.createElement("span");
  counts.className = "team-counts";
  const addCount = (className, text) => {
    const line = document.createElement("span");
    line.className = className;
    line.textContent = text;
    counts.appendChild(line);
  };
  if (groups.length > 0) addCount("count-shifts", `${groups.length} ${groups.length === 1 ? "shift" : "shifts"}`);
  if (unfilled > 0) addCount("count-unfilled", isLaptop ? `${unfilled} unfilled` : `${unfilled}!`); // "1!" fits a phone cell
  if (preferred.length > 0) addCount("preferred-label", `✓ ${preferred.length}`);
  if (off.length > 0) addCount("off-label", `✕ ${off.length}`);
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
    const short = hoursSummary(entries, daySpan(dateText)) || "outside hours";
    chip.textContent = `${mark} ${p.person.name} ${short}${late}`; // "✕ Ben Until 3 PM · Late"
    chip.title = `${p.person.name}, ${uniqueTimes(entries).map(entryTimeText).join(", ")}${late}`; // on hover
    chips.appendChild(chip);
  };
  if (only !== null) {
    for (const p of preferred) addPersonChip(p, "chip-preferred", "✓", p.entries.preferred);
    for (const p of off) addPersonChip(p, "chip-off", "✕", p.entries.off);
  }
  cell.appendChild(chips);

  // A click on the date button reaches this too, because clicks travel up to the parent.
  cell.addEventListener("click", () => handleTeamDayClick(dateText));
  return cell;
}

function setUpAvailability() {
  // Availability
  document.getElementById("my-avail-prev").addEventListener("click", () => {
    myAvailMonth = new Date(myAvailMonth.getFullYear(), myAvailMonth.getMonth() - 1, 1);
    availDay = null;
    resetAvailabilityForm();
    render();
  });
  document.getElementById("my-avail-next").addEventListener("click", () => {
    myAvailMonth = new Date(myAvailMonth.getFullYear(), myAvailMonth.getMonth() + 1, 1);
    availDay = null;
    resetAvailabilityForm();
    render();
  });
  document.getElementById("my-avail-today").addEventListener("click", () => {
    myAvailMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    availDay = null;
    resetAvailabilityForm();
    render();
  });
  const form = document.getElementById("avail-form");
  for (const button of document.querySelectorAll("[data-my-view]")) {
    button.addEventListener("click", () => {
      myAvailView = button.dataset.myView;
      availDay = null;
      resetAvailabilityForm();
      render();
    });
  }
  document.getElementById("avail-add").addEventListener("click", openAvailabilityForm);
  // Any choice in the form can show or hide other parts, so redraw.
  form.addEventListener("change", () => {
    hideAvailError();
    render();
  });
  form.addEventListener("input", hideAvailError);
  for (const id of ["avail-start", "avail-end"]) {
    const input = document.getElementById(id);
    input.addEventListener("input", () => {
      areAvailTimesTyped = true;
    });
    // On leaving the box, not while typing: rounding after the first minute digit would undo the second.
    input.addEventListener("blur", () => {
      input.value = snapTime(input.value);
    });
  }
  document.getElementById("avail-clear").addEventListener("click", () => {
    resetAvailabilityForm();
    render();
    focusOn("#avail-add");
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

  // Team Availability, and its settings on the Settings page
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
  document.getElementById("team-today").addEventListener("click", () => {
    teamMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    render();
  });
  document.getElementById("team-next").addEventListener("click", () => {
    teamMonth = new Date(teamMonth.getFullYear(), teamMonth.getMonth() + 1, 1);
    render();
  });
}


// ===== Drop panel =====

const NEXT_STEP_NORMAL =
  "Your shift goes to Open shifts, but it's still yours until someone covers it and it's confirmed. " +
  "If nobody does, you work it.";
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
  document.getElementById("drop-next").textContent = isEmergency ? NEXT_STEP_EMERGENCY : NEXT_STEP_NORMAL;
  // classList.toggle(name, true/false) adds or removes a class.
  document.getElementById("drop-next-box").classList.toggle("emergency", isEmergency);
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

// ----- Who's working -----

// How many people the form asks for: a whole number from 1 to 20.
// (The box could hold "2.5" or be empty, so we tidy it here.)
function peopleCount() {
  const typed = Math.floor(Number(document.getElementById("shift-people").value));
  if (!typed || typed < 1) {
    return 1;
  }
  return Math.min(typed, 20);
}

// The names picked in the list, one entry per person needed. Spots nobody is picked for are null.
// e.g. for 3 people with only Ben picked: ["Ben", null, null]
function readPersonPicks() {
  const picked = [...document.querySelectorAll("#shift-person-list input:checked")]
    .map((input) => input.value)
    .filter(Boolean); // "Leave open" has an empty value
  const count = shiftFormMode === "edit" ? 1 : peopleCount();
  const spots = picked.slice(0, count);
  while (spots.length < count) {
    spots.push(null);
  }
  return spots;
}

// The form's dates, or [] while they don't make sense yet.
function shiftDatesOrNone() {
  try {
    return readShiftDates().filter(Boolean); // drops "" when the date is empty
  } catch (error) {
    return [];
  }
}

// Everyone with the role, best match first: [{ person, group, hours, detail }].
// detail is the line under the name. details is { date, start, end, assignedTo, id }.
// rankForShift (yours, js/schedule.js) decides the order. It ranks one shift, so a shift added to
// several days at once is sorted by severalDaysPeople instead.
function rankedPeople(people, details, dates) {
  if (dates.length > 1) {
    return severalDaysPeople(people, details, dates);
  }
  const date = dates[0] || "";
  const hasTimes = Boolean(details.start && details.end); // until both are typed, ask about the whole day
  const shift = { ...details, date, start: hasTimes ? details.start : null, end: hasTimes ? details.end : null };
  // Hours are counted over a period. Outside any period, count just that day.
  const period = periodForDate(periods, date) || { start: date || todayText(), days: 1 };
  return rankForShift(people, shift, shifts, period)
    .map((row) => ({ ...row, detail: matchText(row.person, row.group, shift) }));
}

const GROUP_LABELS = {
  current: "On this shift now",
  preferred: "✓ Prefers this time",
  available: "Available",
  busy: "Already working then",
  off: "✕ Can't work",
};

// The label under a name. Can't work also says when and why: "✕ Can't work Until 3 PM · Class".
function matchText(person, group, shift) {
  if (group !== "off") {
    return GROUP_LABELS[group];
  }
  return `${GROUP_LABELS.off} ${cantWorkTimes(person, shift.date)}`;
}

// "Until 3 PM · Class", "All day", or "" if they can work that day.
function cantWorkTimes(person, dateText) {
  return uniqueTimes(entriesOn(person, dateText).off)
    .map((e) => `${panelTime(e, dateText)}${e.note ? ` · ${e.note}` : ""}`)
    .join(", ");
}

// For several days: who can't work or prefers any of them, with how many.
function severalDaysPeople(people, details, dates) {
  const period = periodForDate(periods, dates[0]);
  const groups = { preferred: "preferred", none: "available", off: "off" };
  return sortedPeople(people, dates, details.start, details.end).map((row) => ({
    person: row.person,
    group: groups[row.preference],
    hours: period ? hoursInPeriod(row.person.name, shifts, period) : 0,
    detail: severalDaysText(row, dates.length),
  }));
}

// For a shift added to several days: "✕ Can't work 2 of 5 days".
function severalDaysText(row, dayCount) {
  const words = [];
  if (row.offDays > 0) words.push(`✕ Can't work ${row.offDays} of ${dayCount} days`);
  if (row.preferredDays > 0) words.push(`✓ Prefers ${row.preferredDays} of ${dayCount} days`);
  return words.join(" · ") || "Available";
}

// The name, detail and hours of one person. Used by the Add/Edit panel and the open spot panel.
function personRowParts({ person, group, hours, detail }) {
  const words = make("span", "person-words");
  const invited = person.status === "invited" ? " (invite pending)" : "";
  words.append(make("strong", "", person.name + invited), make("span", `person-detail match-${group}`, detail));
  return [words, make("span", "person-hours", hoursText(hours))];
}

// Lists everyone with the role, best first. One person needed: pick one, or Leave open (radio
// buttons). Several: tick up to that many (checkboxes), and the rest stay open.
// keepNames are the earlier picks: each stays if that person still has the role and there's room.
function renderPersonList(count, role, keepNames) {
  const list = document.getElementById("shift-person-list");
  const people = employees.filter((e) => e.roles.includes(role));
  const kept = keepNames.filter((name) => name && hasRole(name, role)).slice(0, count);
  const isSingle = count === 1;
  const editing = shiftFormMode === "edit" ? findShift(shiftIdBeingEdited) : null;
  const dates = shiftDatesOrNone();
  const details = {
    id: editing ? editing.id : null,
    assignedTo: editing ? editing.assignedTo : null,
    date: dates[0],
    start: document.getElementById("shift-start").value,
    end: document.getElementById("shift-end").value,
    role,
  };

  const addRow = (value, parts) => {
    const row = make("label", "person-row");
    const input = document.createElement("input");
    input.type = isSingle ? "radio" : "checkbox";
    input.name = "shift-person";
    input.value = value;
    input.checked = value === "" ? kept.length === 0 : kept.includes(value);
    row.append(input, ...parts);
    list.appendChild(row);
  };

  list.replaceChildren();
  for (const row of rankedPeople(people, details, dates)) {
    addRow(row.person.name, personRowParts(row));
  }
  if (people.length === 0) {
    list.appendChild(make("p", "empty", "Nobody has this role yet."));
  }
  if (isSingle) {
    const words = make("span", "person-words");
    words.append(make("strong", "", "Leave open"), make("span", "person-detail", "Shows in Open shifts"));
    addRow("", [words]);
  }
  const help = document.getElementById("shift-person-help");
  help.hidden = isSingle;
  help.textContent = `Pick up to ${count}. The rest stay open.`;
}

// Redraws the list after the role, dates, times or number of people change, keeping the picks.
function refreshPersonList() {
  const count = shiftFormMode === "edit" ? 1 : peopleCount();
  const picks = [...document.querySelectorAll("#shift-person-list input:checked")].map((input) => input.value);
  renderPersonList(count, document.getElementById("shift-role").value, picks);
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

// Everything each picked person marked on the form's date, with notes. The grid only has a short summary.
function renderShiftMarks() {
  const box = document.getElementById("shift-marks");
  box.replaceChildren();
  const date = document.getElementById("shift-date").value;
  if (!date) {
    return;
  }
  for (const name of readPersonPicks().filter(Boolean)) {
    const person = employees.find((e) => e.name === name);
    const entries = entriesOn(person, date);
    const lines = [[entries.off, "tag-off", "✕ Can't work"], [entries.preferred, "tag-preferred", "✓ Prefer"]]
      .flatMap(([list, tag, label]) => list.map((entry) => {
        const line = make("p", "mark-line");
        line.append(make("span", `tag ${tag}`, label),
          ` ${[panelTime(entry, date), entry.note, entry.late ? "Late" : ""].filter(Boolean).join(" · ")}`);
        return line;
      }));
    if (lines.length > 0) {
      box.append(make("p", "field-label", `${name} marked`), ...lines);
    }
  }
}

// A marked time in the manager's panels: worded like the grid, or as typed if it's outside the hours.
function panelTime(entry, dateText) {
  return clipToHours(entry, daySpan(dateText))?.text ?? capitalize(entryTimeText(entry));
}

// Opens the panel in "add" mode with the date filled in, e.g. openAddShiftForm("2026-12-22").
// name is someone to pick already, for a tap on their empty day in the grid.
function openAddShiftForm(dateText, name = null) {
  finishPendingRemoval();
  shiftFormMode = "add";
  shiftIdBeingEdited = null;
  document.getElementById("shift-form").reset();
  document.getElementById("shift-title").textContent = "Add shift";
  document.getElementById("shift-subtitle").textContent = name ? `For ${name}` : "";
  document.getElementById("shift-drop-info").replaceChildren();
  document.getElementById("shift-remove").hidden = true;
  document.getElementById("shift-date-label").textContent = "Date";
  document.getElementById("shift-to-field").hidden = false;
  document.getElementById("shift-people-field").hidden = false;
  document.getElementById("shift-date").value = dateText;
  tickOnlyWeekday(parseDate(dateText).getDay());
  updateWeekdayVisibility();
  const person = employees.find((e) => e.name === name);
  const role = person ? person.roles[0] : roles[0];
  fillRoleOptions(role);
  renderPersonList(1, role, [name]);
  hideShiftFormError();
  renderShiftDay();
  updateShiftWarnings();
  showShiftDialog();
}

function showShiftDialog() {
  const dialog = document.getElementById("shift-dialog");
  dialog.showModal();
  dialog.scrollTop = 0;
}

// Opens the panel in "edit" mode, filled in from the shift. Edit changes one shift,
// so there's one date and one person.
function openEditShiftForm(shiftId) {
  const shift = findShift(shiftId);
  shiftFormMode = "edit";
  shiftIdBeingEdited = shiftId;
  document.getElementById("shift-form").reset();
  document.getElementById("shift-title").textContent = "Edit shift";
  document.getElementById("shift-subtitle").textContent =
    parseDate(shift.date).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  // Who dropped it and why, if someone did. The manager needs that to decide who takes it.
  const dropped = dropDetails(shift);
  const claim = claimNotice(shift, () => {
    closeShiftForm();
    handleApproveClick(shift.id);
  });
  document.getElementById("shift-drop-info").replaceChildren(...(dropped ? [dropped] : []), ...claim);
  document.getElementById("shift-remove").hidden = false;
  document.getElementById("shift-date-label").textContent = "Date";
  document.getElementById("shift-to-field").hidden = true;
  document.getElementById("shift-people-field").hidden = true;
  updateWeekdayVisibility();
  document.getElementById("shift-date").value = shift.date;
  document.getElementById("shift-start").value = shift.start;
  document.getElementById("shift-end").value = shift.end;
  fillRoleOptions(shift.role);
  renderPersonList(1, shift.role, [shift.assignedTo]);
  hideShiftFormError();
  renderShiftDay();
  updateShiftWarnings();
  showShiftDialog();
}

function closeShiftForm() {
  document.getElementById("shift-dialog").close();
}

// Remove, in the Edit panel: closes it and asks for confirmation.
function handleRemoveFromEditClick() {
  const id = shiftIdBeingEdited; // closing forgets it, so keep a copy
  closeShiftForm();
  openRemovePanel(id);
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

// Once enough people are ticked, the other checkboxes switch off.
function syncPersonOptions() {
  const boxes = [...document.querySelectorAll('#shift-person-list input[type="checkbox"]')];
  const isFull = boxes.filter((box) => box.checked).length >= peopleCount();
  for (const box of boxes) {
    box.disabled = isFull && !box.checked;
  }
}

// With warnings the main button says "Save anyway", so overriding is deliberate.
function updateSubmitButton(hasWarnings) {
  const normalText = shiftFormMode === "edit" ? "Save" : "Add shift";
  document.getElementById("shift-submit").textContent = hasWarnings ? "Save anyway" : normalText;
}

function updateShiftWarnings() {
  syncPersonOptions();
  renderShiftMarks();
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
  const ignoreId = shiftFormMode === "edit" ? shiftIdBeingEdited : null;
  let warnings = [];

  // Edit: the person on this shift may have lost this role in the Staff panel. Their name
  // can't be picked, so the list shows "Leave open". Say so before they save.
  if (shiftFormMode === "edit") {
    const assignee = findShift(shiftIdBeingEdited).assignedTo;
    if (assignee !== null && !hasRole(assignee, base.role) && base.assignedTo[0] === null) {
      warnings.push(`${assignee} no longer works ${base.role}, so saving leaves this shift open`);
    }
  }
  // A claim stays only if the same person stays on the shift.
  if (shiftFormMode === "edit") {
    const shift = findShift(shiftIdBeingEdited);
    if (base.assignedTo[0] === shift.assignedTo) {
      warnings.push(...claimWarnings(shift, base));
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
  box.textContent = shown.join("\n");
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
async function handleShiftFormSubmit(event) {
  event.preventDefault(); // stop the page from reloading
  if (shiftFormMode === "add") {
    await handleAddShiftSubmit();
    return;
  }
  const id = shiftIdBeingEdited;
  const { saved } = await saveAsManager(
    (data) => editShift(shiftIn(data, id), readShiftForm(), data.employees, data.roles),
    (message) => showShiftFormError(editErrorText(message, id)));
  // TODO (phase 6): if the period is published, notify the affected people and label the shift "Changed".
  if (saved) {
    closeShiftForm();
    render();
  }
}

// If the save was refused because the shift changed meanwhile, the new data is already loaded, so say what
// happened. Otherwise saving again could cancel a claim the manager never heard about.
function editErrorText(message, id) {
  if (!message.includes("another device")) {
    return message;
  }
  const shift = shifts.find((s) => s.id === id);
  if (!shift) {
    return "This shift was removed on another device.";
  }
  return shift.claimedBy
    ? `${shift.claimedBy} claimed this shift while you were editing. Close this to approve or decline it, or save again to keep your changes.`
    : message;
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

// Opens the panel in one of its views.
function showStaffView(mode) {
  staffMode = mode;
  document.getElementById("staff-form-view").hidden = mode === "invite";
  document.getElementById("staff-invite-view").hidden = mode !== "invite";
  const titles = { add: "Add employee", edit: "Edit employee", newlink: "New invite link",
    deactivate: "Deactivate", reactivate: "Reactivate", invite: "Invite link" };
  document.getElementById("staff-title").textContent = titles[mode];
  const dialog = document.getElementById("staff-dialog");
  if (!dialog.open) {
    dialog.showModal();
  }
}

function closeStaffPanel() {
  document.getElementById("staff-dialog").close();
}

// The Staff page: a card per employee with their roles, status and buttons. People who've left are last.
function renderStaffList() {
  const current = availabilityStaff();
  const gone = employees.filter((e) => e.status === "inactive");
  const invited = current.filter((e) => e.status === "invited").length;
  document.getElementById("staff-count").textContent = [
    countText(current.length, "employee"),
    invited > 0 ? `${invited} with an invite pending` : "",
    gone.length > 0 ? `${gone.length} inactive` : "",
  ].filter(Boolean).join(", ");
  const list = document.getElementById("staff-list");
  list.replaceChildren();
  const tags = { invited: ["tag-invited", "Invited"], active: ["tag-active", "Active"], inactive: ["tag-inactive", "Inactive"] };
  for (const person of [...current, ...gone]) {
    const item = make("li", "card staff-card");
    const info = make("div", "staff-person");
    const chips = make("div", "chip-line");
    chips.append(...person.roles.map(roleChip));
    const nameLine = make("div", "staff-name-line");
    const [tagClass, tagText] = tags[person.status];
    nameLine.append(make("strong", "", person.name), make("span", `tag ${tagClass}`, tagText));
    info.append(nameLine, chips);
    const actions = make("div", "staff-actions");
    if (person.status === "inactive") {
      addButton(actions, "Reactivate", () => showReactivateForm(person.name), false);
    } else {
      addButton(actions, "Edit", () => showEditEmployeeForm(person.name), false);
      if (person.status === "invited") {
        addButton(actions, "New link", () => showNewLinkForm(person.name), false);
      }
      addButton(actions, "Deactivate", () => showDeactivateForm(person.name), false);
    }
    item.append(avatar(person.name), info, actions);
    list.appendChild(item);
  }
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

// Gets the panel's form ready for one job. show says which parts it needs.
function prepareStaffForm(mode, name, show) {
  employeeBeingEdited = name;
  const person = employees.find((e) => e.name === name);
  document.getElementById("staff-new-fields").hidden = !show.email;
  document.getElementById("staff-name-field").hidden = !show.name;
  document.getElementById("staff-role-field").hidden = !show.roles;
  document.getElementById("staff-note").hidden = true;
  const who = document.getElementById("staff-who");
  who.hidden = !person || Boolean(show.email); // the email box already shows it
  who.textContent = person ? `${person.name} · ${person.email}` : "";
  hideStaffMessages();
  const save = document.getElementById("staff-save");
  save.textContent = show.button;
  save.className = mode === "deactivate" ? "btn-danger" : "btn-primary";
  showStaffView(mode);
}

function showAddEmployeeForm() {
  document.getElementById("staff-name").value = "";
  document.getElementById("staff-email").value = "";
  fillRoleCheckboxes([]);
  prepareStaffForm("add", null, { name: true, email: true, roles: true, button: "Add employee" });
  document.getElementById("staff-name").focus();
}

// Edit changes roles only. Name and email are shown but can't change, because shifts
// refer to people by name.
function showEditEmployeeForm(name) {
  fillRoleCheckboxes(employees.find((e) => e.name === name).roles);
  prepareStaffForm("edit", name, { roles: true, button: "Save changes" });
}

// For someone who hasn't joined: a fresh link, and a chance to fix a mistyped email.
function showNewLinkForm(name) {
  document.getElementById("staff-email").value = employees.find((e) => e.name === name).email;
  prepareStaffForm("newlink", name, { email: true, button: "Make new link" });
  showStaffNote(`For ${name}. The old link stops working.`);
}

function showReactivateForm(name) {
  fillRoleCheckboxes([]);
  prepareStaffForm("reactivate", name, { roles: true, button: "Reactivate" });
  showStaffNote("Pick their roles again. Shifts they used to have don't come back.");
}

// Asks first, saying how many shifts will need someone.
function showDeactivateForm(name) {
  prepareStaffForm("deactivate", name, { button: `Deactivate ${name}` });
  showStaffNote(`${name} won't be able to see or do anything. ${openedShiftsText(name)} ` +
    "Their claims are cancelled and their template spots become open. Past shifts keep their name.");
}

// Tries the rule on a copy and counts the shifts that turn open.
function openedShiftsText(name) {
  const after = copyState();
  try {
    deactivateEmployee(after, name, todayText(), nowTimeText()); // yours (js/staff.js)
  } catch (error) {
    return "Their upcoming shifts will become open."; // it can't be counted, but the database still does it
  }
  const count = after.shifts.filter((s, i) => s.status === "open" && shifts[i].status !== "open").length;
  return count === 0 ? "No shifts will become open." : `${countText(count, "upcoming shift")} will become open.`;
}

function showStaffNote(text) {
  const note = document.getElementById("staff-note");
  note.textContent = text;
  note.hidden = false;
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
  };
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

// Shows a link that was just made. invite is { token, expiresAt }. This is the only chance to copy it.
function showInviteLink(name, invite) {
  // The page's address without anything after #, then the code.
  document.getElementById("staff-invite-link").value = `${location.origin}${location.pathname}#invite=${invite.token}`;
  document.getElementById("staff-invite-intro").textContent =
    `Send this to ${name} by text or email. The app doesn't send it.`;
  document.getElementById("staff-invite-note").textContent = store.isDemo
    ? "Demo: this link doesn't open anything."
    : `Works once, until ${formatDay(new Date(invite.expiresAt))}. You can't see it again after closing this.`;
  document.getElementById("staff-copy-status").textContent = "";
  showStaffView("invite");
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

// Runs when the panel's main button is pressed (or Enter in the form).
function handleStaffFormSubmit(event) {
  event.preventDefault();
  if (staffMode === "add") {
    handleAddEmployeeSubmit();
  } else if (staffMode === "edit") {
    handleEditEmployeeSubmit();
  } else if (staffMode === "newlink") {
    handleNewLinkSubmit();
  } else if (staffMode === "deactivate") {
    handleDeactivateSubmit();
  } else if (staffMode === "reactivate") {
    handleReactivateSubmit();
  }
  // In the invite view, Enter does nothing.
}


// ===== Shared by all the panels =====

// The date, time and role at the top of a panel.
function fillShiftPreview(container, shift) {
  const words = make("div", "week-row-words");
  words.append(make("span", "row-time", timeRangeText(shift.start, shift.end)), roleChip(shift.role));
  container.replaceChildren(dateBlock(shift.date), words); // dateBlock is in js/my-pages.js
  container.setAttribute("aria-label", dayText(shift.date));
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
  // Remember whether the last thing used was a pointer or the keyboard (see css/styles.css).
  const root = document.documentElement;
  document.addEventListener("pointerdown", () => root.classList.add("using-pointer"), true);
  document.addEventListener("keydown", () => root.classList.remove("using-pointer"), true);

  document.getElementById("user-select").addEventListener("change", (event) => switchViewer(event.target.value));

  // Crossing 768px (resizing, or turning a tablet) switches between the two layouts.
  laptopQuery.addEventListener("change", () => {
    isLaptop = laptopQuery.matches;
    render();
  });

  // A tap anywhere else closes an open ⋯ menu.
  document.addEventListener("click", (event) => {
    for (const menu of document.querySelectorAll(".menu[open]")) {
      if (!menu.contains(event.target)) {
        menu.open = false;
      }
    }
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
      scrollListToFocus = true;
      render();
    });
  }

  document.getElementById("prev-btn").addEventListener("click", () => moveFocus(-1));
  document.getElementById("next-btn").addEventListener("click", () => moveFocus(1));
  document.getElementById("today-btn").addEventListener("click", () => {
    focusDate = new Date();
    scrollListToFocus = true;
    render();
    // The phone's week is a long list, so bring today into view.
    document.querySelector(".day-list .is-today")?.scrollIntoView({ behavior: "smooth", block: "start" });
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
  document.getElementById("shift-close").addEventListener("click", closeShiftForm);
  document.getElementById("shift-remove").addEventListener("click", handleRemoveFromEditClick);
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
      // .closest() looks for a matching parent: here, "was this a row in the person list?"
      // Leaving a box also fires "change". Redrawing then would swap the list out in the middle of
      // a click on it, so "input" does the work. Only the date needs both: its "change" ticks a weekday.
      const isNews = event.type === "input" || event.target.type === "date";
      if (isNews && !event.target.closest("#shift-person-list")) {
        refreshPersonList();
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
  document.getElementById("staff-add").addEventListener("click", showAddEmployeeForm);
  document.getElementById("staff-back").addEventListener("click", closeStaffPanel);
  document.getElementById("staff-done").addEventListener("click", closeStaffPanel);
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
  setUpMyPages();
}

// ===== Starting, loading and saving =====

let isSetUp = false; // the buttons only need connecting once

// Shows the app with the data from a store. userName is who to view as, for the demo only: with real
// accounts, the store knows who signed in.
async function startApp(newStore, userName) {
  store = newStore;
  if (store.isDemo) {
    store.viewAs(userName);
  }
  await reload();
  currentUser = store.isDemo ? userName : store.userName;
  // The window may have changed size on the sign-in screen, before setUp() was there to notice.
  isLaptop = laptopQuery.matches;
  // Now that there's data, pick the dates to start on. The calendars start on the month most of the
  // upcoming period is in.
  focusDate = pickStartDate();
  upcomingPeriod = findUpcomingPeriod(periods, scheduleSettings, todayText());
  myAvailMonth = parseDate(`${mainMonth(upcomingPeriod)}-01`);
  teamMonth = myAvailMonth;
  fillUserPicker();
  if (!isSetUp) {
    setUp();
    setUpRefreshing();
    isSetUp = true;
  }
  render();
}

// Gets the data again. It doesn't redraw: call render() afterwards.
async function reload() {
  showLoadedData(await store.load());
}

let loadCount = 0;      // goes up each time new data is shown
let lastLoaded = null;  // that data as text, to see if the next load is any different
let lastLoadDay = null; // the page redraws after midnight even if nothing changed, because "today" moved

function showLoadedData(data) {
  loadCount++;
  lastLoaded = JSON.stringify(data);
  lastLoadDay = todayText();
  replaceState(data);
  loadedState = copyState();
}

// ----- Keeping up with other people's changes -----

const REFRESH_EVERY = 60 * 1000; // a minute, in milliseconds

function setUpRefreshing() {
  setInterval(refresh, REFRESH_EVERY);
  document.addEventListener("visibilitychange", refresh); // back from another tab or app
  document.getElementById("offline-retry").addEventListener("click", refresh);
  // Closing the page in the middle of a save: the browser asks first.
  window.addEventListener("beforeunload", (event) => {
    if (isSaving) {
      event.preventDefault();
    }
  });
}

// Is the person in the middle of something that new data could wipe or change under them?
function isBusy() {
  const isTyping = document.activeElement?.matches('main :is(textarea, select, input:not([type="checkbox"], [type="radio"]))');
  return isSaving || isTyping || document.querySelector("dialog[open]") !== null ||
    isAvailFormOpen || roleBeingRenamed !== null || undoShift !== null;
}

// Loads quietly in the background and redraws if something is different.
async function refresh() {
  if (store.isDemo || document.hidden || isBusy()) {
    return;
  }
  const countBefore = loadCount;
  let data;
  try {
    data = await store.load();
  } catch (error) {
    showLoadProblem(error);
    return;
  }
  document.getElementById("offline-bar").hidden = true;
  // They may have started something while it loaded, or a save may have loaded newer data. Then skip this one.
  if (isBusy() || loadCount !== countBefore) {
    return;
  }
  if (JSON.stringify(data) !== lastLoaded || lastLoadDay !== todayText()) {
    showLoadedData(data);
    render();
  }
}

// No connection: keep what's on screen and say it may be old. Anything else, like a deactivated account,
// means this person may not see it any more, so take it away.
function showLoadProblem(error) {
  if (isConnectionError(error)) {
    document.getElementById("offline-text").textContent = "Can't connect. This may be out of date.";
    document.getElementById("offline-bar").hidden = false;
  } else {
    showAuthProblem(error, () => location.reload());
    document.getElementById("problem-sign-out").hidden = false;
  }
}

// ----- Saving -----

let isSaving = false;

// Saves something, then loads the data again. work is a function that calls the store. If it goes wrong,
// showError gets the message and nothing else happens, so the form stays as it was.
// Returns true if it was saved. Only one save runs at a time.
async function saveAction(work, showError) {
  if (isSaving) {
    showError("Still saving the last change. Try again in a moment.");
    return false;
  }
  showSaving(true);
  try {
    await work();
  } catch (error) {
    // The database said no, so what's on screen may be old: someone else got there first. Load it again,
    // or trying again would go wrong the same way.
    if (!store.isDemo && !isConnectionError(error)) {
      await reloadAfterRefusal();
    }
    showSaving(false);
    showError(error.message);
    return false;
  }
  // From here on it IS saved, so a problem with loading must not look like a problem with saving.
  try {
    await reload();
  } catch (error) {
    showLoadProblem(error);
    document.getElementById("offline-text").textContent = "Saved, but the page can't load the change. It may be out of date.";
  }
  showSaving(false);
  return true;
}

// For the manager's changes. change is a function that gets a copy of all the data and changes it, using the
// same rules as always. Then only the differences are saved, all of them or none.
// Returns { saved, result }: whether it worked, and whatever change returned.
// The page's own lists are never changed directly, so if the save fails there's nothing to undo.
async function saveAsManager(change, showError) {
  const after = copyState();
  let result;
  try {
    result = change(after);
  } catch (error) {
    showError(error.message); // a rule said no, so there's nothing to send
    return { saved: false };
  }
  const saved = await saveAction(() => store.saveChanges(loadedState, after), showError);
  return { saved, result };
}

// Finds a shift, or a period by its start date, in that copy.
function shiftIn(data, id) {
  const shift = data.shifts.find((s) => s.id === id);
  if (!shift) {
    throw new Error("Shift not found");
  }
  return shift;
}

function periodIn(data, start) {
  return data.periods.find((p) => p.start === start);
}

// While saving, css/styles.css fades the buttons and ignores taps, and a small note says "Saving…".
function showSaving(isOn) {
  isSaving = isOn;
  document.body.classList.toggle("is-saving", isOn);
  document.getElementById("saving-note").textContent = isOn ? "Saving…" : "";
}

async function reloadAfterRefusal() {
  try {
    await reload();
  } catch (error) {
    return; // the refusal is the message that matters
  }
  // The entry being edited is now a different object with the same contents. If it's gone, they're adding.
  if (availabilityEdit) {
    const { entry, kind } = availabilityEdit;
    const same = currentEmployee()[kind].find((e) => JSON.stringify(e) === JSON.stringify(entry));
    availabilityEdit = same ? { entry: same, kind } : null;
  }
  render();
}

// ----- The demo's "Viewing as" -----

function fillUserPicker() {
  // Only Active employees can be picked: Invited ones have no account yet.
  const options = employees.filter((e) => e.status === "active").map((person) => {
    const option = make("option", "", person.name);
    option.value = person.name;
    return option;
  });
  const select = document.getElementById("user-select");
  select.replaceChildren(...options);
  select.value = currentUser;
}

async function switchViewer(name) {
  if (isManager()) {
    finishPendingRemoval(); // Undo is a manager's tool: switching away makes the removal final
  }
  currentUser = name;
  store.viewAs(name);
  await reload();
  // Groups opened for the last person shouldn't stay open for the next one.
  openGroupKeys.clear();
  closedGroupKeys.clear();
  hideBuilderMessages();
  // Whatever is typed on Availability belongs to the last person.
  resetAvailabilityForm();
  availDay = null;
  mySelectedDate = null;
  document.getElementById("avail-list-error").hidden = true;
  render();
}

startPage(); // js/auth.js: sign in first, or try the demo


// =====================================================================
// YOUR TURN: button click handlers
// The buttons already call these functions with the shift's id.
// Fill in the bodies. Each one ends by calling render() so the page updates.
// =====================================================================

// Runs when "Drop shift" is pressed in the Drop panel.
// (The Drop button itself now opens the panel: openDropPanel above.)
async function handleDropSubmit(event) {
  event.preventDefault();
  const shiftId = shiftIdBeingDropped;
  const reason = document.getElementById("drop-reason").value.trim();
  const isEmergency = document.getElementById("drop-emergency").checked;
  if (await saveAction(() => store.dropShift(shiftId, reason, isEmergency), showDropError)) {
    closeDropPanel();
    render();
  }
}

// Runs when "Cancel drop" is pressed on a shift you dropped that nobody has claimed.
async function handleCancelDropClick(shiftId) {
  await saveAction(() => store.cancelDrop(shiftId), alert);
  render();
}

// If approval is off in Settings, the store confirms the claim straight away.
// TODO (phase 6): tell the manager.
async function handleClaimClick(shiftId) {
  await saveAction(() => store.claimShift(shiftId), alert);
  render();
}

async function handleApproveClick(shiftId) {
  await saveAsManager((data) => approveClaim(shiftIn(data, shiftId), data.shifts), alert);
  render();
}

// Runs when "Add shift" is pressed in the Add shift panel.
// (handleShiftFormSubmit calls this; Edit is already handled there.)
async function handleAddShiftSubmit() {
  const { saved } = await saveAsManager((data) => {
    const dates = readShiftDates();   // e.g. ["2026-12-21", "2026-12-22", ...]; throws if the range is bad
    const base = readShiftForm();     // { date, start, end, role, assignedTo: ["Ben", null] }
    // { ...base, date } is a copy of base with a different date. If one date has a problem, nothing is
    // saved, because all of this happens on a copy.
    for (const date of dates) {
      addShift(data.shifts, { ...base, date }, data.employees, data.roles);
    }
  }, showShiftFormError);             // e.g. "Amy is picked twice"
  if (saved) {
    closeShiftForm();
    render();
  }
  // Warnings (unavailable, overlapping) are already shown by the form and don't block saving.
}

// Runs when "Remove shift" is pressed in the Remove panel.
async function handleRemoveConfirm() {
  // shiftIdBeingRemoved holds the id of the shift the panel is showing.
  // removeShift returns the shift it took out; keep it so Undo knows which one to put back.
  const id = shiftIdBeingRemoved;
  const { saved, result: removed } = await saveAsManager((data) => removeShift(data.shifts, id), showRemoveError);
  if (saved) {
    closeRemovePanel();
    render();
    showUndoToast(removed);   // "Removed ..." with Undo for a few seconds. It's already saved.
  }
}

// Runs when "Add employee" is pressed in the Staff panel.
async function handleAddEmployeeSubmit() {
  const details = readEmployeeForm();
  let invite;
  if (await saveAction(async () => { invite = await store.addEmployee(details); }, showStaffError)) {
    showInviteLink(details.name.trim(), invite);
    render();
  }
}

// The person the Staff panel is about. Their id is what the store needs.
function staffBeingEdited() {
  return employees.find((e) => e.name === employeeBeingEdited);
}

async function handleNewLinkSubmit() {
  const person = staffBeingEdited();
  const email = document.getElementById("staff-email").value;
  let invite;
  if (await saveAction(async () => { invite = await store.newInvite(person.id, email); }, showStaffError)) {
    showInviteLink(person.name, invite);
    render();
  }
}

async function handleDeactivateSubmit() {
  const { id } = staffBeingEdited();
  if (await saveAction(() => store.deactivate(id), showStaffError)) {
    finishStaffChange();
  }
}

async function handleReactivateSubmit() {
  const { id } = staffBeingEdited();
  if (await saveAction(() => store.reactivate(id, checkedRoles()), showStaffError)) {
    finishStaffChange();
  }
}

// Someone left or came back: close the panel and redraw. The demo's "Viewing as" list changes too.
function finishStaffChange() {
  closeStaffPanel();
  if (store.isDemo) {
    fillUserPicker();
  }
  render();
}

// Runs when "Save changes" is pressed while editing an employee's roles.
async function handleEditEmployeeSubmit() {
  // employeeBeingEdited holds the name of the person being edited.
  const { saved } = await saveAsManager((data) => {
    const person = data.employees.find((e) => e.name === employeeBeingEdited);
    if (!person) {
      throw new Error("Employee not found");
    }
    setEmployeeRoles(person, checkedRoles(), data.roles);
  }, showStaffError);
  if (saved) {
    closeStaffPanel(); // back to the list
    render();          // the list, person lists and Claim buttons use roles, so redraw
  }
}

// Runs when Undo is pressed. shift is the one removeShift returned.
async function handleUndoRemove(shift) {
  clearTimeout(undoTimer); // don't let the message go away while it's saving
  if (await saveAction(() => store.restoreShift(shift.id), showUndoError)) { // e.g. "That shift is already back"
    hideUndoToast();
    render();
  } else {
    undoTimer = setTimeout(hideUndoToast, UNDO_SECONDS * 1000); // time to read what went wrong
  }
}


// =====================================================================
// YOUR TURN (phase 4): availability click handlers
// The page already calls these. 
// =====================================================================

// Runs when Save is pressed in the Availability form.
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
async function handleConfirmPreviewClick() {
  const plan = availabilityPlan;
  if (await saveAction(() => store.saveAvailability(plan, plan.version), showPreviewError)) {
    // Show the month they just marked, in case the calendar was on another one.
    const from = document.getElementById("avail-from").value;
    myAvailMonth = parseDate(`${from.slice(0, 7)}-01`);
    closePreview();
    finishAvailabilityForm();
    render();
    showSkippedDates(plan.skipped);
  }
}

// Removes one entry. remove is the rule for its list: removeUnavailable or removePreferred.
async function removeAvailabilityEntry(entry, remove) {
  const person = structuredClone(currentEmployee()); // try it on a copy, and save the copy's lists
  let skipped = [];
  const saved = await saveAction(async () => {
    skipped = remove(person, entry, availabilityPeriods(), availabilitySettings, todayText());
    await store.saveAvailability({ unavailable: person.unavailable, preferred: person.preferred }, person.availabilityVersion);
  }, showAvailListError); // shows above the list
  if (saved) {
    document.getElementById("avail-list-error").hidden = true;
    resetAvailabilityForm();   // in case this entry was being edited
    render();
    showSkippedDates(skipped); // closed dates of a repeat stay; say which
  }
}

// Runs when Remove is pressed next to an unavailable time in the Availability list.
// entry is that item from currentEmployee().unavailable.
function handleRemoveUnavailableClick(entry) {
  return removeAvailabilityEntry(entry, removeUnavailable);
}

// Runs when "Confirm availability for ..." is pressed on Availability.
async function handleConfirmAvailabilityClick() {
  await saveAction(() => store.confirmAvailability(upcomingPeriod.start), alert);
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
async function handleAvailabilitySettingsChange() {
  const { saved } = await saveAsManager((data) => {
    const daysText = document.getElementById("avail-due-days").value;
    const days = Number(daysText);
    if (daysText === "" || !Number.isInteger(days) || days < 0) {
      throw new Error("Enter a whole number of days, 0 or more");
    }
    data.availabilitySettings.dueDaysBefore = days;
    data.availabilitySettings.allowLateChanges = document.getElementById("avail-allow-late").checked;
  }, showAvailSettingsError);
  if (saved) {
    hideAvailSettingsError();
    render();
  }
}


// =====================================================================
// Schedule Builder click handlers (phase 4), written by Claude
// Like yours above: read the page, call a rule, then render().
// =====================================================================

// Runs when "Start period" is pressed, with one of the three ways picked.
async function handleStartPeriodClick() {
  const how = document.querySelector('input[name="start-how"]:checked').value; // "copy", "templates" or "empty"
  finishPendingRemoval();
  const { saved, result } = await saveAsManager(
    (data) => startPeriod(data.periods, data.shifts, how,
      { templates: data.templates, employees: data.employees, roles: data.roles, settings: data.scheduleSettings }),
    showBuilderError); // e.g. "Add a template first, in Settings"
  if (saved) {
    showBuilderPeriod(result.period.start);
    render();
    showBuilderMessage(startedText(result));
  }
}

// Runs when "Clear draft" is pressed in the Start over panel. Then the three ways show again.
async function handleStartOverConfirm() {
  finishPendingRemoval(); // or Undo could put a shift back into the cleared draft
  const period = builderPeriod();
  const { saved } = await saveAsManager((data) => startOver(data.periods, data.shifts, periodIn(data, period.start)),
    (message) => {
      closeClearPanel();
      showBuilderError(message);
    });
  if (saved) {
    // In the demo, new shifts can reuse the cleared ones' ids, so forget which ones Auto-fill filled.
    autoFilled = autoFilled.filter((item) => !isInPeriod(item.date, period));
    closeClearPanel();
    showBuilderPeriod(null);
    openStartPanel(); // this also calls render()
  }
}

// Runs when the manager changes the period length or the release day in Settings.
async function handlePeriodSettingsChange() {
  // An empty box would become 0 (Number("") is 0), so turn it into NaN, "not a number".
  const readNumber = (id) => {
    const text = document.getElementById(id).value;
    return text === "" ? NaN : Number(text);
  };
  const { saved } = await saveAsManager(
    (data) => setPeriodSettings(data.scheduleSettings, { weeks: readNumber("period-weeks"), releaseDaysBefore: readNumber("release-days") }),
    showPeriodSettingsError);
  if (saved) {
    hidePeriodSettingsError();
    render();
  }
}

// Runs when the template panel's main button is pressed, to add or to save changes.
async function handleTemplateSubmit() {
  const id = templateIdBeingEdited;
  const { saved } = await saveAsManager((data) => {
    if (id === null) {
      addTemplate(data.templates, readTemplateForm(), data.employees, data.roles);
    } else {
      updateTemplate(data.templates, id, readTemplateForm(), data.employees, data.roles);
    }
  }, showTemplateError);
  if (saved) {
    closeTemplatePanel();
    render();
  }
}

async function handleRemoveTemplateClick(id) {
  await saveAsManager((data) => removeTemplate(data.templates, id), alert);
  render();
}

// Runs when Save is pressed under the people in the spot panel.
async function handleSpotEditSubmit(event) {
  event.preventDefault(); // stop the page from reloading
  const id = spotShiftId;
  const { saved } = await saveAsManager((data) => editShift(shiftIn(data, id), readSpotEdit(), data.employees, data.roles),
    (message) => showSpotError(editErrorText(message, id)));
  if (saved) {
    closeSpotPanel();
    render();
  }
}

// Remove, in the spot panel: the same confirmation and Undo as in the Edit shift panel.
function handleSpotRemoveClick() {
  closeSpotPanel();
  openRemovePanel(spotShiftId);
}

// Runs when a person is tapped in the spot panel. Someone who's off can still be picked:
// the grid then flags it.
async function handlePickPersonClick(shiftId, name) {
  if (isSpotEdited()) {
    showSpotError("Save your changes to the shift first, then pick someone.");
    return;
  }
  const { saved } = await saveAsManager((data) => {
    const shift = shiftIn(data, shiftId);
    // { ...shift, assignedTo: [name] } copies the shift with the new person, as the Edit form would.
    editShift(shift, { ...shift, assignedTo: [name] }, data.employees, data.roles);
  }, showSpotError);
  if (saved) {
    goToNextSpot();
  }
}

// Runs when "Approve Amy" is pressed in the spot panel, for a spot someone has claimed.
async function handleApproveInBuilderClick(shiftId) {
  const { saved } = await saveAsManager((data) => approveClaim(shiftIn(data, shiftId), data.shifts),
    showSpotError); // e.g. "Amy already works at that time"
  if (saved) {
    goToNextSpot();
  }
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
async function handleAutoFillClick() {
  const { start } = builderPeriod();
  const { saved, result } = await saveAsManager((data) => {
    const staff = data.employees.filter((e) => !e.isManager);
    return autoFill(data.shifts, periodIn(data, start), staff, todayText(), canWork);
  }, showBuilderError);
  if (!saved) {
    return;
  }
  const { filled, openCount } = result;
  autoFilled = [...autoFilled, ...filled]; // keep earlier ones, so their * and Undo still work
  render();
  if (openCount === 0) {
    showBuilderMessage("There are no open spots to fill.");
    return;
  }
  const left = openCount - filled.length;
  showBuilderMessage(`Filled ${filled.length} of ${countText(openCount, "open spot")}. ` +
    (left > 0 ? `Nobody is free for the other ${left}. ` : "") + "Check the ones marked * before you publish.");
}

async function handleUndoAutoFillClick() {
  const inPeriod = autoFilled.filter((item) => isInPeriod(item.date, builderPeriod()));
  const { saved } = await saveAsManager((data) => undoAutoFill(data.shifts, inPeriod), showBuilderError);
  if (saved) {
    autoFilled = autoFilled.filter((item) => !inPeriod.includes(item));
    render();
    showBuilderMessage("Undid Auto-fill. Spots you changed yourself were left as they are.");
  }
}

// Runs when "Publish" (or "Publish anyway") is pressed in the checklist.
async function handlePublishClick() {
  const period = builderPeriod();
  const { saved } = await saveAsManager((data) => publishPeriod(periodIn(data, period.start), todayText()), showPublishError);
  if (saved) {
    // TODO (phase 6): send each person ONE notification for the period, not one per shift.
    autoFilled = autoFilled.filter((item) => !isInPeriod(item.date, period)); // the review is over
    closePublishPanel();
    showBuilderPeriod(period.start); // stay on this period; the page would move to the next draft
    render();
    showBuilderMessage(`Published ${shortPeriodText(period)}. Employees can see it now.`);
  }
}

// Runs when "Decline" is pressed on a claim. The shift needs cover again.
async function handleDeclineClick(shiftId) {
  await saveAsManager((data) => declineClaim(shiftIn(data, shiftId)), alert);
  // TODO (phase 6): tell the person who claimed it.
  render();
}

async function handleAddRoleClick() {
  const input = document.getElementById("role-new");
  const { saved } = await saveAsManager((data) => addRole(data.roles, input.value), showRoleError);
  if (saved) {
    input.value = "";
    hideRoleError();
    render();
  }
}

// Runs when Save is pressed next to a role's new name.
async function handleRenameRoleClick(role) {
  finishPendingRemoval(); // a removed shift waiting for Undo would come back with the old name
  const newName = document.getElementById("role-rename").value.trim();
  const { saved } = await saveAsManager(
    (data) => renameRole(data.roles, role, newName, data.employees, data.shifts, data.templates), showRoleError);
  if (saved) {
    // Auto-fill's notes about what it filled keep the role too. Without this, their * would go away.
    autoFilled = autoFilled.map((item) => (item.role === role ? { ...item, role: newName } : item));
    startRenamingRole(null);
    render();
  }
}

async function handleRemoveRoleClick(role) {
  finishPendingRemoval(); // or Undo could bring back a shift whose role is gone
  const { saved } = await saveAsManager(
    (data) => removeRole(data.roles, role, data.employees, data.shifts, data.templates, todayText()), showRoleError);
  if (saved) {
    hideRoleError();
    render();
  }
}

async function handleApprovalSettingChange() {
  await saveAsManager((data) => {
    data.scheduleSettings.claimsNeedApproval = document.getElementById("claims-need-approval").checked;
  }, alert);
  render(); // if it wasn't saved, this puts the checkbox back
}
