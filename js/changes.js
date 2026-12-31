// Works out what changed, so a save sends only that. Used by the page and by the tests
// (tests/changes.test.js). Nothing here talks to the database.
//
// The manager's changes are made on a copy of the data. Comparing the copy with the original tells us
// what to save: moving one shift sends one shift, not all of them.

// ----- changesBetween -----

// before and after are two versions of the same list, like shifts. key is the name of the property that
// tells items apart: "id" for shifts, "start" for periods.
// Returns { added, changed, removed }, three lists of items:
//   added     in after, but not in before
//   changed   in both, but something about it is different (the version from after)
//   removed   in before, but not in after

function changesBetween(before, after, key = "id") {
  // finds item's partner in the other list, or undefined
  const partnerIn = (list, item) => list.find((other) => other[key] === item[key]);

  const added = after.filter((item) => partnerIn(before, item) === undefined);

  const removed = before.filter((item) => partnerIn(after, item) === undefined);

  const changed = after.filter((item) => {
    const old = partnerIn(before, item);
    return old !== undefined && JSON.stringify(old) !== JSON.stringify(item);
  });

  return { added, changed, removed };
}

// ----- packChanges -----

// Turns the differences between two copies of everything (see js/state.js) into what the database's
// save_changes wants (db/05-manager.sql): ids instead of names, and only the parts that changed.
// Returns null if nothing did.
function packChanges(before, after) {
  const ids = new Map(before.employees.map((e) => [e.name, e.id])); // looks up an id by name
  const idOf = (name) => {
    if (name !== null && !ids.has(name)) {
      throw new Error(`Employee not found: ${name}`); // never quietly save the shift as open
    }
    return name === null ? null : ids.get(name);
  };

  const packShift = (s) => ({
    id: s.id, version: s.version, date: s.date, start_time: s.start, end_time: s.end, role: s.role,
    assigned_to: idOf(s.assignedTo), status: s.status, claimed_by: idOf(s.claimedBy), is_dropped: s.droppedBy !== null,
  });
  const packPeriod = (p) => ({ start_date: p.start, version: p.version, days: p.days, status: p.status });
  const packTemplate = (t) => ({
    id: t.id, version: t.version, weekdays: t.weekdays, start_time: t.start, end_time: t.end, role: t.role,
    usual_people: t.usualPeople.map(idOf),
  });
  const packSettings = (data) => ({
    version: before.cafeSettings.version,
    role_names: data.roles,
    period_days: data.scheduleSettings.periodDays,
    release_days_before: data.scheduleSettings.releaseDaysBefore,
    claims_need_approval: data.scheduleSettings.claimsNeedApproval,
    first_period_start: data.scheduleSettings.firstPeriodStart,
    due_days_before: data.availabilitySettings.dueDaysBefore,
    allow_late_changes: data.availabilitySettings.allowLateChanges,
    opening_hours: data.cafeSettings.openingHours,
    timezone: data.cafeSettings.timezone,
  });
  // Runs changesBetween on one list, then packs what it found.
  const packList = (name, pack, key) => {
    const { added, changed, removed } = changesBetween(before[name], after[name], key);
    return { added: added.map(pack), changed: changed.map(pack), removed: removed.map(pack) };
  };

  const changes = {};
  if (JSON.stringify(packSettings(before)) !== JSON.stringify(packSettings(after))) {
    changes.settings = packSettings(after);
  }
  // Roles are the only thing about a person that's saved this way.
  const packPerson = (e) => ({ id: e.id, version: e.version, roles: e.roles });
  const people = changesBetween(before.employees.map(packPerson), after.employees.map(packPerson)).changed;
  if (people.length > 0) {
    changes.employees = { changed: people };
  }
  for (const [name, pack, key] of [["shifts", packShift, "id"], ["periods", packPeriod, "start"], ["templates", packTemplate, "id"]]) {
    const list = packList(name, pack, key);
    if (list.added.length + list.changed.length + list.removed.length > 0) {
      changes[name] = list;
    }
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { changesBetween, packChanges };
}
