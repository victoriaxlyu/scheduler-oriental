// Runs the real SQL files in a small Postgres that lives inside Node (PGlite), so the privacy rules can be
// tested on your laptop without touching the real database.
const { PGlite } = require("@electric-sql/pglite");
const fs = require("node:fs");
const path = require("node:path");

// The parts of Supabase our SQL relies on. The "alter default privileges" lines copy Supabase's older, open
// setup, where everyone gets access to new tables. Our files must take that away again.
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  create schema auth;
  grant usage on schema auth to anon, authenticated;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    raw_user_meta_data jsonb
  );
  -- Supabase creates logins with this role, which isn't all-powerful.
  create role supabase_auth_admin nologin;
  grant usage on schema auth to supabase_auth_admin;
  grant select, insert on auth.users to supabase_auth_admin;
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;
`;

// A fresh database with every db/*.sql file run in order, the way you paste them into Supabase.
// Building one takes a moment, so it's built once and every test gets its own copy.
let template = null;
const opened = []; // copies that still need closing
async function makeDatabase() {
  template = template || (await buildDatabase());
  const db = await template.clone();
  opened.push(db);
  return db;
}

async function buildDatabase() {
  const db = await PGlite.create();
  await db.exec(SUPABASE_STUB);
  const folder = path.join(__dirname, "../../db");
  for (const file of fs.readdirSync(folder).filter((name) => name.endsWith(".sql")).sort()) {
    try {
      await db.exec(fs.readFileSync(path.join(folder, file), "utf8"));
    } catch (error) {
      throw new Error(`${file}: ${error.message}`);
    }
  }
  return db;
}

// Runs one query the way the website would. userId is who is signed in, or null for nobody.
// Returns the rows.
async function runAs(db, userId, sql, params = []) {
  return db.transaction(async (tx) => {
    const claims = userId ? JSON.stringify({ sub: userId, role: "authenticated" }) : "";
    await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
    return (await tx.query(sql, params)).rows;
  });
}

// Creates a login the way Supabase's sign-up does. Returns its id, or throws if the database refuses.
async function signUp(db, email, inviteToken) {
  return db.transaction(async (tx) => {
    await tx.exec("set local role supabase_auth_admin");
    const { rows } = await tx.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
      [email, inviteToken === undefined ? {} : { invite_token: inviteToken }]);
    return rows[0].id;
  });
}

// Like the tiny test runner in the other tests, but it waits for the database.
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

// Closes each test's database when it's done, to free its memory. With { shared: true }, the tests all use
// one database, so it stays open until the end.
async function runTests({ shared = false } = {}) {
  let failures = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log("PASS", name);
    } catch (error) {
      failures++;
      console.log("FAIL", name, "-", error.message);
    }
    while (!shared && opened.length > 0) {
      await opened.pop().close();
    }
  }
  for (const db of [...opened, template]) {
    await db?.close();
  }
  process.exitCode = failures > 0 ? 1 : 0;
}

module.exports = { makeDatabase, runAs, signUp, test, runTests };
