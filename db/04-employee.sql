-- 4 of 5: loading the app, and everything employees can do.
--
-- The rules are the ones in js/shifts.js, with the same messages. The page checks them first so people get
-- an answer quickly. These check again, because someone could call the database without using our page.
begin;

-- ===== Helpers =====

-- Who is asking? Stops here if they're signed out, unknown or deactivated.
create function private.check_employee() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.my_employee_id();
begin
  if me is null then
    raise exception 'Your account isn''t active. Ask your manager.';
  end if;
  return me;
end;
$$;

-- Every date an availability entry falls on: one, or one a week for a repeat. Like entryDates in js/shifts.js.
create function private.entry_dates(first_day date, repeat_until date, skip_dates date[]) returns setof date
language sql immutable set search_path = '' as $$
  select day::date
  from generate_series(first_day::timestamp, coalesce(repeat_until, first_day)::timestamp, interval '7 days') as day
  where day::date <> all (skip_dates)
$$;

-- Every period people mark availability for: the saved ones, plus the next one if the manager hasn't
-- started it. Like availabilityPeriods in js/app.js.
create function private.availability_periods() returns table (start_date date, days int, status text)
language sql stable security definer set search_path = '' as $$
  select p.start_date, p.days, p.status from public.periods p
  union all
  select n.start_date, n.days, 'draft'
  from (
    select coalesce((select max(p.start_date + p.days) from public.periods p), s.first_period_start) as start_date,
      s.period_days as days
    from public.settings s
  ) n
  where n.start_date is not null
    and not exists (select 1 from public.periods p where p.status = 'draft' and p.start_date > private.cafe_today())
$$;

-- Is this date in a period whose availability due date has passed? Like isLateChange in js/shifts.js.
create function private.is_past_due(day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.availability_periods() p, public.settings s
    where day >= p.start_date and day < p.start_date + p.days
      and private.cafe_today() > p.start_date - s.due_days_before
  )
$$;

-- Finds a shift an employee may see, and locks it until we're done: if two people claim it at once, the
-- second waits, and then finds it taken.
create function private.lock_shift(wanted bigint) returns public.shifts
language plpgsql security definer set search_path = '' as $$
declare
  shift public.shifts;
begin
  select * into shift from public.shifts s where s.id = wanted and s.removed_at is null for update;
  if shift.id is null or not private.is_published(shift.date) then
    raise exception 'Shift not found';
  end if;
  if shift.date + shift.start_time <= (select now() at time zone timezone from public.settings) then
    raise exception 'This shift has already started';
  end if;
  return shift;
end;
$$;

-- ===== Loading =====

-- Everything the page needs, in one go. This one runs WITHOUT extra rights (there's no "security definer"),
-- so row level security picks the rows: the same query gives Ben and the manager different answers.
create function public.load_app() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  me uuid := private.check_employee();
  boss boolean := private.is_manager();
  oldest date; -- about a year of history, but always the whole last period, because the next one copies it
begin
  select least(current_date - 365, max(p.start_date)) into oldest from public.periods p;
  oldest := coalesce(oldest, current_date - 365);
  return jsonb_build_object(
    'me', (select jsonb_build_object('id', e.id, 'name', e.name, 'is_manager', e.is_manager) from public.employees e where e.id = me),
    'settings', (select to_jsonb(s) - 'id' from public.settings s),
    'employees', (
      select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('email', a.email, 'availability_version', a.availability_version)
        order by lower(e.name)), '[]')
      from public.employees e left join public.employee_accounts a on a.employee_id = e.id),
    'periods', (
      select coalesce(jsonb_agg(p.item order by p.start_date), '[]')
      from (
        select x.start_date, to_jsonb(x) as item from public.periods x where x.start_date + x.days > oldest
        union all
        -- Employees can't read drafts, but they need the dates to confirm their availability.
        select d.start_date, to_jsonb(d) from private.availability_periods() d where not boss and d.status = 'draft'
      ) p),
    'templates', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]') from public.templates t),
    'shifts', (
      select coalesce(jsonb_agg(to_jsonb(s) - 'removed_at' || jsonb_build_object('drop',
        case when d.shift_id is null then null else to_jsonb(d) - 'shift_id' end) order by s.date, s.start_time, s.id), '[]')
      from public.shifts s left join public.shift_drops d on d.shift_id = s.id
      where s.removed_at is null and s.date >= oldest),
    'availability', (select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]') from public.availability v),
    'confirmations', (select coalesce(jsonb_agg(to_jsonb(c) order by c.period_start), '[]') from public.confirmations c)
  );
end;
$$;

-- ===== Dropping and claiming =====

create function public.drop_shift(shift_id bigint, reason text, is_emergency boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.check_employee();
  tidy_reason text := trim(coalesce(drop_shift.reason, ''));
  shift public.shifts;
begin
  if tidy_reason = '' then
    raise exception 'A reason is required';
  end if;
  if length(tidy_reason) > 500 then
    raise exception 'Keep the reason under 500 characters';
  end if;
  shift := private.lock_shift(drop_shift.shift_id);
  if shift.assigned_to is distinct from me then
    raise exception 'This isn''t your shift';
  end if;
  if shift.status <> 'scheduled' then
    raise exception 'You already dropped this shift';
  end if;
  insert into public.shift_drops as d (shift_id, dropped_by, reason, was_emergency)
  values (shift.id, me, tidy_reason, coalesce(is_emergency, false))
  on conflict on constraint shift_drops_pkey do update
    set dropped_by = excluded.dropped_by, reason = excluded.reason, was_emergency = excluded.was_emergency;
  if is_emergency then
    update public.shifts s set status = 'open', assigned_to = null where s.id = shift.id;
  else
    update public.shifts s set status = 'offered' where s.id = shift.id;
  end if;
end;
$$;

create function public.cancel_drop(shift_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.check_employee();
  shift public.shifts := private.lock_shift(cancel_drop.shift_id);
begin
  if shift.status not in ('offered', 'open')
     or not exists (select 1 from public.shift_drops d where d.shift_id = shift.id and d.dropped_by = me) then
    raise exception 'This drop can''t be cancelled';
  end if;
  update public.shifts s set status = 'scheduled', assigned_to = me where s.id = shift.id;
  delete from public.shift_drops d where d.shift_id = shift.id;
end;
$$;

create function public.claim_shift(shift_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.check_employee();
  person public.employees;
  shift public.shifts;
begin
  -- Locking the person too means two quick claims for the same hours are checked one after the other.
  select * into person from public.employees e where e.id = me for update;
  shift := private.lock_shift(claim_shift.shift_id);
  if not shift.role = any (person.roles) then
    raise exception '% doesn''t work %', person.name, shift.role;
  end if;
  if shift.status not in ('offered', 'open') then
    raise exception 'This shift isn''t available';
  end if;
  if shift.assigned_to = me then
    raise exception 'You already have this shift';
  end if;
  if exists (
    select 1 from public.availability v
    where v.employee_id = me and v.kind = 'unavailable'
      and shift.date in (select private.entry_dates(v.date, v.repeat_until, v.skip_dates))
      and (v.start_time is null or (v.start_time < shift.end_time and shift.start_time < v.end_time))
  ) then
    raise exception 'You marked this time unavailable';
  end if;
  if exists (
    select 1 from public.shifts o
    where o.assigned_to = me and o.removed_at is null and o.id <> shift.id and o.date = shift.date
      and o.start_time < shift.end_time and shift.start_time < o.end_time
  ) then
    raise exception 'You already work at that time';
  end if;
  if (select claims_need_approval from public.settings) then
    update public.shifts s set status = 'pending', claimed_by = me where s.id = shift.id;
  else
    update public.shifts s set status = 'scheduled', assigned_to = me where s.id = shift.id;
    delete from public.shift_drops d where d.shift_id = shift.id;
  end if;
end;
$$;

-- ===== Availability =====

-- Turns one list from the page into rows.
create function private.read_entries(list jsonb, kind text) returns setof public.availability
language sql stable set search_path = '' as $$
  select null::bigint, null::uuid, read_entries.kind, r.date, r.start_time, r.end_time, coalesce(r.late, false),
    r.repeat_until, coalesce(r.note, ''), coalesce(r.skip_dates, '{}')
  from jsonb_to_recordset(list) as r (date date, start_time time, end_time time, late boolean,
    repeat_until date, note text, skip_dates date[])
$$;

-- Replaces both of a person's lists with the ones the page worked out (planAvailability in js/shifts.js).
-- version is the one the page loaded. Returns the new one.
create function public.save_my_availability(unavailable jsonb, preferred jsonb, version int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.check_employee();
  today date := private.cafe_today();
  closes boolean;
  old_rows public.availability[];
  new_rows public.availability[];
  changed_day date;
begin
  perform 1 from public.employee_accounts a where a.employee_id = me and a.availability_version = save_my_availability.version for update;
  if not found then
    raise exception 'Your availability changed on another device. Check it and try again.';
  end if;
  select not allow_late_changes into closes from public.settings;
  select coalesce(array_agg(v), '{}') into old_rows from public.availability v where v.employee_id = me;
  select coalesce(array_agg(v), '{}') into new_rows from (
    select * from private.read_entries(unavailable, 'unavailable')
    union all
    select * from private.read_entries(preferred, 'preferred')
  ) v;

  if exists (select 1 from unnest(new_rows) n where coalesce(n.repeat_until, n.date) > today + interval '1 year') then
    raise exception 'You can only mark up to a year ahead';
  end if;

  -- Compare the lists day by day. A repeat may be cut into pieces, as long as each past or closed day still
  -- says the same thing. "except all" keeps the days that are in one list but not the other.
  with old_days as (
    select o.kind, d.day, o.start_time, o.end_time, o.note, o.late
    from unnest(old_rows) o, private.entry_dates(o.date, o.repeat_until, o.skip_dates) as d (day)
  ), new_days as (
    select n.kind, d.day, n.start_time, n.end_time, n.note, n.late
    from unnest(new_rows) n, private.entry_dates(n.date, n.repeat_until, n.skip_dates) as d (day)
  ), different as (
    (select * from old_days except all select * from new_days)
    union all
    (select * from new_days except all select * from old_days)
  )
  select min(c.day) into changed_day from different c
  where c.day < today or (closes and private.is_past_due(c.day));
  if changed_day < today then
    raise exception 'You can''t change a past date';
  elsif changed_day is not null then
    raise exception 'Availability for this period is closed';
  end if;

  delete from public.availability v where v.employee_id = me;
  insert into public.availability (employee_id, kind, date, start_time, end_time, late, repeat_until, note, skip_dates)
  select me, n.kind, n.date, n.start_time, n.end_time,
    -- Late if the page says so, or if a day past its due date has time that wasn't there on time before.
    n.late or exists (
      select 1 from private.entry_dates(n.date, n.repeat_until, n.skip_dates) as d (day)
      where d.day >= today and private.is_past_due(d.day) and not exists (
        select 1 from unnest(old_rows) o
        where o.kind = n.kind and not o.late
          and d.day in (select private.entry_dates(o.date, o.repeat_until, o.skip_dates))
          and (o.start_time is null or (o.start_time <= n.start_time and o.end_time >= n.end_time))
      )
    ),
    n.repeat_until, n.note, n.skip_dates
  from unnest(new_rows) n;

  update public.employee_accounts a set availability_version = a.availability_version + 1 where a.employee_id = me;
  return save_my_availability.version + 1;
end;
$$;

-- "My availability for this period is complete." Confirming twice keeps the first one.
create function public.confirm_availability(period_start date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.check_employee();
  today date := private.cafe_today();
begin
  if not exists (select 1 from private.availability_periods() p
                 where p.start_date = confirm_availability.period_start and p.start_date > today) then
    raise exception 'That period can''t be confirmed';
  end if;
  insert into public.confirmations (employee_id, period_start, confirmed_on, late)
  select me, confirm_availability.period_start, today, today > confirm_availability.period_start - s.due_days_before
  from public.settings s
  on conflict do nothing;
end;
$$;

-- ===== Who may call what =====

revoke all on function public.load_app(), public.drop_shift(bigint, text, boolean), public.cancel_drop(bigint),
  public.claim_shift(bigint), public.save_my_availability(jsonb, jsonb, int), public.confirm_availability(date)
  from public, anon, authenticated;
revoke all on function private.check_employee(), private.entry_dates(date, date, date[]), private.availability_periods(),
  private.is_past_due(date), private.lock_shift(bigint), private.read_entries(jsonb, text)
  from public;

grant execute on function public.load_app(), public.drop_shift(bigint, text, boolean), public.cancel_drop(bigint),
  public.claim_shift(bigint), public.save_my_availability(jsonb, jsonb, int), public.confirm_availability(date)
  to authenticated;
-- load_app runs with the person's own rights, so they need these two.
grant execute on function private.check_employee(), private.availability_periods() to authenticated;

commit;
