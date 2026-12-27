// Signing in: the screens people see before the app itself. startPage (at the bottom) picks which one.
// The screens are in index.html, inside #auth-page. Supabase does the real work: it checks passwords, sends
// the reset emails and remembers who is signed in on this device.

// In the browser, js/db.js is already loaded. In Node, this line loads it.
if (typeof module !== "undefined") {
  Object.assign(globalThis, require("./db.js"));
}

// ===== Reading links and choosing words (tests/auth.test.js) =====

// What does the part of the address after # ask for? Browsers never send that part to the website's
// server, which makes it a good place for an invite code.
function readPageLink(hash) {
  // "#invite=abc" is written like a web address's settings, so the browser's own reader can take it apart.
  const parts = new URLSearchParams(hash.replace(/^#/, ""));
  if (parts.has("invite")) {
    return { kind: "invite", token: parts.get("invite").trim() };
  }
  if (parts.has("reset")) {
    // Our own reset email. Opening it uses nothing up, so an email scanner can't spoil it.
    return { kind: "reset", token: parts.get("reset").trim() };
  }
  if (parts.get("type") === "recovery") {
    // Supabase's usual reset email, which has already signed the person in.
    return { kind: "new-password" };
  }
  if (parts.has("error_code") || parts.has("error")) {
    return { kind: "bad-reset" }; // Supabase sends people back like this when a reset link is too old
  }
  return { kind: "none" };
}

// status is what check_invite answered (db/03-accounts.sql).
function inviteProblemText(status) {
  if (status === "used") {
    return "This invite link has already been used. If that was you, sign in. If not, ask your manager for a new link.";
  }
  if (status === "expired") {
    return "This invite link has expired. Links work for 7 days. Ask your manager for a new link.";
  }
  return "This invite link doesn't work. Check that you copied all of it, or ask your manager for a new link.";
}

// Supabase's errors have a short code and a technical message. This picks words for the person.
function authErrorText(error) {
  const message = error.message || "";
  const words = {
    invalid_credentials: "That email and password don't match. Check both, or use Forgot password.",
    user_already_exists: "This email already has an account. Sign in instead.",
    over_request_rate_limit: "Too many tries. Wait a few minutes, then try again.",
    over_email_send_rate_limit: "Too many emails were sent. Try again in an hour.",
    same_password: "Pick a different password from the one you had.",
    email_address_invalid: "Enter a valid email address.",
  };
  if (words[error.code]) {
    return words[error.code];
  }
  if (isConnectionError(error)) { // js/db.js
    return "Can't connect. Check your internet and try again.";
  }
  if (/error sending/i.test(message)) {
    return "The email couldn't be sent. Try again later, or tell your manager.";
  }
  return message || "Something went wrong. Try again.";
}

// What's wrong with a new password, or null if it's fine. Supabase checks the length too.
function passwordProblem(password) {
  if (password === "") {
    return "Enter a password";
  }
  return password.length < 8 ? "Use at least 8 characters" : null;
}

// Is the login on this device now someone other than the person the page is showing? Tabs share one login,
// so signing in as someone else in a second tab changes it under this one.
// shownId is null before anyone is shown, and session is null when nobody is signed in.
function isAnotherUser(shownId, session) {
  return shownId !== null && Boolean(session) && session.user.id !== shownId;
}

// ===== Talking to Supabase =====

let client = null; // the connection to Supabase, made the first time it's needed
let shownUserId = null; // whose app (or new-password screen) this page is showing

function getClient() {
  if (!client) {
    const { url, key } = pickProject(location.hostname); // js/config.js
    client = supabase.createClient(url, key, {           // supabase comes from js/vendor/supabase.js
      // Give up after 20 seconds without an answer, so a bad connection shows an error instead of waiting forever.
      global: { fetch: (address, options) => fetch(address, { ...options, signal: AbortSignal.timeout(20000) }) },
    });
    // Signed out (maybe in another tab, or by Supabase), or someone else signed in: start again, so the page
    // never shows one person while saving as another.
    client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || isAnotherUser(shownUserId, session)) {
        openFreshPage();
      }
    });
  }
  return client;
}

// Supabase answers { data, error } instead of throwing. This throws, so try/catch works as usual.
async function answerOf(request) {
  const { data, error } = await request;
  if (error) {
    throw error;
  }
  return data;
}

// Trades the code from a reset email for a sign-in. The code works once. Returns the person's id, or null if
// the code is too old or already used. auth is client.auth.
async function useResetCode(auth, token) {
  const { data, error } = await auth.verifyOtp({ token_hash: token, type: "recovery" });
  if (error) {
    if (error.code === "otp_expired") {
      return null;
    }
    throw error;
  }
  return data.user.id;
}

// ===== Showing the screens =====

// Shows one screen: "loading", "sign-in", "invite", "bad-invite", "forgot", "new-password", or "problem".
// The app's own pages stay hidden behind it.
function showAuthScreen(name) {
  document.body.classList.add("is-auth"); // css/styles.css hides the app
  document.getElementById("auth-page").hidden = false;
  for (const screen of document.querySelectorAll("[data-auth-screen]")) {
    screen.hidden = screen.dataset.authScreen !== name;
  }
  for (const error of document.querySelectorAll("#auth-page .form-error")) {
    error.hidden = true;
  }
  // Move to the new heading, so screen readers read it out.
  document.querySelector(`[data-auth-screen="${name}"] h1`)?.focus();
}

function hideAuthPage() {
  document.body.classList.remove("is-auth");
  document.getElementById("auth-page").hidden = true;
}

// Shows a message with a Try again button, for when a screen can't even be opened.
function showAuthProblem(error, tryAgain) {
  showAuthScreen("problem");
  document.getElementById("problem-text").textContent = authErrorText(error);
  document.getElementById("problem-sign-out").hidden = true;
  document.getElementById("problem-retry").onclick = tryAgain; // .onclick replaces the last one, so there's only ever one
}

// Takes the invite code or reset code out of the address bar once it has done its job.
function clearPageLink() {
  history.replaceState(null, "", location.pathname + location.search);
}

// Connects a form. work does the job, and may throw. While it runs the button is off, so a double tap can't
// send it twice. An error shows inside the form, and what was typed stays.
function onAuthSubmit(formId, work) {
  const form = document.getElementById(formId);
  const button = form.querySelector('button[type="submit"]');
  const errorBox = form.querySelector(".form-error");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    button.disabled = true;
    try {
      await work();
    } catch (error) {
      errorBox.textContent = authErrorText(error);
      errorBox.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
}

function fieldValue(id) {
  return document.getElementById(id).value;
}

function readEmail(id) {
  const email = fieldValue(id).trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error("Enter your email address");
  }
  return email;
}

function readNewPassword(id) {
  const password = fieldValue(id);
  const problem = passwordProblem(password);
  if (problem) {
    throw new Error(problem);
  }
  return password;
}

// ===== What each form does =====

async function handleSignIn() {
  const email = readEmail("sign-in-email");
  const password = fieldValue("sign-in-password");
  if (password === "") {
    throw new Error("Enter your password");
  }
  await answerOf(getClient().auth.signInWithPassword({ email, password }));
  document.getElementById("sign-in-password").value = "";
  await enterApp();
}

let inviteToken = ""; // the code from the link that was opened

// Opens an invite link: asks the database about it, then shows the form or what's wrong.
async function openInvite(token) {
  inviteToken = token;
  showAuthScreen("loading");
  try {
    const invite = await answerOf(getClient().rpc("check_invite", { token }));
    if (invite.status !== "valid") {
      showBadInvite(invite.status);
      return;
    }
    showAuthScreen("invite");
    document.getElementById("invite-title").textContent = `Welcome, ${invite.name}`;
    document.getElementById("invite-email").value = invite.email;
  } catch (error) {
    showAuthProblem(error, () => openInvite(token));
  }
}

function showBadInvite(status) {
  showAuthScreen("bad-invite");
  document.getElementById("bad-invite-text").textContent = inviteProblemText(status);
}

// Makes the account. The database checks the code again as part of the same step (accept_invite).
async function handleAcceptInvite() {
  const password = readNewPassword("invite-password");
  const { error } = await getClient().auth.signUp({
    email: fieldValue("invite-email"),
    password,
    options: { data: { invite_token: inviteToken } },
  });
  if (error) {
    // The database's refusal comes back as a vague "Database error", so ask what's wrong with the link.
    if (/database error/i.test(error.message)) {
      const invite = await answerOf(getClient().rpc("check_invite", { token: inviteToken }));
      if (invite.status !== "valid") {
        showBadInvite(invite.status);
        return;
      }
    }
    throw error;
  }
  document.getElementById("invite-password").value = "";
  clearPageLink();
  await enterApp();
}

async function handleForgotPassword() {
  const email = readEmail("forgot-email");
  const { error } = await getClient().auth.resetPasswordForEmail(email, {
    redirectTo: location.origin + location.pathname, // where the link in the email leads
  });
  // "...only request this after 40 seconds" means one was just sent. Say the same as always, because a
  // different answer would tell a stranger which emails have accounts.
  if (error && !/after \d+ seconds/.test(error.message)) {
    throw error;
  }
  document.getElementById("forgot-form").hidden = true;
  document.getElementById("forgot-sent").hidden = false;
}

function openForgotPassword() {
  showAuthScreen("forgot");
  document.getElementById("forgot-form").hidden = false;
  document.getElementById("forgot-sent").hidden = true;
  document.getElementById("forgot-email").value = fieldValue("sign-in-email");
}

// A reset link that can't be used: offer to send another.
function showBadReset() {
  clearPageLink();
  openForgotPassword();
  const error = document.querySelector("#forgot-form .form-error");
  error.textContent = "That reset link has expired or was already used. Ask for a new one here.";
  error.hidden = false;
}

let resetToken = ""; // the code from a reset email, until it has been used

async function handleNewPassword() {
  // Check the password first, so a typing mistake doesn't use up the code.
  const password = readNewPassword("new-password");
  if (resetToken) {
    const userId = await useResetCode(getClient().auth, resetToken);
    if (!userId) {
      showBadReset();
      return; // never go on: someone else may be signed in on this device, and it would change their password
    }
    resetToken = ""; // used up. If saving fails now, the next try only saves.
    shownUserId = userId;
    clearPageLink();
  }
  await answerOf(getClient().auth.updateUser({ password }));
  document.getElementById("new-password").value = "";
  await enterApp();
}

async function signOut() {
  // "local" signs out this device only. It also works without internet.
  await getClient().auth.signOut({ scope: "local" });
  openFreshPage();
}

// Loads the page again without anything after #, so nothing of the last person is left behind.
function openFreshPage() {
  clearPageLink();
  location.reload();
}

// Signed in: load what this person may see, and show the app.
async function enterApp() {
  showAuthScreen("loading");
  try {
    const { session } = await answerOf(getClient().auth.getSession());
    shownUserId = session.user.id;
    await startApp(makeDatabaseStore(getClient())); // js/db.js
    hideAuthPage();
  } catch (error) {
    showAuthProblem(error, enterApp);
    document.getElementById("problem-sign-out").hidden = false; // e.g. their account was deactivated
  }
}

function startDemo() {
  hideAuthPage();
  for (const tag of document.querySelectorAll(".test-tag")) {
    tag.hidden = true; // that's about the test project, which the demo doesn't use
  }
  document.getElementById("demo-bar").hidden = false;
  startApp(makeDemoStore(todayText()), "Amy");
}

// ===== Starting =====

function setUpAuth() {
  onAuthSubmit("sign-in-form", handleSignIn);
  onAuthSubmit("invite-form", handleAcceptInvite);
  onAuthSubmit("forgot-form", handleForgotPassword);
  onAuthSubmit("new-password-form", handleNewPassword);
  document.getElementById("forgot-open").addEventListener("click", openForgotPassword);
  document.getElementById("demo-start").addEventListener("click", startDemo);
  document.getElementById("demo-exit").addEventListener("click", () => location.reload()); // forgets the demo's changes
  for (const button of document.querySelectorAll("[data-to-sign-in]")) {
    button.addEventListener("click", () => {
      clearPageLink();
      showAuthScreen("sign-in");
    });
  }
  for (const button of document.querySelectorAll("[data-sign-out]")) {
    button.addEventListener("click", signOut);
  }
  // "Show password" boxes. A password box that's a text box shows what's typed.
  for (const box of document.querySelectorAll("[data-shows]")) {
    box.addEventListener("change", () => {
      document.getElementById(box.dataset.shows).type = box.checked ? "text" : "password";
    });
  }
  // Pasting a link into a tab that already has the app open only changes the part after #, and the page
  // doesn't load again by itself.
  window.addEventListener("hashchange", () => {
    if (readPageLink(location.hash).kind !== "none") {
      location.reload();
    }
  });
}

// Decides what to show first.
async function startPage() {
  setUpAuth();
  const project = pickProject(location.hostname);
  if (!project) {
    // No accounts here yet: offer only the demo.
    showAuthScreen("sign-in");
    document.getElementById("sign-in-form").hidden = true;
    document.getElementById("no-accounts").hidden = false;
    return;
  }
  for (const tag of document.querySelectorAll(".test-tag")) {
    tag.hidden = !project.isTest;
  }

  const link = readPageLink(location.hash);
  if (link.kind === "invite") {
    openInvite(link.token);
    return;
  }
  // Don't ask Supabase anything yet: the code is used only when they press Save password. It stays in the
  // address until then, so reloading the page still works.
  if (link.kind === "reset" && link.token) {
    resetToken = link.token;
    showAuthScreen("new-password");
    return;
  }
  try {
    // initialize finishes reading a reset link, if that's how they got here, and says if the link was bad.
    // Someone else may already be signed in on this device, so a bad link must not go on to "new password".
    const { error: linkError } = await getClient().auth.initialize();
    const { session } = await answerOf(getClient().auth.getSession());
    if (link.kind === "new-password" && session && !linkError) {
      clearPageLink();
      shownUserId = session.user.id; // or a sign-in elsewhere would get the new password
      showAuthScreen("new-password");
    } else if (link.kind === "new-password" || link.kind === "bad-reset" || link.kind === "reset") {
      showBadReset(); // "reset" only gets here if its code is missing
    } else if (session) {
      await enterApp();
    } else {
      showAuthScreen("sign-in");
    }
  } catch (error) {
    showAuthProblem(error, () => location.reload());
  }
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { readPageLink, inviteProblemText, authErrorText, passwordProblem, isAnotherUser, useResetCode };
}
