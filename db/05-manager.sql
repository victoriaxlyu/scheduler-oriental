-- 5 of 5: the manager's saves.
--
-- The page works out what changed (js/changes.js) and sends only that. save_changes does all of it or none of
-- it: any error cancels the whole save. Each changed row comes with the version the page loaded. If the row
-- has a newer version by now, someone else changed it first (say, an employee claimed that shift), and the
-- save is refused instead of overwriting them.
begin;

create function private.refuse_stale() returns void
language plpgsql set search_path = '' as $$
begin
  raise exception 'This changed on another device. Check it and try again.';
end;
$$;

-- changes has a part for each table. All but settings are lists, and any part may be missing:
--   { settings: {...}, employees: {changed}, periods: {added, changed, removed},
--     templates: {added, changed, removed}, shifts: {added, changed, removed} }
-- request_id is made up by the page, a new one for each save. If the answer gets lost on the way back, the
-- page sends the same id again, and the second time nothing happens: it was already saved.
create function public.save_changes(request_id uuid, changes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cafe_now timestamp;
  part jsonb;
  done int;
begin
  perform private.check_manager();

  insert into private.save_requests (id) values (save_changes.request_id) on conflict do nothing;
  if not found then
    return;
  end if;
  delete from private.save_requests r where r.saved_at < now() - interval '30 days';

  -- ----- Settings -----
  part := changes -> 'settings';
  if jsonb_typeof(part) = 'object' then
    perform now() at time zone (part ->> 'timezone'); -- an error here if there's no such time zone
    update public.settings s
    set role_names = r.role_names, period_days = r.period_days, release_days_before = r.release_days_before,
      claims_need_approval = r.claims_need_approval, due_days_before = r.due_days_before,
      allow_late_changes = r.allow_late_changes, opening_hours = nullif(r.opening_hours, 'null'),
      first_period_start = r.first_period_start, timezone = r.timezone
    from jsonb_to_record(part) as r (version int, role_names text[], period_days int, release_days_before int,
      claims_need_approval boolean, due_days_before int, allow_late_changes boolean, opening_hours jsonb,
      first_period_start date, timezone text)
    where s.id and s.version = r.version;
    if not found then
      perform private.refuse_stale();
    end if;
  end if;
  select now() at time zone timezone into cafe_now from public.settings;

  -- ----- Employees: only their roles. Adding people and deactivating them have their own functions. -----
  -- "get diagnostics" says how many rows the update touched. Fewer than were sent means some were stale.
  part := coalesce(changes #> '{employees,changed}', '[]');
  update public.employees e set roles = r.roles
  from jsonb_to_recordset(part) as r (id uuid, version int, roles text[])
  where e.id = r.id and e.version = r.version and e.status <> 'inactive' and not e.is_manager and cardinality(r.roles) > 0;
  get diagnostics done = row_count;
  if done <> jsonb_array_length(part) then
    perform private.refuse_stale();
  end if;

  -- ----- Shifts -----
  part := coalesce(changes #> '{shifts,removed}', '[]');
  update public.shifts s set removed_at = now()
  from jsonb_to_recordset(part) as r (id bigint, version int)
  where s.id = r.id and s.version = r.version and s.removed_at is null;
  get diagnostics done = row_count;
  if done <> jsonb_array_length(part) then
    perform private.refuse_stale();
  end if;

  part := coalesce(changes #> '{shifts,changed}', '[]');
  update public.shifts s
  set date = r.date, start_time = r.start_time, end_time = r.end_time, role = r.role,
    assigned_to = r.assigned_to, status = r.status, claimed_by = r.claimed_by
  from jsonb_to_recordset(part) as r (id bigint, version int, date date, start_time time, end_time time, role text,
    assigned_to uuid, status text, claimed_by uuid)
  where s.id = r.id and s.version = r.version and s.removed_at is null;
  get diagnostics done = row_count;
  if done <> jsonb_array_length(part) then
    perform private.refuse_stale();
  end if;
  -- The drop is settled, so why it happened isn't needed any more.
  delete from public.shift_drops d using jsonb_to_recordset(part) as r (id bigint, is_dropped boolean)
  where d.shift_id = r.id and not r.is_dropped;

  part := part || coalesce(changes #> '{shifts,added}', '[]');
  insert into public.shifts (date, start_time, end_time, role, assigned_to, status)
  select r.date, r.start_time, r.end_time, r.role, r.assigned_to, r.status
  from jsonb_to_recordset(coalesce(changes #> '{shifts,added}', '[]')) as r (date date, start_time time, end_time time,
    role text, assigned_to uuid, status text);

  -- part is now every added or changed shift. None may go to someone who has been deactivated since.
  if exists (
    select 1 from jsonb_to_recordset(part) as r (date date, start_time time, assigned_to uuid)
    join public.employees e on e.id = r.assigned_to
    where e.status = 'inactive' and r.date + r.start_time > cafe_now
  ) then
    perform private.refuse_stale();
  end if;

  -- ----- Periods. Only drafts can be cleared, and a published one can't go back to a draft. -----
  part := coalesce(changes #> '{periods,removed}', '[]');
  -- A shift added to it on another device would be left behind without a period.
  if exists (
    select 1 from jsonb_to_recordset(part) as r (start_date date)
    join public.periods p on p.start_date = r.start_date
    join public.shifts s on s.date >= p.start_date and s.date < p.start_date + p.days and s.removed_at is null
  ) then
    perform private.refuse_stale();
  end if;
  delete from public.periods p using jsonb_to_recordset(part) as r (start_date date, version int)
  where p.start_date = r.start_date and p.version = r.version and p.status = 'draft';
  get diagnostics done = row_count;
  if done <> jsonb_array_length(part) then
    perform private.refuse_stale();
  end if;

  part := coalesce(changes #> '{periods,changed}', '[]');
  update public.periods p
  set status = r.status, published_on = case when r.status = 'published' then coalesce(p.published_on, cafe_now::date) end
  from jsonb_to_recordset(part) as r (start_date date, version int, status text)
  where p.start_date = r.start_date and p.version = r.version and not (p.status = 'published' and r.status = 'draft');
  get diagnostics done = row_count;
  if done <> jsonb_array_length(part) then
    perform private.refuse_stale();
  end if;

  insert into public.periods (start_date, days)
  select r.start_date, r.days
  from jsonb_to_recordset(coalesce(changes #> '{periods,added}', '[]')) as r (start_date date, days int);

  -- ----- Templates -----
  part := coalesce(changes #> '{templates,removed}', '[]');
  delete from public.templates t using jsonb_to_recordset(part) as r (id bigint, version int)
  where t.id = r.id and t.version = r.version;
  get diagnostics done = row_count;
  if done <> jsonb_array_length(part) then
    perform private.refuse_stale();
  end if;

  part := coalesce(changes #> '{templates,changed}', '[]');
  update public.templates t
  set weekdays = r.weekdays, start_time = r.start_time, end_time = r.end_time, role = r.role, usual_people = r.usual_people
  from jsonb_to_recordset(part) as r (id bigint, version int, weekdays int[], start_time time, end_time time, role text, usual_people uuid[])
  where t.id = r.id and t.version = r.version;
  get diagnostics done = row_count;
  if done <> jsonb_array_length(part) then
    perform private.refuse_stale();
  end if;

  insert into public.templates (weekdays, start_time, end_time, role, usual_people)
  select r.weekdays, r.start_time, r.end_time, r.role, r.usual_people
  from jsonb_to_recordset(coalesce(changes #> '{templates,added}', '[]')) as r (weekdays int[], start_time time, end_time time,
    role text, usual_people uuid[]);

  -- ----- Every role in use must still be in the list -----
  -- One could have been removed here while another device was still giving it to someone. Past shifts keep
  -- the name they had.
  if exists (
    select 1 from public.settings s where
      exists (select 1 from public.employees e where not e.roles <@ s.role_names)
      or exists (select 1 from public.templates t where t.role <> all (s.role_names))
      or exists (select 1 from public.shifts x where x.removed_at is null and x.date >= cafe_now::date and x.role <> all (s.role_names))
  ) then
    perform private.refuse_stale();
  end if;
exception
  -- Two devices started the same period.
  when unique_violation or exclusion_violation then
    perform private.refuse_stale();
end;
$$;

-- Undo after Remove. Its drop details were kept, so they come back too.
create function public.restore_shift(shift_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_manager();
  update public.shifts s set removed_at = null where s.id = restore_shift.shift_id and s.removed_at is not null;
  if not found then
    raise exception 'That shift is already back';
  end if;
end;
$$;

revoke all on function public.save_changes(uuid, jsonb), public.restore_shift(bigint) from public, anon, authenticated;
revoke all on function private.refuse_stale() from public;
grant execute on function public.save_changes(uuid, jsonb), public.restore_shift(bigint) to authenticated;

commit;
