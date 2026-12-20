// app.js builds the Schedule page.
// It loads after shifts.js (the rules) and sample-data.js, so it can use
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
let currentTab = "schedule"; // "schedule" or "available"

// matchMedia checks a CSS media query from JavaScript.
// .matches is true on screens at least 768px wide (laptops).
const isLaptop = window.matchMedia("(min-width: 768px)").matches;

// `condition ? a : b` is a short if/else: a when true, b when false.
let currentView = isLaptop ? "week" : "list"; // "list", "week" or "month"

let focusDate = pickStartDate(); // which day, week or month to show
let scrollListToFocus = true;    // list view: jump to focusDate on the next render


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

// "15:30" → "3:30 PM"
function formatTime(text) {
  const [hours, minutes] = text.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 || 12; // 13 → 1, and 0 or 12 → 12
  return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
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

// .filter() keeps only the items where the arrow function returns true.
function shiftsOn(dateText) {
  return sortByDateAndTime(shifts.filter((s) => s.date === dateText));
}

function needsCover(shift) {
  return shift.status === "offered" || shift.status === "open";
}

// Start at today if the sample data covers it, otherwise at the first sample shift.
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

  const label = STATUS_LABELS[shift.status];
  const badge = label ? `<span class="badge badge-${shift.status}">${label}</span>` : "";

  card.innerHTML = `
    <div class="shift-top">
      <span class="shift-time">${formatTime(shift.start)} – ${formatTime(shift.end)}</span>
      ${badge}
    </div>
    <div class="shift-meta"><span class="role">${shift.role}</span> · ${whoText(shift)}</div>
    <div class="card-actions"></div>
  `;

  const actions = card.querySelector(".card-actions");

  if (shift.status === "scheduled" && shift.assignedTo === currentUser) {
    addButton(actions, "Drop", () => handleDropClick(shift.id), false);
  }
  if (showClaim && needsCover(shift) && shift.assignedTo !== currentUser && currentUser !== "Manager") {
    addButton(actions, "Claim", () => handleClaimClick(shift.id), true);
  }
  if (shift.status === "pending" && currentUser === "Manager") {
    addButton(actions, "Approve", () => handleApproveClick(shift.id), true);
  }

  if (actions.children.length === 0) {
    actions.remove(); // no buttons, so no empty space
  }
  return card;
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

// Shifts grouped under day headings, in time order. Days with no shifts are skipped.
// Used by List view and by the Available Shifts tab.
function renderDayGroups(container, list, showClaim) {
  container.innerHTML = "";
  let group = null;
  let groupDate = null;

  for (const shift of sortByDateAndTime(list)) {
    if (shift.date !== groupDate) {
      // A new day: start a new group with a heading.
      groupDate = shift.date;
      group = document.createElement("section");
      group.className = "day-group";
      group.dataset.date = shift.date; // becomes data-date="2026-12-22" in the HTML

      const heading = document.createElement("h2");
      heading.textContent = formatDay(parseDate(shift.date));
      if (shift.date === todayText()) {
        heading.textContent += " · Today";
      }
      group.appendChild(heading);
      container.appendChild(group);
    }
    group.appendChild(shiftCard(shift, showClaim));
  }
}


// ===== The three Schedule views =====

function renderList() {
  const view = document.getElementById("schedule-view");
  view.className = "list-view";
  renderDayGroups(view, shifts, false);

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
    column.appendChild(heading);

    const dayShifts = shiftsOn(dateText);
    if (dayShifts.length === 0) {
      column.insertAdjacentHTML("beforeend", `<p class="empty">No shifts</p>`);
    }
    for (const shift of dayShifts) {
      column.appendChild(shiftCard(shift, false));
    }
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
// Tapping a day opens List view at that day.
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

  // .map() turns each shift into a bit of HTML; .join("") glues them into one text.
  const dots = dayShifts.map((s) => `<span class="dot status-${s.status}"></span>`).join("");
  const chips = dayShifts
    .map((s) => `<span class="chip status-${s.status}">${formatTime(s.start)} ${STATUS_LABELS[s.status] || s.assignedTo}</span>`)
    .join("");

  cell.innerHTML = `
    <span class="day-number">${date.getDate()}</span>
    <span class="dots">${dots}</span>
    ${coverCount > 0 ? `<span class="cover-flag">Cover</span>` : ""}
    <span class="chips">${chips}</span>
  `;

  cell.addEventListener("click", () => {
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
  const list = shifts.filter((s) => needsCover(s) || s.status === "pending");
  if (list.length === 0) {
    container.innerHTML = `<p class="empty">No shifts need cover right now.</p>`;
    return;
  }
  renderDayGroups(container, list, true);
}


// ===== Redraw everything from the current state =====
// Every click changes a state variable and then calls render().

function render() {
  for (const tab of document.querySelectorAll(".tab")) {
    tab.setAttribute("aria-selected", tab.dataset.tab === currentTab);
  }
  document.getElementById("schedule-tab").hidden = currentTab !== "schedule";
  document.getElementById("available-tab").hidden = currentTab !== "available";

  for (const button of document.querySelectorAll(".view-toggle button")) {
    button.setAttribute("aria-pressed", button.dataset.view === currentView);
  }
  document.getElementById("date-nav").hidden = currentView === "list";

  if (currentView === "list") {
    renderList();
  } else if (currentView === "week") {
    renderWeek();
  } else {
    renderMonth();
  }
  updateRangeLabel();
  renderAvailable();

  const coverCount = shifts.filter(needsCover).length;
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


// ===== Set up the controls once when the page loads =====

function setUp() {
  const select = document.getElementById("user-select");
  for (const person of employees) {
    const option = document.createElement("option");
    option.value = person.name;
    option.textContent = person.name;
    select.appendChild(option);
  }
  select.value = currentUser;
  select.addEventListener("change", () => {
    currentUser = select.value;
    render();
  });

  for (const tab of document.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => {
      currentTab = tab.dataset.tab;
      render();
      window.scrollTo(0, 0);
    });
  }

  for (const button of document.querySelectorAll(".view-toggle button")) {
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
}

setUp();
render();


// =====================================================================
// YOUR TURN: button click handlers
// The buttons already call these functions with the shift's id.
// Fill in the bodies. Each one ends by calling render() so the page updates.
// =====================================================================

function handleDropClick(shiftId) {
  // TODO (you):
  // 1. Get the shift object:            const shift = findShift(shiftId);
  // 2. Ask why:                         prompt("Why are you dropping this shift?")
  //    prompt() gives back the typed text, or null if they press Cancel.
  //    If it's null, use `return;` to stop here.
  // 3. Ask if it's an emergency:        confirm("Is this a sick or emergency call-off?")
  //    confirm() gives back true (OK) or false (Cancel).
  // 4. Call dropShift(shift, reason, isEmergency) inside try { ... } catch (error) { ... }
  //    and show problems with alert(error.message).
  // 5. Call render();
  const reason = prompt("Why are you dropping this shift?");
  if (reason === null) return;   // they pressed Cancel

  const isEmergency = confirm("Is this sickness or an emergency? OK = yes, Cancel = no");

  try {
    dropShift(shift, reason, isEmergency);
    ____();                      // redraws the page
  } catch (error) {
  alert(error.message);        // e.g. "A reason is required"
}
}

function handleClaimClick(shiftId) {
  // TODO (you):
  // 1. Get the shift with findShift(shiftId).
  // 2. In a try/catch, call claimShift(shift, currentUser).
  //    currentUser is whoever is picked in "Viewing as".
  // 3. On an error, alert(error.message).
  // 4. Call render();
}

function handleApproveClick(shiftId) {
  // TODO (you):
  // 1. Get the shift with findShift(shiftId).
  // 2. In a try/catch, call approveClaim(shift).
  // 3. On an error, alert(error.message).
  // 4. Call render();
}
