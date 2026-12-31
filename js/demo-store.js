// Demo mode's store. A store loads the data and saves changes. This one keeps everything in the browser's
// memory, so nothing is sent anywhere and reloading the page starts again. js/db.js has the same functions
// for real accounts, so the rest of the page doesn't need to know which one it's using.
//
// Every function is async, like the real ones: call them with await. If one can't do something it throws an
// Error with a message for the person, and nothing has changed.

// In the browser, these files are already loaded. In Node, this line loads them.
if (typeof module !== "undefined") {
  Object.assign(globalThis, require("./shifts.js"), require("./schedule.js"), require("./changes.js"),
    require("./privacy.js"), require("./sample-data.js"), require("./staff.js"));
}

function makeDemoStore(todayText) {
  // These belong to this store: nothing outside makeDemoStore can reach them.
  let data = sampleData(todayText);
  let viewer = "Manager";
  let removedShifts = []; // so Undo can bring them back
  let linksMade = 0;
  const leftBeforeJoining = new Set(); // ids of people deactivated while still Invited

  // A pretend invite link. It looks like a real one but opens nothing.
  function demoInvite() {
    linksMade += 1;
    const aWeek = 7 * 24 * 60 * 60 * 1000; // in milliseconds
    return { token: `demo-${linksMade}`, expiresAt: new Date(Date.now() + aWeek).toISOString() };
  }

  function personIn(copy, id) {
    const person = copy.employees.find((e) => e.id === id);
    if (!person) {
      throw new Error("Employee not found");
    }
    return person;
  }

  const isManagerViewing = () => data.employees.some((e) => e.name === viewer && e.isManager);

  // Tries a change on a copy, and keeps the copy only if nothing went wrong.
  function change(work) {
    const copy = structuredClone(data);
    work(copy);
    data = copy;
  }

  function shiftIn(copy, id) {
    const shift = copy.shifts.find((s) => s.id === id);
    if (!shift) {
      throw new Error("Shift not found");
    }
    return shift;
  }

  return {
    isDemo: true,

    // The demo only: whose eyes are we looking through?
    viewAs(name) {
      viewer = name;
    },

    async load() {
      return structuredClone(isManagerViewing() ? data : whatEmployeeSees(data, viewer)); // whatEmployeeSees is yours
    },

    // ----- Employees -----

    async dropShift(id, reason, isEmergency) {
      change((copy) => {
        const shift = shiftIn(copy, id);
        if (shift.assignedTo !== viewer) {
          throw new Error("This isn't your shift");
        }
        dropShift(shift, reason, isEmergency); // the rule in js/shifts.js, not this function
      });
    },

    async cancelDrop(id) {
      change((copy) => {
        const shift = shiftIn(copy, id);
        if (shift.droppedBy !== viewer) {
          throw new Error("This drop can't be cancelled");
        }
        cancelDrop(shift);
      });
    },

    async claimShift(id) {
      change((copy) => {
        const shift = shiftIn(copy, id);
        claimShift(shift, viewer, copy.employees, copy.shifts);
        // Approval is off in Settings: confirm the claim straight away.
        if (!copy.scheduleSettings.claimsNeedApproval) {
          approveClaim(shift, copy.shifts);
        }
      });
    },

    // plan is { unavailable, preferred }: both of the person's lists, as they should be from now on.
    // (Real accounts also send a version. Only one person at a time uses the demo, so it doesn't need one.)
    async saveAvailability(plan) {
      change((copy) => applyPlan(copy.employees.find((e) => e.name === viewer), structuredClone(plan)));
    },

    async confirmAvailability(periodStart) {
      change((copy) => {
        const all = [...copy.periods, findUpcomingPeriod(copy.periods, copy.scheduleSettings, todayText)];
        const period = all.find((p) => p.start === periodStart);
        confirmAvailability(copy.employees.find((e) => e.name === viewer), period, copy.availabilitySettings, todayText);
      });
    },

    // ----- The manager -----

    // before is what was loaded, and after is how it should be.
    async saveChanges(before, after) {
      removedShifts.push(...structuredClone(changesBetween(before.shifts, after.shifts).removed)); // yours too
      data = structuredClone(after);
    },

    async restoreShift(id) {
      change((copy) => {
        if (copy.shifts.some((s) => s.id === id)) {
          throw new Error("That shift is already back");
        }
        restoreShift(copy.shifts, removedShifts.find((s) => s.id === id));
      });
      removedShifts = removedShifts.filter((s) => s.id !== id);
    },

    // ----- Staff -----

    async addEmployee(details) {
      const invite = demoInvite();
      change((copy) => {
        const person = addEmployee(copy.employees, { ...details, inviteToken: invite.token }, copy.roles); // js/staff.js
        person.id = `demo-person-${linksMade}`;
        person.isManager = false;
      });
      return invite;
    },

    async newInvite(employeeId, email) {
      const invite = demoInvite();
      change((copy) => {
        const person = personIn(copy, employeeId);
        if (person.status !== "invited") {
          throw new Error(`${person.name} already has an account or is inactive`);
        }
        const tidy = email.trim();
        checkEmail(copy.employees, tidy, person);
        person.email = tidy;
        person.inviteToken = invite.token;
      });
      return invite;
    },

    async deactivate(employeeId) {
      let wasInvited = false;
      change((copy) => {
        const person = personIn(copy, employeeId);
        wasInvited = person.status === "invited";
        const now = new Date().toTimeString().slice(0, 5); // "14:05"
        deactivateEmployee(copy, person.name, todayText, now); // yours (js/staff.js)
        person.inviteToken = null;
      });
      if (wasInvited) {
        leftBeforeJoining.add(employeeId);
      }
    },

    async reactivate(employeeId, roles) {
      change((copy) => reactivateEmployee(personIn(copy, employeeId), roles, copy.roles, !leftBeforeJoining.has(employeeId)));
      leftBeforeJoining.delete(employeeId);
    },
  };
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { makeDemoStore };
}
