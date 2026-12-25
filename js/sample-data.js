// The sample data for demo mode and the tests. Real accounts use the database instead.
// sampleData (at the bottom) hands out a copy with its dates moved to around today.

// In the browser, js/schedule.js is already loaded. In Node, this line loads it.
if (typeof module !== "undefined") {
  Object.assign(globalThis, require("./shifts.js"), require("./schedule.js"));
}

// The Monday of the week these dates were written for.
const SAMPLE_WEEK = "2026-12-21";

// This is a function that runs straight away: (() => { ... })(). The names inside stay inside, so they don't
// clash with the page's own lists (js/state.js), which have the same names. SAMPLE is what it returns.
const SAMPLE = (() => {

// Role names. In the real app the manager adds, renames and removes these in
// Settings, so the page code never types a role name itself: it reads them from here.
const roles = ["kitchen", "cashier"];

// Each employee can have several roles (a list). The manager has none, and isManager is true only for them.
// status is "active" (has an account) or "invited" (added in the Staff panel, no account yet).
// unavailable: times they can't work, from the Availability tab. Each entry is one day, or one weekly repeat:
//   start and end are null for the whole day, or times like "09:00" for part of it.
//   late is true if it was added after the availability due date (the manager sees a Late label).
//   repeatUntil is null, or the last date of a weekly repeat (Ben has class every Tuesday).
//   note is a short text only that employee and the manager see.
//   skipDates are weeks a repeat leaves out.
// preferred: times they'd like to work, in the same shape. Only a hint for the manager.
// confirmations: the periods they've confirmed their availability for (Ben has, so far).
const employees = [
  { id: "sample-amy", name: "Amy", isManager: false, email: "amy@example.com", roles: ["kitchen"], status: "active", inviteToken: null, unavailable: [{ date: "2027-01-06", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] }], preferred: [{ date: "2027-01-12", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] }], confirmations: [] },
  { id: "sample-ben", name: "Ben", isManager: false, email: "ben@example.com", roles: ["kitchen", "cashier"], status: "active", inviteToken: null, unavailable: [{ date: "2027-01-13", start: "09:00", end: "12:00", late: true, repeatUntil: null, note: "", skipDates: [] }, { date: "2027-01-12", start: "09:00", end: "12:00", late: false, repeatUntil: "2027-03-30", note: "Class", skipDates: [] }], preferred: [], confirmations: [{ periodStart: "2027-01-11", confirmedOn: "2026-12-20", late: false }] },
  { id: "sample-carla", name: "Carla", isManager: false, email: "carla@example.com", roles: ["cashier"], status: "active", inviteToken: null, unavailable: [{ date: "2026-12-31", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] }], preferred: [], confirmations: [] },
  { id: "sample-dev", name: "Dev", isManager: false, email: "dev@example.com", roles: ["kitchen"], status: "active", inviteToken: null, unavailable: [{ date: "2026-12-24", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] }], preferred: [], confirmations: [] },
  { id: "sample-eli", name: "Eli", isManager: false, email: "eli@example.com", roles: ["cashier"], status: "active", inviteToken: null, unavailable: [{ date: "2027-01-15", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] }], preferred: [], confirmations: [] },
  { id: "sample-manager", name: "Manager", isManager: true, email: "manager@example.com", roles: [], status: "active", inviteToken: null, unavailable: [], preferred: [], confirmations: [] },
];

// The schedule periods, in date order with no gaps. Employees only see published ones.
// The manager starts and publishes them on the Schedule tab.
const periods = [
  { start: "2026-12-14", days: 14, status: "published", publishedOn: "2026-12-07" },
  { start: "2026-12-28", days: 14, status: "published", publishedOn: "2026-12-21" },
  { start: "2027-01-11", days: 14, status: "draft", publishedOn: null },
];

// Shift templates: the usual week. weekdays are numbers like getDay() gives (Sunday 0 ... Saturday 6).
// usualPeople has one entry per person needed: a name, or null for a spot with no usual person.
const templates = [
  { id: 1, weekdays: [1, 2, 3, 4, 5], start: "10:30", end: "15:30", role: "kitchen", usualPeople: ["Amy", null] },
  { id: 2, weekdays: [1, 2, 3, 4, 5], start: "10:30", end: "15:30", role: "cashier", usualPeople: ["Carla"] },
  { id: 3, weekdays: [6, 0], start: "09:00", end: "14:00", role: "kitchen", usualPeople: ["Dev"] },
  { id: 4, weekdays: [6, 0], start: "09:00", end: "14:00", role: "cashier", usualPeople: [null] },
];

// The manager changes these in Settings too.
// periodDays: how long a new period is. releaseDaysBefore: how many days before a period starts
// its schedule should be published. claimsNeedApproval: false means a claim is confirmed at once.
const scheduleSettings = { periodDays: 14, releaseDaysBefore: 5, claimsNeedApproval: true };

// The manager changes these in Settings.
// allowLateChanges: after the due date, true = changes are saved and marked Late,
// false = changes to dates in the period are refused.
const availabilitySettings = { dueDaysBefore: 7, allowLateChanges: true };

// The cafe's opening hours, by weekday (Sunday 0 ... Saturday 6). null for a day means closed.
// To see what a new manager sees, change this to { openingHours: null } and reload: the app then
// asks for the hours before anything else.
const cafeSettings = {
  openingHours: {
    1: { open: "10:30", close: "20:30" },
    2: { open: "10:30", close: "20:30" },
    3: { open: "10:30", close: "20:30" },
    4: { open: "10:30", close: "20:30" },
    5: { open: "10:30", close: "20:30" },
    6: { open: "10:30", close: "20:30" },
    0: { open: "11:30", close: "20:30" },
  },
};

// Same shape as the shift in tests/shifts.test.js, plus role and droppedBy.
// droppedBy remembers who dropped a shift, even after assignedTo becomes null.
// dropWasEmergency is true when it was a sick or emergency drop.
// Weekdays 10:30-15:30, weekends 09:00-14:00, Christmas Eve and New Year's Eve 09:00-13:00.
const shifts = [
  // Week of Dec 14
  { id: 1, date: "2026-12-14", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 2, date: "2026-12-14", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Carla", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 3, date: "2026-12-15", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 4, date: "2026-12-15", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Eli", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 5, date: "2026-12-16", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 6, date: "2026-12-16", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Carla", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 7, date: "2026-12-17", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 8, date: "2026-12-18", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Carla", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 9, date: "2026-12-19", start: "09:00", end: "14:00", role: "kitchen", assignedTo: "Ben", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 10, date: "2026-12-19", start: "09:00", end: "14:00", role: "cashier", assignedTo: "Eli", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 11, date: "2026-12-20", start: "09:00", end: "14:00", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },

  // Week of Dec 21
  { id: 12, date: "2026-12-21", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 13, date: "2026-12-21", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Carla", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 14, date: "2026-12-22", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "offered", dropReason: "Family event", droppedBy: "Amy", dropWasEmergency: false, claimedBy: null },
  { id: 15, date: "2026-12-22", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Eli", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 16, date: "2026-12-23", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Ben", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 17, date: "2026-12-23", start: "10:30", end: "15:30", role: "cashier", assignedTo: null, status: "open", dropReason: "Sick or emergency", droppedBy: "Carla", dropWasEmergency: true, claimedBy: null },
  { id: 18, date: "2026-12-24", start: "09:00", end: "13:00", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 19, date: "2026-12-24", start: "09:00", end: "13:00", role: "cashier", assignedTo: "Eli", status: "pending", dropReason: "Travel", droppedBy: "Eli", dropWasEmergency: false, claimedBy: "Carla" },
  { id: 20, date: "2026-12-26", start: "09:00", end: "14:00", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 21, date: "2026-12-26", start: "09:00", end: "14:00", role: "cashier", assignedTo: "Eli", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 22, date: "2026-12-27", start: "09:00", end: "14:00", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },

  // Week of Dec 28
  { id: 23, date: "2026-12-28", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 24, date: "2026-12-28", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Carla", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 25, date: "2026-12-29", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Ben", status: "offered", dropReason: "Appointment", droppedBy: "Ben", dropWasEmergency: false, claimedBy: null },
  { id: 26, date: "2026-12-30", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 27, date: "2026-12-30", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Eli", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 28, date: "2026-12-31", start: "09:00", end: "13:00", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 29, date: "2026-12-31", start: "09:00", end: "13:00", role: "cashier", assignedTo: null, status: "open", dropReason: "Sick or emergency", droppedBy: "Eli", dropWasEmergency: true, claimedBy: null },
  { id: 30, date: "2027-01-02", start: "09:00", end: "14:00", role: "kitchen", assignedTo: "Ben", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 31, date: "2027-01-02", start: "09:00", end: "14:00", role: "cashier", assignedTo: "Eli", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 32, date: "2027-01-03", start: "09:00", end: "14:00", role: "kitchen", assignedTo: null, status: "pending", dropReason: "Sick or emergency", droppedBy: "Dev", dropWasEmergency: true, claimedBy: "Amy" },

  // Week of Jan 4
  { id: 33, date: "2027-01-04", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 34, date: "2027-01-04", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Carla", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 35, date: "2027-01-05", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 36, date: "2027-01-05", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Carla", status: "offered", dropReason: "Class schedule", droppedBy: "Carla", dropWasEmergency: false, claimedBy: null },
  { id: 37, date: "2027-01-06", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 38, date: "2027-01-07", start: "10:30", end: "15:30", role: "cashier", assignedTo: "Eli", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 39, date: "2027-01-08", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 40, date: "2027-01-09", start: "09:00", end: "14:00", role: "kitchen", assignedTo: "Ben", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 41, date: "2027-01-09", start: "09:00", end: "14:00", role: "cashier", assignedTo: "Carla", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 42, date: "2027-01-10", start: "09:00", end: "14:00", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },

  // The draft period: one kitchen shift for 3 people, with one spot still open
  { id: 43, date: "2027-01-12", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Amy", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 44, date: "2027-01-12", start: "10:30", end: "15:30", role: "kitchen", assignedTo: "Dev", status: "scheduled", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
  { id: 45, date: "2027-01-12", start: "10:30", end: "15:30", role: "kitchen", assignedTo: null, status: "open", dropReason: null, droppedBy: null, dropWasEmergency: false, claimedBy: null },
];

return { roles, employees, periods, templates, shifts, scheduleSettings, availabilitySettings, cafeSettings };
})();

// A fresh copy of the sample data, with every date moved by whole weeks so that today falls in the same
// place as it did in SAMPLE_WEEK. Without this the demo would show an old, finished schedule.
function sampleData(todayText) {
  const daysSince = Math.round((dateFromText(todayText) - dateFromText(SAMPLE_WEEK)) / 86400000); // see publishReminder
  const move = Math.floor(daysSince / 7) * 7;
  // Goes through everything, however deep, and moves each text that looks like a date. It calls itself
  // for the things inside a list or an object. (A function that calls itself is "recursive".)
  const moveDates = (value) => {
    if (typeof value === "string") {
      return /^\d{4}-\d{2}-\d{2}$/.test(value) ? dateAfter(value, move) : value;
    }
    if (Array.isArray(value)) {
      return value.map(moveDates);
    }
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, inside]) => [key, moveDates(inside)]));
    }
    return value;
  };
  return moveDates(SAMPLE);
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { sampleData };
}
