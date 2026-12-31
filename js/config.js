// Which Supabase project the page talks to.
//
// Both values are safe to publish: the address isn't secret, and a "publishable" key only lets someone ask.
// The rules in db/02-security.sql decide what they get. NEVER put a key that starts with sb_secret_ here, or
// the database password: those skip the rules.

const TEST_PROJECT = {
  url: "https://tnmsinipvlppdykowikk.supabase.co",
  key: "sb_publishable_s8kp2TUcyLvCXdwp6Hhb8Q_moxOE6t2",
  isTest: true, // shows a "Test data" tag
};

// The cafe's real schedules. No isTest, so no "Test data" tag.
const REAL_PROJECT = {
  url: "https://mrvrkyhdqsafbgwuqgrt.supabase.co",
  key: "sb_publishable_pC5E8fsRgM0kRxDVICpF5w_zgf8QI_d",
};

const REAL_SITE = "victoriaxlyu.github.io";

// The real project is only used on the real site, so trying things out on a laptop can't touch real schedules.
function pickProject(hostname) {
  return hostname === REAL_SITE ? REAL_PROJECT : TEST_PROJECT;
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { pickProject };
}
