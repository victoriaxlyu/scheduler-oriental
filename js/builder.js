// The Builder page and the schedule settings, written by Claude.
// It loads before js/app.js, which draws the whole page as soon as it loads. The functions here
// use helpers from js/app.js, which is fine: they only run later, once every file has loaded.
// The click handlers are at the bottom of js/app.js, with the others.

// ===== State: what the Builder is showing =====

let builderPeriodStart = null;   // the start date of the period on screen, or null to pick for you
let builderWeek = 0;             // which week of the period: 0 is the first
let isStartPanelOpen = false;    // are the three ways to start a period showing?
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
  const release = dayText(dateAfter(period.start, -scheduleSettings.releaseDaysBefore));
  status.replaceChildren(tag, isDraft ? ` Due out ${release}` : ` Employees have been able to see it since ${dayText(period.publishedOn)}`);

  const isLast = period === periods[periods.length - 1];
  document.getElementById("builder-start-over").hidden = !isDraft || !isLast;
  document.getElementById("builder-start-next").hidden = isStartPanelOpen;
  renderStartPanel();

  // Going to another period, or a shorter one, could leave builderWeek past the end.
  const weeks = period.days / 7;
  builderWeek = Math.min(builderWeek, weeks - 1);
  document.getElementById("builder-week").textContent = `Week ${builderWeek + 1} of ${weeks}`;
  document.getElementById("builder-prev").disabled = builderWeek === 0;
  document.getElementById("builder-next").disabled = builderWeek === weeks - 1;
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
