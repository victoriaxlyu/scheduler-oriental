-- 3 of 5: invites, accounts, and people who leave.
--
-- The website calls the functions in "public". Each one that changes something checks who is asking first.
-- They run with full rights ("security definer"), which is why that check matters.
begin;

-- ===== Helpers =====

create function private.check_manager() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_manager() then
    raise exception 'Only the manager can do this';
  end if;
end;
$$;

create function private.check_roles(picked text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(cardinality(picked), 0) = 0 then
    raise exception 'Pick at least one role';
  end if;
  -- <@ means "is contained in".
  if not picked <@ (select role_names from public.settings) then
    raise exception 'Pick roles from the list';
  end if;
end;
$$;

-- Tidies an email, or refuses it if it's badly shaped or belongs to someone else.
create function private.check_email(typed text, for_employee uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  tidy text := trim(coalesce(typed, ''));
begin
  if tidy !~ '^[^@\s]+@[^@\s]+\.[^@\s.]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if exists (select 1 from public.employee_accounts
             where lower(email) = lower(tidy) and employee_id is distinct from for_employee) then
    raise exception 'That email is already used';
  end if;
  return tidy;
end;
$$;

create function private.hash_token(token text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(token, 'UTF8')), 'hex')
$$;

-- Makes a new link code for someone, replacing any old one. This is the only time the code can be seen:
-- the table keeps just its hash.
create function private.make_token(for_employee uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.invites (employee_id, token_hash, expires_at)
  values (for_employee, private.hash_token(token), now() + interval '7 days')
  on conflict (employee_id) do update
    set token_hash = excluded.token_hash, expires_at = excluded.expires_at, used_at = null;
  return token;
end;
$$;

-- ===== The owner =====

-- Run this once, by hand, in the SQL Editor. It gives back the code for the owner's invite link.
-- If the link is lost before they use it, run it again. The website can't call it.
create function private.create_owner(owner_name text, owner_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  owner public.employees;
  tidy_email text;
begin
  select * into owner from public.employees where is_manager;
  if owner.status <> 'invited' then
    raise exception 'The cafe already has an owner';
  end if;
  tidy_email := private.check_email(owner_email, owner.id);
  if owner.id is null then
    insert into public.employees (name, is_manager) values (trim(owner_name), true) returning * into owner;
    insert into public.employee_accounts (employee_id, email) values (owner.id, tidy_email);
  else
    update public.employees set name = trim(owner_name) where id = owner.id;
    update public.employee_accounts set email = tidy_email where employee_id = owner.id;
  end if;
  return private.make_token(owner.id);
end;
$$;

-- ===== Invites =====

-- Adds an employee. Returns { employee_id, token, expires_at }.
create function public.create_invite(name text, email text, roles text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  tidy_name text := trim(coalesce(create_invite.name, ''));
  tidy_email text;
  new_id uuid;
  token text;
begin
  perform private.check_manager();
  if tidy_name = '' then
    raise exception 'Enter a name';
  end if;
  if lower(tidy_name) = 'manager' then
    raise exception 'You can''t use the name Manager';
  end if;
  tidy_email := private.check_email(create_invite.email, null);
  perform private.check_roles(create_invite.roles);
  if exists (select 1 from public.employees e where lower(e.name) = lower(tidy_name)) then
    raise exception 'That name is already used';
  end if;
  insert into public.employees (name, roles) values (tidy_name, create_invite.roles) returning id into new_id;
  insert into public.employee_accounts (employee_id, email) values (new_id, tidy_email);
  token := private.make_token(new_id);
  return jsonb_build_object('employee_id', new_id, 'token', token, 'expires_at', now() + interval '7 days');
end;
$$;

-- A new link for someone who hasn't joined yet. The old one stops working. The email can be corrected.
create function public.new_invite(employee_id uuid, email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  person public.employees;
  tidy_email text;
  token text;
begin
  perform private.check_manager();
  -- "for update" makes anyone else changing this row wait until we're done.
  select * into person from public.employees e where e.id = new_invite.employee_id for update;
  if person.id is null then
    raise exception 'Employee not found';
  end if;
  if person.status <> 'invited' then
    raise exception '% already has an account or is inactive', person.name;
  end if;
  tidy_email := private.check_email(new_invite.email, person.id);
  update public.employee_accounts a set email = tidy_email where a.employee_id = person.id;
  token := private.make_token(person.id);
  return jsonb_build_object('employee_id', person.id, 'token', token, 'expires_at', now() + interval '7 days');
end;
$$;

-- What the page shows someone who opens a link. They aren't signed in yet, so it says as little as possible:
-- { status: "valid", name, email }, or only a status of "used", "expired" or "unknown".
create function public.check_invite(token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  invite record;
begin
  select i.expires_at, i.used_at, e.name, a.email into invite
  from public.invites i
  join public.employees e on e.id = i.employee_id
  join public.employee_accounts a on a.employee_id = i.employee_id
  where i.token_hash = private.hash_token(check_invite.token);
  if not found then
    return jsonb_build_object('status', 'unknown');
  elsif invite.used_at is not null then
    return jsonb_build_object('status', 'used');
  elsif invite.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  return jsonb_build_object('status', 'valid', 'name', invite.name, 'email', invite.email);
end;
$$;

-- Runs whenever Supabase creates a login, as part of the same step. If this raises an exception, the login
-- isn't created either. So there's no way in without a good link, and no half-made accounts.
create function private.accept_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  person_id uuid;
begin
  select i.employee_id into person_id
  from public.invites i
  join public.employees e on e.id = i.employee_id
  join public.employee_accounts a on a.employee_id = i.employee_id
  where i.token_hash = private.hash_token(new.raw_user_meta_data ->> 'invite_token')
    and i.used_at is null
    and i.expires_at > now()
    and e.status = 'invited'
    and a.user_id is null
    and lower(a.email) = lower(new.email)
  for update of i; -- if the link is opened twice at once, the second one waits, then finds it used
  if person_id is null then
    raise exception 'This invite link can''t be used. Ask your manager for a new one.';
  end if;
  update public.invites set used_at = now() where employee_id = person_id;
  update public.employee_accounts set user_id = new.id where employee_id = person_id;
  update public.employees set status = 'active' where id = person_id;
  return new;
end;
$$;
create trigger accept_invite after insert on auth.users
  for each row execute function private.accept_invite();

-- ===== People who leave =====

-- Locks someone out and frees everything they had coming up. Past shifts keep their name.
create function public.deactivate_employee(employee_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person public.employees;
  cafe_now timestamp;
begin
  perform private.check_manager();
  select * into person from public.employees e where e.id = deactivate_employee.employee_id for update;
  if person.id is null then
    raise exception 'Employee not found';
  end if;
  if person.is_manager then
    raise exception 'The manager can''t be deactivated';
  end if;
  select now() at time zone timezone into cafe_now from public.settings;

  -- 1. Their claims are cancelled. The shift needs cover again.
  update public.shifts s
  set claimed_by = null, status = case when s.assigned_to is null then 'open' else 'offered' end
  where s.claimed_by = person.id and s.date + s.start_time > cafe_now;

  -- 2. Their own upcoming shifts lose them, along with the drop, if they'd offered one.
  delete from public.shift_drops d using public.shifts s
  where s.id = d.shift_id and s.assigned_to = person.id and s.status = 'offered' and s.date + s.start_time > cafe_now;
  -- If a coworker has claimed one, that claim still stands.
  update public.shifts s
  set assigned_to = null, status = case when s.status = 'pending' then 'pending' else 'open' end
  where s.assigned_to = person.id and s.date + s.start_time > cafe_now;

  -- 3. Their usual spots become open.
  update public.templates t set usual_people = array_replace(t.usual_people, person.id, null)
  where person.id = any (t.usual_people);

  -- 4. No link, no roles, no access.
  delete from public.invites i where i.employee_id = person.id;
  update public.employees e set status = 'inactive', roles = '{}' where e.id = person.id;
end;
$$;

-- Lets someone back in. If they never joined, they're Invited again and need a new link.
create function public.reactivate_employee(employee_id uuid, roles text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_manager();
  perform private.check_roles(reactivate_employee.roles);
  update public.employees e
  set roles = reactivate_employee.roles,
      status = case when a.user_id is null then 'invited' else 'active' end
  from public.employee_accounts a
  where e.id = reactivate_employee.employee_id and a.employee_id = e.id and e.status = 'inactive';
  if not found then
    raise exception 'This person isn''t inactive';
  end if;
end;
$$;

-- ===== Keep awake =====

-- The daily GitHub Action calls this, so Supabase doesn't pause the project for being quiet.
create function public.keep_alive() returns void
language sql security definer set search_path = '' as $$
  update private.heartbeat set last_seen = now() where id
$$;

-- ===== Who may call what =====
-- New functions can be called by everyone unless we say otherwise, so take that away first.

revoke all on function public.create_invite(text, text, text[]), public.new_invite(uuid, text), public.check_invite(text),
  public.deactivate_employee(uuid), public.reactivate_employee(uuid, text[]), public.keep_alive()
  from public, anon, authenticated;
revoke all on function private.check_manager(), private.check_roles(text[]), private.check_email(text, uuid),
  private.hash_token(text), private.make_token(uuid), private.create_owner(text, text), private.accept_invite()
  from public;

grant execute on function public.check_invite(text), public.keep_alive() to anon, authenticated;
grant execute on function public.create_invite(text, text, text[]), public.new_invite(uuid, text),
  public.deactivate_employee(uuid), public.reactivate_employee(uuid, text[]) to authenticated;

commit;
