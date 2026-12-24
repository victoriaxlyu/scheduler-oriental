-- 2 of 5: who can read what.
--
-- There are two locks, and a request must pass both:
--   1. A grant says which kinds of visitor may use a table at all. "anon" is someone signed out and
--      "authenticated" is someone signed in.
--   2. A policy says which ROWS they get. Rows that don't pass are left out, as if they weren't there.
-- Nobody gets to insert, update or delete, not even the manager. All changes go through the functions in
-- the next files, which check the rules first.
begin;

-- ===== Who is asking? =====
-- auth.uid() is Supabase's: the id of the login making this request. It can't be faked from the browser.
-- "security definer" lets these look inside tables the person can't read. "stable" lets Postgres
-- work out the answer once per request instead of once per row.

-- The employee who is asking, or null if they're signed out, unknown or deactivated.
create function private.my_employee_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select e.id
  from public.employees e
  join public.employee_accounts a on a.employee_id = e.id
  where a.user_id = auth.uid() and e.status = 'active'
$$;

create function private.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.employees where id = private.my_employee_id() and is_manager)
$$;

-- Today's date at the cafe. The database's own clock is in another time zone.
create function private.cafe_today() returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone timezone)::date from public.settings
$$;

create function private.is_published(day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.periods
    where status = 'published' and day >= start_date and day < start_date + days
  )
$$;

-- ===== Lock 1: grants =====
-- Supabase may have opened new tables to everyone, so start by taking everything away.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on all tables in schema private from public;

grant select on public.employees, public.employee_accounts, public.settings, public.periods, public.templates,
  public.shifts, public.shift_drops, public.availability, public.confirmations to authenticated;
-- invites is missing on purpose: nobody reads it.

-- The policies below call these, so signed-in people must be allowed to run them.
grant usage on schema private to authenticated;
grant execute on function private.my_employee_id(), private.is_manager(), private.is_published(date) to authenticated;

-- ===== Lock 2: policies =====
-- "(select ...)" around a function makes Postgres run it once instead of for every row.

create policy "Staff see each other's names and roles" on public.employees
  for select to authenticated using ((select private.my_employee_id()) is not null);

create policy "You see your own email; the manager sees all" on public.employee_accounts
  for select to authenticated using (employee_id = (select private.my_employee_id()) or (select private.is_manager()));

create policy "Staff see the settings" on public.settings
  for select to authenticated using ((select private.my_employee_id()) is not null);

create policy "Staff see published periods; the manager sees all" on public.periods
  for select to authenticated using (
    (select private.is_manager()) or (status = 'published' and (select private.my_employee_id()) is not null));

create policy "Only the manager sees templates" on public.templates
  for select to authenticated using ((select private.is_manager()));

create policy "Staff see published shifts; the manager sees all" on public.shifts
  for select to authenticated using (
    (select private.is_manager()) or
    ((select private.my_employee_id()) is not null and removed_at is null and private.is_published(date)));

create policy "You see your own drops; the manager sees all" on public.shift_drops
  for select to authenticated using (dropped_by = (select private.my_employee_id()) or (select private.is_manager()));

create policy "You see your own availability; the manager sees all" on public.availability
  for select to authenticated using (employee_id = (select private.my_employee_id()) or (select private.is_manager()));

create policy "You see your own confirmations; the manager sees all" on public.confirmations
  for select to authenticated using (employee_id = (select private.my_employee_id()) or (select private.is_manager()));

commit;
