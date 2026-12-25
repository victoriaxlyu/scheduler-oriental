// Everything the page is showing, in one place. The rest of the page reads these lists by name.
//
// They start out empty. A "store" fills them: js/demo-store.js for the demo, and js/db.js for real accounts.
// The lists are const, but const only means the name always points to the same list. What's IN the list can
// change, and that's what replaceState does.

const roles = [];       // ["kitchen", "cashier"]
const employees = [];   // see js/sample-data.js for what each of these looks like
const periods = [];
const templates = [];
const shifts = [];
const scheduleSettings = {};
const availabilitySettings = {};
const cafeSettings = {};

// A separate copy of everything. structuredClone copies the lists inside lists too, so changing the copy
// never changes the page.
function copyState() {
  return structuredClone({
    roles, employees, periods, templates, shifts, scheduleSettings, availabilitySettings, cafeSettings,
  });
}

// Shows new data, usually what a store just loaded.
function replaceState(data) {
  const fresh = structuredClone(data);
  const fillList = (list, items) => list.splice(0, list.length, ...items); // take everything out, put these in
  fillList(roles, fresh.roles);
  fillList(employees, fresh.employees);
  fillList(periods, fresh.periods);
  fillList(templates, fresh.templates);
  fillList(shifts, fresh.shifts);
  // The settings objects always have the same keys, so writing over them is enough.
  Object.assign(scheduleSettings, fresh.scheduleSettings);
  Object.assign(availabilitySettings, fresh.availabilitySettings);
  Object.assign(cafeSettings, fresh.cafeSettings);
}
