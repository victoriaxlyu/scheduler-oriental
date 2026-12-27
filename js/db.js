// The store for real accounts: loads from and saves to the Supabase database. js/demo-store.js has the same
// functions for the demo.
//
// The database's own functions (db/04-employee.sql) check every action again, so nobody can get around the
// rules by skipping this page. The database uses ids and names_like_this; the page uses people's names and
// namesLikeThis. Translating between the two is most of what this file does.

// In the browser, js/changes.js is already loaded. In Node, this line loads it.
if (typeof module !== "undefined") {
  Object.assign(globalThis, require("./changes.js"));
}

// ===== From the database to the page =====

// "10:30:00" → "10:30"
function shortTime(time) {
  return time === null ? null : time.slice(0, 5);
}

function entryFromDatabase(row) {
  return {
    date: row.date, start: shortTime(row.start_time), end: shortTime(row.end_time), late: row.late,
    repeatUntil: row.repeat_until, note: row.note, skipDates: row.skip_dates,
  };
}

// data is what load_app answered. Returns the lists in js/state.js.
// version goes up each time a row changes. Saving sends it back, so the database can tell if someone else
// changed the same thing in the meantime.
function fromDatabase(data) {
  const names = new Map(data.employees.map((e) => [e.id, e.name])); // looks up a name by its id
  const nameOf = (id) => names.get(id) ?? null;
  const { settings } = data;

  const employees = data.employees.map((e) => {
    const entries = (kind) => data.availability.filter((v) => v.employee_id === e.id && v.kind === kind).map(entryFromDatabase);
    return {
      id: e.id, name: e.name, isManager: e.is_manager, email: e.email, roles: e.roles, status: e.status, inviteToken: null,
      unavailable: entries("unavailable"),
      preferred: entries("preferred"),
      confirmations: data.confirmations.filter((c) => c.employee_id === e.id)
        .map((c) => ({ periodStart: c.period_start, confirmedOn: c.confirmed_on, late: c.late })),
      version: e.version,
      availabilityVersion: e.availability_version,
    };
  });

  const shifts = data.shifts.map((s) => {
    // The database only sends drop details to the manager and whoever dropped it. Everyone else can still
    // see a planned drop, because that person stays on the shift until someone takes it.
    const isPlannedDrop = s.status === "offered" || s.status === "pending";
    return {
      id: s.id, date: s.date, start: shortTime(s.start_time), end: shortTime(s.end_time), role: s.role,
      assignedTo: nameOf(s.assigned_to), status: s.status,
      dropReason: s.drop?.reason ?? null,
      droppedBy: s.drop ? nameOf(s.drop.dropped_by) : isPlannedDrop ? nameOf(s.assigned_to) : null,
      dropWasEmergency: s.drop?.was_emergency ?? false,
      claimedBy: nameOf(s.claimed_by),
      version: s.version,
    };
  });

  return {
    employees,
    shifts,
    roles: settings.role_names,
    periods: data.periods.map((p) => ({ start: p.start_date, days: p.days, status: p.status, publishedOn: p.published_on ?? null, version: p.version ?? null })),
    templates: data.templates.map((t) => ({
      id: t.id, weekdays: t.weekdays, start: shortTime(t.start_time), end: shortTime(t.end_time), role: t.role,
      usualPeople: t.usual_people.map(nameOf), version: t.version,
    })),
    scheduleSettings: {
      periodDays: settings.period_days, releaseDaysBefore: settings.release_days_before,
      claimsNeedApproval: settings.claims_need_approval, firstPeriodStart: settings.first_period_start,
    },
    availabilitySettings: { dueDaysBefore: settings.due_days_before, allowLateChanges: settings.allow_late_changes },
    cafeSettings: { openingHours: settings.opening_hours, timezone: settings.timezone, version: settings.version },
  };
}

// ===== From the page to the database =====

function entryToDatabase(entry) {
  return {
    date: entry.date, start_time: entry.start, end_time: entry.end, late: entry.late,
    repeat_until: entry.repeatUntil, note: entry.note, skip_dates: entry.skipDates,
  };
}

// ===== Errors =====

// Did the message not get through, or no answer come back? Every browser has its own words for it.
function isConnectionError(error) {
  return error.isConnection === true || error.name === "AuthRetryableFetchError" ||
    /failed to fetch|load failed|networkerror|timed out|timeout|aborted/i.test(error.message || "");
}

// Turns Supabase's error into one with words for the person.
function databaseError(error, isSave) {
  if (isConnectionError(error)) {
    const problem = new Error(isSave
      ? "Can't connect, so this might not be saved. Check your internet and try again."
      : "Can't connect. Check your internet and try again.");
    problem.isConnection = true;
    return problem;
  }
  // P0001 is the code for the messages we wrote ourselves in db/*.sql. The rest are too technical to show.
  return new Error(error.code === "P0001" ? error.message : "Something went wrong. Try again, or sign out and back in.");
}

// ===== The store =====

function makeDatabaseStore(client) {
  let userName = null;
  let unsure = null; // a manager's save that got no answer: { id, text }

  // Runs one of the database's functions. args are its inputs, by name.
  async function call(name, args, isSave = true) {
    const { data, error } = await client.rpc(name, args);
    if (error) {
      throw databaseError(error, isSave);
    }
    return data;
  }

  return {
    isDemo: false,

    // Who is signed in. Known after the first load.
    get userName() {
      return userName;
    },

    async load() {
      const data = await call("load_app", {}, false);
      userName = data.me.name;
      return fromDatabase(data);
    },

    async dropShift(id, reason, isEmergency) {
      await call("drop_shift", { shift_id: id, reason, is_emergency: isEmergency });
    },

    async cancelDrop(id) {
      await call("cancel_drop", { shift_id: id });
    },

    async claimShift(id) {
      await call("claim_shift", { shift_id: id });
    },

    // version is the availabilityVersion the plan was made from. If another device saved since, it's refused.
    async saveAvailability(plan, version) {
      await call("save_my_availability", {
        unavailable: plan.unavailable.map(entryToDatabase), preferred: plan.preferred.map(entryToDatabase), version,
      });
    },

    async confirmAvailability(periodStart) {
      await call("confirm_availability", { period_start: periodStart });
    },

    // ----- The manager -----

    // before is what was loaded, and after is how it should be. Only the differences are sent, and the
    // database saves all of them or none.
    async saveChanges(before, after) {
      const changes = packChanges(before, after);
      if (changes === null) {
        return;
      }
      // Every save gets its own id, and the database does nothing if it sees one twice. So after a lost
      // connection it's safe to send the same save again: shifts can't be added twice. If the person
      // presses Save again later and it's exactly the same save, it keeps its id too.
      const text = JSON.stringify(changes);
      const id = unsure?.text === text ? unsure.id : crypto.randomUUID();
      const send = () => call("save_changes", { request_id: id, changes });
      unsure = { id, text };
      try {
        await send();
      } catch (error) {
        if (!isConnectionError(error)) {
          unsure = null; // a clear no: nothing was saved
          throw error;
        }
        await send(); // once more. If this fails too, unsure remembers it.
      }
      unsure = null;
    },

    async restoreShift(id) {
      await call("restore_shift", { shift_id: id });
    },

    // ----- Staff -----
    // These two give back { token, expiresAt } for the invite link. The token can't be asked for again:
    // the database keeps only a scrambled copy.

    async addEmployee({ name, email, roles }) {
      const invite = await call("create_invite", { name, email, roles });
      return { token: invite.token, expiresAt: invite.expires_at };
    },

    async newInvite(employeeId, email) {
      const invite = await call("new_invite", { employee_id: employeeId, email });
      return { token: invite.token, expiresAt: invite.expires_at };
    },

    async deactivate(employeeId) {
      await call("deactivate_employee", { employee_id: employeeId });
    },

    async reactivate(employeeId, roles) {
      await call("reactivate_employee", { employee_id: employeeId, roles });
    },
  };
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { fromDatabase, makeDatabaseStore, isConnectionError };
}
