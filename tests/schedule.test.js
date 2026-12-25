// Tests for the schedule period rules. Run in the terminal with:  node tests/schedule.test.js
const {
  nextPeriod, findUpcomingPeriod, periodForDate, shiftsInPeriod,
  checkTemplate, addTemplate, updateTemplate, removeTemplate,
  shiftsFromTemplates, copyDetails, startPeriod, startOver, setPeriodSettings,
  hoursInPeriod, shiftProblems, pickForSpot, autoFill, isStillAutoFilled, undoAutoFill,
  releaseDate, publishReminder, publishChecklist, publishPeriod,
  nextShiftFor, openShiftsFor, droppedByFor, hoursOnDate, rankForShift, mainMonth,
} = require("../js/schedule.js");
const { canWork, hasOverlap, visibleShifts } = require("../js/shifts.js");
const assert = require("node:assert");

// The same tiny test runner as tests/shifts.test.js.
let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (error) {
    failures++;
    console.log("FAIL", name, "-", error.message);
  }
}

// ===== Test data =====
// Functions that build fresh data, so one test's changes can't leak into the next.

const roles = ["kitchen", "cashier"];
const MONDAY = "2027-01-11"; // the draft period's first day

function makePeriods() {
  return [
    { start: "2026-12-28", days: 14, status: "published", publishedOn: "2026-12-20" }, // to Jan 10
    { start: MONDAY, days: 14, status: "draft", publishedOn: null },                   // to Jan 24
  ];
}

function person(name, personRoles, changes) {
  return { name, roles: personRoles, status: "active", unavailable: [], preferred: [], confirmations: [], ...changes };
}

function makeStaff() {
  return [person("Amy", ["kitchen"]), person("Ben", ["kitchen", "cashier"]), person("Carla", ["cashier"])];
}

function makeShift(id, date, changes) {
  return { id, date, start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null, ...changes };
}

// An availability entry for one day.
function entry(date, start, end) {
  return { date, start, end, late: false, repeatUntil: null, note: "", skipDates: [] };
}

function weekdayTemplate(changes) {
  return { weekdays: [1, 2, 3, 4, 5], start: "10:30", end: "15:30", role: "kitchen", usualPeople: ["Amy", null], ...changes };
}

function makeSettings() {
  return { periodDays: 14, releaseDaysBefore: 5, claimsNeedApproval: true };
}

// ===== Periods =====

test("mainMonth: the month most of the period is in, not the one it starts in", () => {
  assert.strictEqual(mainMonth({ start: "2026-12-28", days: 14 }), "2027-01"); // 4 days in December, 10 in January
  assert.strictEqual(mainMonth({ start: "2027-01-11", days: 14 }), "2027-01");
  assert.strictEqual(mainMonth({ start: "2027-01-25", days: 14 }), "2027-01"); // 7 and 7: the earlier one
  assert.strictEqual(mainMonth({ start: "2027-01-25", days: 56 }), "2027-02"); // three months: the full one
});

test("nextPeriod starts the day after the last one ends", () => {
  const next = nextPeriod([makePeriods()[0]], makeSettings());
  assert.deepStrictEqual(next, { start: MONDAY, days: 14, status: "draft", publishedOn: null });
});

test("nextPeriod uses the length in Settings", () => {
  assert.strictEqual(nextPeriod(makePeriods(), { ...makeSettings(), periodDays: 7 }).days, 7);
});

test("nextPeriod gets past the clock change", () => {
  const march = { start: "2027-03-08", days: 14, status: "draft", publishedOn: null };
  assert.strictEqual(nextPeriod([march], makeSettings()).start, "2027-03-22");
});

test("findUpcomingPeriod is the first period after today that isn't published yet", () => {
  assert.strictEqual(findUpcomingPeriod(makePeriods(), makeSettings(), "2026-12-23").start, MONDAY);
  const published = makePeriods().map((p) => ({ ...p, status: "published" }));
  assert.strictEqual(findUpcomingPeriod(published, makeSettings(), "2026-12-23").start, "2027-01-25");
});

test("findUpcomingPeriod works out the next one when it isn't started yet", () => {
  assert.strictEqual(findUpcomingPeriod(makePeriods(), makeSettings(), MONDAY).start, "2027-01-25");
});

test("periodForDate finds the period, or null", () => {
  const periods = makePeriods();
  assert.strictEqual(periodForDate(periods, "2027-01-24"), periods[1]);
  assert.strictEqual(periodForDate(periods, "2027-01-25"), null);
});

test("shiftsInPeriod includes the first and last day only", () => {
  const list = [makeShift(1, "2027-01-10"), makeShift(2, MONDAY), makeShift(3, "2027-01-24"), makeShift(4, "2027-01-25")];
  assert.deepStrictEqual(shiftsInPeriod(list, makePeriods()[1]).map((s) => s.id), [2, 3]);
});

// ===== Templates =====

test("checkTemplate accepts a normal template", () => {
  checkTemplate(weekdayTemplate(), makeStaff(), roles);
});

test("checkTemplate refuses templates that don't make sense", () => {
  const refuse = (changes, message) =>
    assert.throws(() => checkTemplate(weekdayTemplate(changes), makeStaff(), roles), message);
  refuse({ weekdays: [] }, /at least one day/);
  refuse({ start: "" }, /start and end time/);
  refuse({ start: "15:30", end: "10:30" }, /End time must be after start time/);
  refuse({ role: "pilot" }, /Pick a role/);
  refuse({ usualPeople: [] }, /at least one person/);
  refuse({ usualPeople: ["Amy", "Amy"] }, /Amy is picked twice/);
  refuse({ usualPeople: ["Carla"] }, /Carla doesn't work kitchen/);
});

test("addTemplate gives each template its own id", () => {
  const templates = [];
  addTemplate(templates, weekdayTemplate(), makeStaff(), roles);
  const second = addTemplate(templates, weekdayTemplate(), makeStaff(), roles);
  assert.strictEqual(templates.length, 2);
  assert.notStrictEqual(templates[0].id, second.id);
});

test("updateTemplate changes one template and keeps its id", () => {
  const templates = [];
  const { id } = addTemplate(templates, weekdayTemplate(), makeStaff(), roles);
  updateTemplate(templates, id, weekdayTemplate({ start: "11:00" }), makeStaff(), roles);
  assert.strictEqual(templates.length, 1);
  assert.strictEqual(templates[0].id, id);
  assert.strictEqual(templates[0].start, "11:00");
});

test("a bad updateTemplate changes nothing", () => {
  const templates = [];
  const { id } = addTemplate(templates, weekdayTemplate(), makeStaff(), roles);
  assert.throws(() => updateTemplate(templates, id, weekdayTemplate({ weekdays: [] }), makeStaff(), roles));
  assert.deepStrictEqual(templates[0].weekdays, [1, 2, 3, 4, 5]);
});

test("removeTemplate takes one out", () => {
  const templates = [];
  const { id } = addTemplate(templates, weekdayTemplate(), makeStaff(), roles);
  removeTemplate(templates, id);
  assert.deepStrictEqual(templates, []);
  assert.throws(() => removeTemplate(templates, id), /not found/);
});

test("shiftsFromTemplates makes one item per matching weekday", () => {
  const { details, lostRole } = shiftsFromTemplates(makePeriods()[1], [weekdayTemplate()], makeStaff());
  assert.strictEqual(details.length, 10);
  assert.deepStrictEqual(details[0], { date: MONDAY, start: "10:30", end: "15:30", role: "kitchen", assignedTo: ["Amy", null] });
  assert.ok(details.every((d) => !["2027-01-16", "2027-01-17", "2027-01-23", "2027-01-24"].includes(d.date)));
  assert.deepStrictEqual(lostRole, []);
});

test("shiftsFromTemplates uses each template's own times", () => {
  const weekend = weekdayTemplate({ weekdays: [0, 6], start: "09:00", end: "14:00", usualPeople: [null] });
  const { details } = shiftsFromTemplates(makePeriods()[1], [weekdayTemplate(), weekend], makeStaff());
  const saturday = details.filter((d) => d.date === "2027-01-16");
  assert.deepStrictEqual(saturday, [{ date: "2027-01-16", start: "09:00", end: "14:00", role: "kitchen", assignedTo: [null] }]);
});

test("shiftsFromTemplates keeps a usual person who is off", () => {
  const staff = [person("Amy", ["kitchen"], { unavailable: [entry(MONDAY, null, null)] })];
  const { details } = shiftsFromTemplates(makePeriods()[1], [weekdayTemplate()], staff);
  assert.deepStrictEqual(details[0].assignedTo, ["Amy", null]);
});

test("shiftsFromTemplates opens the spot of someone who lost the role", () => {
  const { details, lostRole } = shiftsFromTemplates(makePeriods()[1], [weekdayTemplate({ weekdays: [1] })], [person("Amy", ["cashier"])]);
  assert.deepStrictEqual(details[0].assignedTo, [null, null]);
  assert.deepStrictEqual(lostRole, [
    { name: "Amy", role: "kitchen", date: MONDAY }, { name: "Amy", role: "kitchen", date: "2027-01-18" }]);
});

// ===== Copying =====

function copyTo(days, shiftList, staff = makeStaff(), allRoles = roles) {
  const [from, to] = makePeriods();
  return copyDetails(from, { ...to, days }, shiftList, staff, allRoles);
}

test("copyDetails keeps the week and the weekday", () => {
  const { details } = copyTo(14, [makeShift(1, "2026-12-28"), makeShift(2, "2027-01-06")]);
  assert.deepStrictEqual(details.map((d) => d.date), [MONDAY, "2027-01-20"]); // a Monday, and a second Wednesday
  assert.deepStrictEqual(details[0], { date: MONDAY, start: "10:30", end: "15:30", role: "kitchen", assignedTo: ["Amy"] });
});

test("copyDetails repeats the weeks for a longer period", () => {
  const { details } = copyTo(28, [makeShift(1, "2026-12-28")]);
  assert.deepStrictEqual(details.map((d) => d.date), [MONDAY, "2027-01-25"]);
});

test("copyDetails leaves out extra weeks for a shorter period", () => {
  const { details } = copyTo(7, [makeShift(1, "2026-12-28"), makeShift(2, "2027-01-04")]);
  assert.deepStrictEqual(details.map((d) => d.date), [MONDAY]);
});

test("copyDetails copies whoever is assigned, not the claimer", () => {
  const { details } = copyTo(14, [
    makeShift(1, "2026-12-28", { status: "offered", dropReason: "Trip", droppedBy: "Amy" }),
    makeShift(2, "2026-12-29", { status: "pending", droppedBy: "Amy", claimedBy: "Ben" }),
    makeShift(3, "2026-12-30", { status: "open", assignedTo: null }),
  ]);
  assert.deepStrictEqual(details.map((d) => d.assignedTo), [["Amy"], ["Amy"], [null]]);
});

test("copyDetails keeps someone who is off on the new date", () => {
  const staff = [person("Amy", ["kitchen"], { unavailable: [entry(MONDAY, null, null)] })];
  assert.deepStrictEqual(copyTo(14, [makeShift(1, "2026-12-28")], staff).details[0].assignedTo, ["Amy"]);
});

test("copyDetails opens the spot of someone who lost the role", () => {
  const { details, lostRole } = copyTo(14, [makeShift(1, "2026-12-28")], [person("Amy", ["cashier"])]);
  assert.deepStrictEqual(details[0].assignedTo, [null]);
  assert.deepStrictEqual(lostRole, [{ name: "Amy", role: "kitchen", date: MONDAY }]);
});

test("copyDetails leaves out shifts whose role was removed, and says so once", () => {
  const list = [makeShift(1, "2026-12-28", { role: "bar" }), makeShift(2, "2026-12-29", { role: "bar" }), makeShift(3, "2026-12-30")];
  const { details, missingRoles } = copyTo(14, list);
  assert.strictEqual(details.length, 1);
  assert.deepStrictEqual(missingRoles, ["bar"]);
});

test("copying across the clock change gives every date once", () => {
  const from = { start: "2027-02-22", days: 14, status: "published", publishedOn: null };
  const to = { start: "2027-03-08", days: 14, status: "draft", publishedOn: null };
  const everyDay = ["22", "23", "24", "25", "26", "27", "28"].map((d, i) => makeShift(i, `2027-02-${d}`))
    .concat(["01", "02", "03", "04", "05", "06", "07"].map((d, i) => makeShift(10 + i, `2027-03-${d}`)));
  const dates = copyDetails(from, to, everyDay, makeStaff(), roles).details.map((d) => d.date);
  const expected = [];
  for (let day = 8; day <= 21; day++) expected.push(`2027-03-${String(day).padStart(2, "0")}`);
  assert.deepStrictEqual(dates, expected);
});

test("templates cross the year end without missing a day", () => {
  const daily = weekdayTemplate({ weekdays: [0, 1, 2, 3, 4, 5, 6] });
  const dates = shiftsFromTemplates(makePeriods()[0], [daily], makeStaff()).details.map((d) => d.date);
  assert.strictEqual(new Set(dates).size, 14);
  assert.strictEqual(dates.filter((d) => d === "2027-01-01").length, 1);
});

// ===== Starting a period, and starting over =====

function startData(changes) {
  return { templates: [{ id: 1, ...weekdayTemplate() }], employees: makeStaff(), roles, settings: makeSettings(), ...changes };
}

test("startPeriod by copying adds a draft with clean shifts", () => {
  const periods = [makePeriods()[0]];
  const list = [
    makeShift(1, "2026-12-28", { status: "offered", dropReason: "Trip", droppedBy: "Amy" }),
    makeShift(2, "2026-12-29", { status: "open", assignedTo: null, droppedBy: "Ben", dropWasEmergency: true }),
  ];
  const { period } = startPeriod(periods, list, "copy", startData());
  assert.strictEqual(periods.length, 2);
  assert.strictEqual(periods[1], period);
  assert.strictEqual(period.status, "draft");
  assert.deepStrictEqual(shiftsInPeriod(list, period), [
    makeShift(3, MONDAY),
    makeShift(4, "2027-01-12", { status: "open", assignedTo: null }),
  ]);
});

test("startPeriod from templates adds one shift per person", () => {
  const periods = [makePeriods()[0]];
  const list = [];
  const { period } = startPeriod(periods, list, "templates", startData());
  assert.strictEqual(shiftsInPeriod(list, period).length, 20); // 10 days, 2 people
});

test("startPeriod keeps shifts already on those dates", () => {
  const list = [makeShift(7, MONDAY)];
  startPeriod([makePeriods()[0]], list, "empty", startData());
  assert.deepStrictEqual(list.map((s) => s.id), [7]);
});

test("startPeriod from templates needs a template, and changes nothing without one", () => {
  const periods = [makePeriods()[0]];
  const list = [];
  assert.throws(() => startPeriod(periods, list, "templates", startData({ templates: [] })), /Add a template first/);
  assert.strictEqual(periods.length, 1);
  assert.strictEqual(list.length, 0);
});

test("startPeriod passes on who lost a role and which roles are gone", () => {
  const list = [makeShift(1, "2026-12-28"), makeShift(2, "2026-12-29", { role: "bar" })];
  const result = startPeriod([makePeriods()[0]], list, "copy", startData({ employees: [person("Amy", ["cashier"])] }));
  assert.strictEqual(result.lostRole.length, 1);
  assert.deepStrictEqual(result.missingRoles, ["bar"]);
});

test("startOver removes only that period and its shifts", () => {
  const periods = makePeriods();
  const list = [makeShift(1, "2027-01-10"), makeShift(2, MONDAY), makeShift(3, "2027-01-24")];
  startOver(periods, list, periods[1]);
  assert.strictEqual(periods.length, 1);
  assert.deepStrictEqual(list.map((s) => s.id), [1]);
});

test("startOver refuses a published period, or one that isn't last", () => {
  const published = [makePeriods()[0]];
  assert.throws(() => startOver(published, [], published[0]), /published/);
  const drafts = [{ ...makePeriods()[0], status: "draft" }, makePeriods()[1]];
  assert.throws(() => startOver(drafts, [], drafts[0]), /last period/);
  assert.strictEqual(drafts.length, 2);
});

test("setPeriodSettings saves whole weeks and days", () => {
  const settings = makeSettings();
  setPeriodSettings(settings, { weeks: 3, releaseDaysBefore: 0 });
  assert.strictEqual(settings.periodDays, 21);
  assert.strictEqual(settings.releaseDaysBefore, 0);
});

test("setPeriodSettings refuses lengths and days that don't make sense", () => {
  const settings = makeSettings();
  for (const weeks of [0, 9, 1.5, NaN]) {
    assert.throws(() => setPeriodSettings(settings, { weeks, releaseDaysBefore: 5 }), /1 to 8/);
  }
  for (const releaseDaysBefore of [-1, 1.5, NaN]) {
    assert.throws(() => setPeriodSettings(settings, { weeks: 2, releaseDaysBefore }), /whole number of days/);
  }
  assert.deepStrictEqual(settings, makeSettings());
});

// ===== The grid =====

test("hoursInPeriod adds up one person's shifts, including half hours", () => {
  const list = [makeShift(1, MONDAY), makeShift(2, "2027-01-12"), makeShift(3, "2027-01-13", { start: "09:00", end: "13:30" })];
  assert.strictEqual(hoursInPeriod("Amy", list, makePeriods()[1]), 14.5);
});

test("hoursInPeriod ignores other people, open spots and other periods", () => {
  const list = [makeShift(1, MONDAY, { assignedTo: "Ben" }), makeShift(2, MONDAY, { assignedTo: null }), makeShift(3, "2027-01-10")];
  assert.strictEqual(hoursInPeriod("Amy", list, makePeriods()[1]), 0);
});

test("shiftProblems is empty for a normal shift and for an open spot", () => {
  const list = [makeShift(1, MONDAY), makeShift(2, MONDAY, { assignedTo: null, status: "open" })];
  assert.deepStrictEqual(shiftProblems(list[0], list, makeStaff()), []);
  assert.deepStrictEqual(shiftProblems(list[1], list, makeStaff()), []);
});

test("shiftProblems finds someone who is off", () => {
  const s = makeShift(1, MONDAY);
  const problems = shiftProblems(s, [s], [person("Amy", ["kitchen"], { unavailable: [entry(MONDAY, null, null)] })]);
  assert.deepStrictEqual(problems, ["Amy is unavailable on 2027-01-11"]);
});

test("shiftProblems finds overlapping shifts", () => {
  const list = [makeShift(1, MONDAY), makeShift(2, MONDAY, { start: "15:00", end: "18:00" })];
  assert.deepStrictEqual(shiftProblems(list[0], list, makeStaff()), ["Amy already works 15:00–18:00 on 2027-01-11"]);
});

test("shiftProblems finds someone without the role", () => {
  const s = makeShift(1, MONDAY, { assignedTo: "Carla" });
  assert.deepStrictEqual(shiftProblems(s, [s], makeStaff()), ["Carla doesn't work kitchen"]);
});

// ===== Auto-fill =====
// autoFill is given the rule for who can take a spot. The page gives it your canWork. Most tests
// here give it a simpler stand-in, so they check auto-fill itself and not canWork.

const TUESDAY = "2027-01-12";
const TODAY = "2026-12-23";
const anyone = () => true;
const free = (p, spot, list) => !hasOverlap(p.name, spot, list);

function openSpot(id, date, changes) {
  return makeShift(id, date, { assignedTo: null, status: "open", ...changes });
}

function pick(people, list, isAble = anyone) {
  return pickForSpot(openSpot(99, TUESDAY), people, list, makePeriods()[1], isAble);
}

test("pickForSpot takes someone who prefers the time, even with more hours", () => {
  const people = [person("Amy", ["kitchen"]), person("Ben", ["kitchen"], { preferred: [entry(TUESDAY, null, null)] })];
  assert.strictEqual(pick(people, [makeShift(1, MONDAY, { assignedTo: "Ben" })]), "Ben");
});

test("pickForSpot then takes whoever has the fewest hours", () => {
  const people = [person("Amy", ["kitchen"]), person("Ben", ["kitchen"])];
  assert.strictEqual(pick(people, [makeShift(1, MONDAY)]), "Ben"); // Amy already has 5 hours
});

test("pickForSpot settles a tie by name", () => {
  assert.strictEqual(pick([person("Ben", ["kitchen"]), person("Amy", ["kitchen"])], []), "Amy");
});

test("pickForSpot gives null when nobody is able", () => {
  assert.strictEqual(pick(makeStaff(), [], () => false), null);
});

function fill(list, staff, isAble, today = TODAY) {
  return autoFill(list, makePeriods()[1], staff, today, isAble);
}

test("autoFill fills the spot with the fewest possible people first", () => {
  // Only Ben can do the cashier spot. If the kitchen spot went first, it would take Ben
  // (tied on hours, and first by name), leaving nobody for cashier.
  const staff = [person("Ben", ["kitchen", "cashier"]), person("Dev", ["kitchen"])];
  const list = [openSpot(1, MONDAY), openSpot(2, MONDAY, { role: "cashier" })];
  const { filled, openCount } = fill(list, staff, (p, spot, all) => p.roles.includes(spot.role) && free(p, spot, all));
  assert.deepStrictEqual(list.map((s) => s.assignedTo), ["Dev", "Ben"]);
  assert.deepStrictEqual(list.map((s) => s.status), ["scheduled", "scheduled"]);
  assert.strictEqual(filled.length, 2);
  assert.strictEqual(openCount, 2);
});

test("autoFill never gives one person two overlapping spots", () => {
  const list = [openSpot(1, MONDAY), openSpot(2, MONDAY, { start: "15:00", end: "18:00" })];
  const { filled } = fill(list, [person("Amy", ["kitchen"])], free);
  assert.strictEqual(filled.length, 1);
  assert.strictEqual(list.filter((s) => s.assignedTo === null).length, 1);
});

test("autoFill spreads hours evenly", () => {
  const list = [openSpot(1, MONDAY), openSpot(2, TUESDAY), openSpot(3, "2027-01-13"), openSpot(4, "2027-01-14")];
  fill(list, [person("Amy", ["kitchen"]), person("Ben", ["kitchen"])], free);
  assert.strictEqual(list.filter((s) => s.assignedTo === "Amy").length, 2);
  assert.strictEqual(list.filter((s) => s.assignedTo === "Ben").length, 2);
});

test("autoFill leaves people already placed, past dates and other periods alone", () => {
  const list = [makeShift(1, MONDAY, { assignedTo: "Carla" }), openSpot(2, MONDAY), openSpot(3, "2027-01-13"), openSpot(4, "2027-01-25")];
  const { filled, openCount } = fill(list, [person("Amy", ["kitchen"])], free, TUESDAY); // today is Tuesday
  assert.deepStrictEqual(list.map((s) => s.assignedTo), ["Carla", null, "Amy", null]);
  assert.deepStrictEqual(filled, [{ id: 3, name: "Amy", date: "2027-01-13", start: "10:30", end: "15:30", role: "kitchen" }]);
  assert.strictEqual(openCount, 1);
});

test("autoFill leaves a spot open when nobody is able", () => {
  const list = [openSpot(1, MONDAY)];
  const { filled, openCount } = fill(list, makeStaff(), () => false);
  assert.deepStrictEqual(filled, []);
  assert.strictEqual(openCount, 1);
  assert.strictEqual(list[0].status, "open");
});

test("autoFill changes nothing if the rule throws", () => {
  const list = [openSpot(1, MONDAY), openSpot(2, TUESDAY)];
  const before = JSON.stringify(list);
  assert.throws(() => fill(list, makeStaff(), () => { throw new Error("not written"); }), /not written/);
  assert.strictEqual(JSON.stringify(list), before);
});

test("undoAutoFill reopens the spots it filled", () => {
  const list = [openSpot(1, MONDAY), openSpot(2, TUESDAY)];
  const before = JSON.stringify(list);
  const { filled } = fill(list, makeStaff(), free);
  undoAutoFill(list, filled);
  assert.strictEqual(JSON.stringify(list), before);
});

test("undoAutoFill leaves spots that were edited or removed since", () => {
  const list = [openSpot(1, MONDAY), openSpot(2, TUESDAY), openSpot(3, "2027-01-13")];
  const { filled } = fill(list, [person("Amy", ["kitchen"])], free);
  list[0].assignedTo = "Ben";
  list[1].start = "11:00";
  assert.deepStrictEqual(filled.map((item) => isStillAutoFilled(list.find((s) => s.id === item.id), item)).sort(), [false, false, true]);
  list.splice(2, 1);
  undoAutoFill(list, filled);
  assert.deepStrictEqual(list.map((s) => s.assignedTo), ["Ben", "Amy"]);
});

test("YOUR TURN (canWork): Auto-fill with your rule only uses people who can work", () => {
  const staff = [
    person("Amy", ["kitchen"], { unavailable: [entry(MONDAY, null, null)] }), // off
    person("Ben", ["kitchen"]),                                               // already working then
    person("Carla", ["cashier"]),                                             // wrong role
    person("Dev", ["kitchen"]),
  ];
  const list = [makeShift(1, MONDAY, { assignedTo: "Ben" }), openSpot(2, MONDAY), openSpot(3, MONDAY)];
  fill(list, staff, canWork);
  assert.deepStrictEqual(list.map((s) => s.assignedTo), ["Ben", "Dev", null]);
});

// ===== Publishing =====

test("releaseDate counts back from the period's start", () => {
  assert.strictEqual(releaseDate(makePeriods()[1], makeSettings()), "2027-01-06");
});

test("publishReminder waits for the release date, then counts the days", () => {
  assert.strictEqual(publishReminder(makePeriods(), makeSettings(), "2027-01-05"), null);
  const due = publishReminder(makePeriods(), makeSettings(), "2027-01-06");
  assert.strictEqual(due.period.start, MONDAY);
  assert.strictEqual(due.dueOn, "2027-01-06");
  assert.strictEqual(due.daysLate, 0);
  assert.strictEqual(due.started, true);
  assert.strictEqual(publishReminder(makePeriods(), makeSettings(), "2027-01-08").daysLate, 2);
});

test("publishReminder counts days across the clock change", () => {
  const spring = [{ start: "2027-03-15", days: 14, status: "draft", publishedOn: null }]; // due Mar 10
  assert.strictEqual(publishReminder(spring, makeSettings(), "2027-03-16").daysLate, 6);
});

test("publishReminder stops once the period is published", () => {
  const periods = makePeriods();
  periods[1].status = "published";
  assert.strictEqual(publishReminder(periods, makeSettings(), "2027-01-08"), null);
});

test("publishReminder also covers a period that hasn't been started", () => {
  const reminder = publishReminder([makePeriods()[0]], makeSettings(), "2027-01-06");
  assert.strictEqual(reminder.period.start, MONDAY);
  assert.strictEqual(reminder.started, false);
});

test("publishChecklist lists open spots, problems and who hasn't confirmed", () => {
  const staff = [
    person("Amy", ["kitchen"], { unavailable: [entry(MONDAY, null, null)], confirmations: [{ periodStart: MONDAY, confirmedOn: TODAY, late: false }] }),
    person("Carla", ["cashier"]),
  ];
  const list = [
    makeShift(1, MONDAY),                              // Amy is off
    makeShift(2, TUESDAY),                             // fine
    openSpot(3, TUESDAY),                              // open
    makeShift(4, "2027-01-13", { assignedTo: "Carla" }), // wrong role
    openSpot(5, "2027-01-25"),                         // another period
  ];
  const { openSpots, problems, unconfirmed } = publishChecklist(makePeriods()[1], list, staff);
  assert.deepStrictEqual(openSpots.map((s) => s.id), [3]);
  assert.deepStrictEqual(problems.map((p) => [p.shift.id, p.text]), [
    [1, "Amy is unavailable on 2027-01-11"], [4, "Carla doesn't work kitchen"]]);
  assert.deepStrictEqual(unconfirmed, ["Carla"]);
});

test("publishChecklist lists a double-booked person", () => {
  const list = [makeShift(1, MONDAY), makeShift(2, MONDAY, { start: "15:00", end: "18:00" })];
  assert.strictEqual(publishChecklist(makePeriods()[1], list, makeStaff()).problems.length, 2); // each shift says so
});

test("publishChecklist is empty for a period with nothing wrong", () => {
  const amy = person("Amy", ["kitchen"], { confirmations: [{ periodStart: MONDAY, confirmedOn: TODAY, late: true }] });
  assert.deepStrictEqual(publishChecklist(makePeriods()[1], [makeShift(1, MONDAY)], [amy]), { openSpots: [], problems: [], unconfirmed: [] });
});

test("publishPeriod lets employees see its shifts", () => {
  const periods = makePeriods();
  const list = [makeShift(1, MONDAY)];
  assert.strictEqual(visibleShifts(list, periods).length, 0);
  publishPeriod(periods[1], TODAY);
  assert.strictEqual(periods[1].status, "published");
  assert.strictEqual(periods[1].publishedOn, TODAY);
  assert.strictEqual(visibleShifts(list, periods).length, 1);
});

test("publishPeriod refuses a period that's already out", () => {
  assert.throws(() => publishPeriod(makePeriods()[0], TODAY), /This period is already published/);
});

// ===== What each person sees =====

test("nextShiftFor returns the earliest shift that hasn't ended", () => {
  const list = [makeShift(2, "2027-01-13"), makeShift(1, MONDAY)];
  assert.strictEqual(nextShiftFor("Amy", list, MONDAY, "12:00").id, 1); // still working
  assert.strictEqual(nextShiftFor("Amy", list, MONDAY, "15:30").id, 2); // just finished
});

test("nextShiftFor counts a dropped shift that's still yours", () => {
  assert.strictEqual(nextShiftFor("Amy", [makeShift(1, MONDAY, { status: "offered", droppedBy: "Amy" })], MONDAY, "08:00").id, 1);
});

test("nextShiftFor is null when there's nothing coming up", () => {
  const list = [makeShift(1, "2027-01-10"), makeShift(2, "2027-01-12", { assignedTo: "Ben" })];
  assert.strictEqual(nextShiftFor("Amy", list, MONDAY, "08:00"), null);
});

const vacantSpot = (id, date, changes) => makeShift(id, date, { assignedTo: null, status: "open", ...changes });

test("openShiftsFor lists shifts that need someone with your role, from today on, in order", () => {
  const list = [
    vacantSpot(1, "2027-01-13"),
    makeShift(2, "2027-01-12", { assignedTo: "Ben", status: "offered", droppedBy: "Ben" }),
    vacantSpot(3, "2027-01-12", { role: "cashier" }),                                 // another role
    vacantSpot(4, "2027-01-10"),                                                      // past
    vacantSpot(5, "2027-01-14", { status: "pending", claimedBy: "Ben" }),             // already claimed
    makeShift(6, "2027-01-15"),                                                     // Amy's own
    vacantSpot(7, "2027-01-16", { droppedBy: "Amy" }),                                // Amy dropped it
    makeShift(8, "2027-01-17", { status: "offered", droppedBy: "Amy" }),            // still Amy's
  ];
  assert.deepStrictEqual(openShiftsFor(person("Amy", ["kitchen"]), list, MONDAY).map((r) => [r.shift.id, r.reason]), [[2, null], [1, null]]);
});

test("openShiftsFor says why you can't claim one: unavailable first, then busy", () => {
  const amy = person("Amy", ["kitchen"], { unavailable: [entry("2027-01-12", null, null)] });
  const list = [vacantSpot(1, "2027-01-12"), makeShift(2, "2027-01-12"), vacantSpot(3, "2027-01-13"), makeShift(4, "2027-01-13")];
  assert.deepStrictEqual(openShiftsFor(amy, list, MONDAY).map((r) => r.reason), ["unavailable", "busy"]);
});

test("droppedByFor hides who called in sick from coworkers", () => {
  const sick = vacantSpot(1, MONDAY, { droppedBy: "Carla", dropWasEmergency: true });
  assert.strictEqual(droppedByFor(sick, "Amy"), null);
  assert.strictEqual(droppedByFor({ ...sick, status: "pending", claimedBy: "Eli" }, "Amy"), null);
  assert.strictEqual(droppedByFor(sick, "Manager"), "Carla");
  assert.strictEqual(droppedByFor(sick, "Carla"), "Carla");
});

test("droppedByFor shows an ordinary drop to everyone", () => {
  const offered = makeShift(1, MONDAY, { assignedTo: "Ben", status: "offered", droppedBy: "Ben" });
  assert.strictEqual(droppedByFor(offered, "Amy"), "Ben");
  assert.strictEqual(droppedByFor(makeShift(2, MONDAY), "Amy"), null);
});

test("hoursOnDate adds up the shifts that have someone", () => {
  const list = [makeShift(1, MONDAY), makeShift(2, MONDAY, { assignedTo: "Ben" }), vacantSpot(3, MONDAY), makeShift(4, "2027-01-12")];
  assert.strictEqual(hoursOnDate(list, MONDAY), 10);
});

// ----- YOUR TURN: these FAIL until you write rankForShift in js/schedule.js -----

test("YOUR TURN (rankForShift): the groups come in the right order", () => {
  const spot = makeShift(1, MONDAY, { assignedTo: "Ana" });
  const people = [
    person("Off", ["kitchen"], { unavailable: [entry(MONDAY, null, null)] }),
    person("Busy", ["kitchen"]),
    person("Free", ["kitchen"]),
    person("Keen", ["kitchen"], { preferred: [entry(MONDAY, null, null)] }),
    person("Ana", ["kitchen"], { unavailable: [entry(MONDAY, null, null)] }), // on it now, even though off
  ];
  const list = [spot, makeShift(2, MONDAY, { assignedTo: "Busy" })];
  assert.deepStrictEqual(rankForShift(people, spot, list, makePeriods()[1]).map((r) => [r.person.name, r.group]),
    [["Ana", "current"], ["Keen", "preferred"], ["Free", "available"], ["Busy", "busy"], ["Off", "off"]]);
});

test("YOUR TURN (rankForShift): busy and off counts as off, and busy beats preferred", () => {
  const people = [
    person("Both", ["kitchen"], { unavailable: [entry(MONDAY, null, null)] }),
    person("Keen", ["kitchen"], { preferred: [entry(MONDAY, null, null)] }),
  ];
  const list = [makeShift(2, MONDAY, { assignedTo: "Both" }), makeShift(3, MONDAY, { assignedTo: "Keen" })];
  assert.deepStrictEqual(rankForShift(people, vacantSpot(1, MONDAY), list, makePeriods()[1]).map((r) => [r.person.name, r.group]),
    [["Keen", "busy"], ["Both", "off"]]);
});

test("YOUR TURN (rankForShift): fewest hours first, then by name", () => {
  const people = [person("Cy", ["kitchen"]), person("Bo", ["kitchen"]), person("Al", ["kitchen"])];
  const list = [makeShift(2, "2027-01-12", { assignedTo: "Al" })];
  const rows = rankForShift(people, vacantSpot(1, MONDAY), list, makePeriods()[1]);
  assert.deepStrictEqual(rows.map((r) => [r.person.name, r.hours]), [["Bo", 0], ["Cy", 0], ["Al", 5]]);
  assert.deepStrictEqual(people.map((p) => p.name), ["Cy", "Bo", "Al"]); // the list passed in keeps its order
});

// Exit code 1 tells the terminal (and tools) that something failed.
process.exitCode = failures > 0 ? 1 : 0;
