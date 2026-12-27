// Tests for the sample data and demo mode. Run in the terminal with:  node tests/demo-store.test.js
const { sampleData } = require("../js/sample-data.js");
const { makeDemoStore } = require("../js/demo-store.js");
const { whatEmployeeSees } = require("../js/privacy.js");
const assert = require("node:assert");

// Like the test runner in tests/shifts.test.js, but it waits: the store's functions are async, because a
// real database takes a moment to answer.
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

const TODAY = "2026-12-24"; // the week the sample data was written for, so its dates aren't moved
const findShift = (data, id) => data.shifts.find((s) => s.id === id);
const findPerson = (data, name) => data.employees.find((e) => e.name === name);

function storeFor(name) {
  const store = makeDemoStore(TODAY);
  store.viewAs(name);
  return store;
}

// ===== Sample data =====

test("sampleData keeps its dates in the week it was written for", () => {
  assert.strictEqual(sampleData(TODAY).periods[0].start, "2026-12-14");
  assert.strictEqual(sampleData("2026-12-27").periods[0].start, "2026-12-14"); // that Sunday
});

test("sampleData moves every date by whole weeks", () => {
  const data = sampleData("2027-01-07"); // two weeks later
  assert.deepStrictEqual(data.periods.map((p) => p.start), ["2026-12-28", "2027-01-11", "2027-01-25"]);
  assert.strictEqual(data.periods[0].publishedOn, "2026-12-21");
  assert.strictEqual(findShift(data, 1).date, "2026-12-28");
  const ben = findPerson(data, "Ben");
  assert.strictEqual(ben.unavailable[1].date, "2027-01-26");
  assert.strictEqual(ben.unavailable[1].repeatUntil, "2027-04-13");
  assert.strictEqual(ben.confirmations[0].periodStart, "2027-01-25");
  assert.strictEqual(findShift(data, 1).start, "10:30"); // times stay
});

test("sampleData gives a new copy every time", () => {
  sampleData(TODAY).shifts.pop();
  assert.strictEqual(sampleData(TODAY).shifts.length, 45);
});

// ===== The demo store =====

test("the manager loads everything, an employee only what they may see", async () => {
  assert.deepStrictEqual(await storeFor("Manager").load(), sampleData(TODAY));
  assert.deepStrictEqual(await storeFor("Ben").load(), whatEmployeeSees(sampleData(TODAY), "Ben"));
});

test("changing what was loaded doesn't change the store", async () => {
  const store = storeFor("Manager");
  (await store.load()).shifts.pop();
  assert.strictEqual((await store.load()).shifts.length, 45);
});

test("a drop is saved, and only the right people see why", async () => {
  const store = storeFor("Amy");
  await store.dropShift(23, "Flu", true);
  assert.strictEqual(findShift(await store.load(), 23).dropReason, "Flu");
  store.viewAs("Ben");
  assert.deepStrictEqual([findShift(await store.load(), 23).status, findShift(await store.load(), 23).dropReason], ["open", null]);
  store.viewAs("Manager");
  assert.strictEqual(findShift(await store.load(), 23).droppedBy, "Amy");
  store.viewAs("Amy");
  await store.cancelDrop(23);
  assert.strictEqual(findShift(await store.load(), 23).assignedTo, "Amy");
});

test("you can't drop or cancel someone else's shift", async () => {
  const store = storeFor("Ben");
  await assert.rejects(store.dropShift(23, "x", false), /isn't your shift/);
  await assert.rejects(store.cancelDrop(14), /can't be cancelled/); // Amy dropped it
});

test("a claim waits for approval, or is confirmed at once when approval is off", async () => {
  const store = storeFor("Dev");
  await store.claimShift(25);
  assert.strictEqual(findShift(await store.load(), 25).status, "pending");

  const other = storeFor("Manager");
  const before = await other.load();
  const after = structuredClone(before);
  after.scheduleSettings.claimsNeedApproval = false;
  await other.saveChanges(before, after);
  other.viewAs("Dev");
  await other.claimShift(25);
  assert.strictEqual(findShift(await other.load(), 25).assignedTo, "Dev");
});

// ===== Staff =====

test("adding someone gives them an id, Invited status and a link that lasts a week", async () => {
  const store = storeFor("Manager");
  const invite = await store.addEmployee({ name: "Fay", email: "fay@example.com", roles: ["cashier"] });
  const fay = findPerson(await store.load(), "Fay");
  assert.strictEqual(fay.status, "invited");
  assert.ok(fay.id);
  assert.ok(invite.token);
  const days = (new Date(invite.expiresAt) - Date.now()) / 86400000;
  assert.ok(days > 6.9 && days <= 7, `${days} days`);
  await assert.rejects(store.addEmployee({ name: "fay", email: "x@example.com", roles: ["cashier"] }), /already used/);
});

test("a new link replaces the old one and can fix the email, but only while Invited", async () => {
  const store = storeFor("Manager");
  const first = await store.addEmployee({ name: "Fay", email: "fay@example.com", roles: ["cashier"] });
  const id = findPerson(await store.load(), "Fay").id;
  const second = await store.newInvite(id, " fay.real@example.com ");
  assert.notStrictEqual(second.token, first.token);
  assert.strictEqual(findPerson(await store.load(), "Fay").email, "fay.real@example.com");
  await assert.rejects(store.newInvite(id, "nonsense"), /valid email/);
  await assert.rejects(store.newInvite(id, "ben@example.com"), /already used/);
  await assert.rejects(store.newInvite("sample-amy", "amy@example.com"), /already has an account/);
});

test("a refused claim changes nothing", async () => {
  const store = storeFor("Carla");
  const before = await store.load();
  await assert.rejects(store.claimShift(25), /Carla doesn't work kitchen/);
  assert.deepStrictEqual(await store.load(), before);
});

test("availability and confirming are saved for the person viewing", async () => {
  const store = storeFor("Amy");
  const entry = { date: "2027-01-14", start: null, end: null, late: false, repeatUntil: null, note: "", skipDates: [] };
  await store.saveAvailability({ unavailable: [entry], preferred: [] });
  await store.confirmAvailability("2027-01-11");
  const amy = findPerson(await store.load(), "Amy");
  assert.deepStrictEqual([amy.unavailable, amy.preferred], [[entry], []]);
  assert.strictEqual(amy.confirmations[0].periodStart, "2027-01-11");
});

test("a removed shift can be restored with its drop details", async () => {
  const store = storeFor("Manager");
  const before = await store.load();
  const after = structuredClone(before);
  after.shifts = after.shifts.filter((s) => s.id !== 14);
  await store.saveChanges(before, after);
  assert.strictEqual(findShift(await store.load(), 14), undefined);
  await store.restoreShift(14);
  assert.deepStrictEqual(findShift(await store.load(), 14), findShift(before, 14));
  await assert.rejects(store.restoreShift(14), /already back/);
});

async function runTests() {
  let failures = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log("PASS", name);
    } catch (error) {
      failures++;
      console.log("FAIL", name, "-", error.message);
    }
  }
  process.exitCode = failures > 0 ? 1 : 0;
}
runTests();
