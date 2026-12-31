// Tests for the parts of signing in that don't need a browser. Run in the terminal with:  node tests/auth.test.js
const { readPageLink, inviteProblemText, authErrorText, passwordProblem, isAnotherUser, useResetCode } = require("../js/auth.js");
const { pickProject } = require("../js/config.js");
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

test("readPageLink: an ordinary visit", () => {
  assert.deepStrictEqual(readPageLink(""), { kind: "none" });
  assert.deepStrictEqual(readPageLink("#"), { kind: "none" });
  assert.deepStrictEqual(readPageLink("#something"), { kind: "none" });
});

test("readPageLink: an invite, even one that was cut off or copied with a space", () => {
  assert.deepStrictEqual(readPageLink("#invite=abc123"), { kind: "invite", token: "abc123" });
  assert.deepStrictEqual(readPageLink("#invite=abc123%20"), { kind: "invite", token: "abc123" });
  assert.deepStrictEqual(readPageLink("#invite="), { kind: "invite", token: "" });
});

test("readPageLink: a password reset, good or expired", () => {
  assert.deepStrictEqual(readPageLink("#access_token=x&refresh_token=y&type=recovery"), { kind: "new-password" });
  assert.deepStrictEqual(readPageLink("#error=access_denied&error_code=otp_expired&error_description=Email+link"), { kind: "bad-reset" });
});

test("readPageLink: a reset link from the new email template", () => {
  assert.deepStrictEqual(readPageLink("#reset=abc123"), { kind: "reset", token: "abc123" });
  assert.deepStrictEqual(readPageLink("#reset=abc123%20"), { kind: "reset", token: "abc123" });
  assert.deepStrictEqual(readPageLink("#reset="), { kind: "reset", token: "" });
});

test("inviteProblemText says what's wrong and what to do", () => {
  for (const status of ["used", "expired", "unknown"]) {
    assert.match(inviteProblemText(status), /new link/, status);
  }
  assert.match(inviteProblemText("used"), /already been used/);
  assert.match(inviteProblemText("used"), /sign in/i);
  assert.match(inviteProblemText("expired"), /expired/);
});

test("isAnotherUser: only when a different person is signed in than the one shown", () => {
  assert.strictEqual(isAnotherUser("amy", { user: { id: "manager" } }), true);
  assert.strictEqual(isAnotherUser("amy", { user: { id: "amy" } }), false); // e.g. the login was refreshed
  assert.strictEqual(isAnotherUser(null, { user: { id: "amy" } }), false);  // still on the sign-in page
  assert.strictEqual(isAnotherUser("amy", null), false);                    // signing out is handled on its own
});

test("authErrorText turns Supabase's errors into plain words", () => {
  assert.match(authErrorText({ code: "invalid_credentials", message: "Invalid login credentials" }), /don't match/);
  assert.match(authErrorText({ code: "user_already_exists", message: "User already registered" }), /already has an account/);
  assert.match(authErrorText({ code: "over_request_rate_limit", message: "x" }), /Wait a few minutes/);
  assert.match(authErrorText({ code: "same_password", message: "x" }), /different/);
  assert.match(authErrorText({ message: "Error sending recovery email" }), /couldn't be sent/);
});

test("authErrorText: no connection, however the browser words it", () => {
  for (const message of ["Failed to fetch", "TypeError: Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) {
    assert.match(authErrorText({ message }), /Can't connect/, message);
  }
  assert.match(authErrorText({ name: "AuthRetryableFetchError", message: "{}", status: 0 }), /Can't connect/);
});

test("authErrorText: anything else shows its own message, or something at least", () => {
  assert.strictEqual(authErrorText({ message: "Your account isn't active. Ask your manager." }), "Your account isn't active. Ask your manager.");
  assert.match(authErrorText({}), /went wrong/);
});

test("passwordProblem wants 8 characters", () => {
  assert.match(passwordProblem(""), /Enter a password/);
  assert.match(passwordProblem("1234567"), /at least 8/);
  assert.strictEqual(passwordProblem("12345678"), null);
});

test("pickProject: only the real site uses the real project", () => {
  for (const host of ["localhost", "127.0.0.1", "", "someone-else.github.io"]) {
    assert.strictEqual(pickProject(host).isTest, true, host);
  }
  assert.ok(!pickProject("victoriaxlyu.github.io")?.isTest);
});

// useResetCode waits for Supabase, so these tests wait too. A pretend "auth" stands in for Supabase and
// notes what it was asked.
async function testLater(name, fn) {
  try {
    await fn();
    console.log("PASS", name);
  } catch (error) {
    failures++;
    console.log("FAIL", name, "-", error.message);
  }
}

function fakeAuth(answer) {
  const asked = [];
  return { asked, verifyOtp: async (details) => { asked.push(details); return answer; } };
}

async function laterTests() {
  await testLater("useResetCode: a good code signs its owner in", async () => {
    const auth = fakeAuth({ data: { user: { id: "amy" } }, error: null });
    assert.strictEqual(await useResetCode(auth, "abc123"), "amy");
    assert.deepStrictEqual(auth.asked, [{ token_hash: "abc123", type: "recovery" }]);
  });

  await testLater("useResetCode: a used or old code gives null", async () => {
    const auth = fakeAuth({ data: { user: null }, error: { code: "otp_expired", message: "Email link is invalid or has expired" } });
    assert.strictEqual(await useResetCode(auth, "abc123"), null);
  });

  await testLater("useResetCode: any other problem, like no internet, is thrown so they can try again", async () => {
    const auth = fakeAuth({ data: { user: null }, error: new Error("Failed to fetch") });
    await assert.rejects(useResetCode(auth, "abc123"), /Failed to fetch/);
  });

  // Exit code 1 tells the terminal (and tools) that something failed.
  process.exitCode = failures > 0 ? 1 : 0;
}

laterTests();
