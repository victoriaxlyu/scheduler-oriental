// Sample data for phase 2. A real database replaces this in phase 5.
// Changes made on the page last only until you reload.

// Role names. In the real app the manager adds, renames and removes these in
// Settings, so the page code never types a role name itself: it reads them from here.
const roles = ["kitchen", "cashier"];

// Each employee can have several roles (a list). The manager has none.
// status is "active" (has an account) or "invited" (added in the Staff panel, no account yet).
// unavailableDates: days they can't work. Phase 4's My Availability screen will fill these in.
const employees = [
  { name: "Amy", email: "amy@example.com", roles: ["kitchen"], status: "active", inviteToken: null, unavailableDates: ["2027-01-06"] },
  { name: "Ben", email: "ben@example.com", roles: ["kitchen", "cashier"], status: "active", inviteToken: null, unavailableDates: [] },
  { name: "Carla", email: "carla@example.com", roles: ["cashier"], status: "active", inviteToken: null, unavailableDates: ["2026-12-31"] },
  { name: "Dev", email: "dev@example.com", roles: ["kitchen"], status: "active", inviteToken: null, unavailableDates: ["2026-12-24"] },
  { name: "Eli", email: "eli@example.com", roles: ["cashier"], status: "active", inviteToken: null, unavailableDates: [] },
  { name: "Manager", email: "manager@example.com", roles: [], status: "active", inviteToken: null, unavailableDates: [] },
];

// Same shape as the shift in shifts.test.js, plus role and droppedBy.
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
];
