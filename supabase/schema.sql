-- عيادتي: run once in Supabase → SQL Editor. Safe to run again.
-- Every clinic record (patient, case, payment...) is one row of `records`, as the app keeps it on the device.
-- Who sees what is decided here, on the server, by role:
--   admin     everything, adds and removes staff
--   doctor    everything except the activity log; cannot change settings or the doctor list
--   reception patients, appointments, cases, payments, expenses; no work notes, x-rays, plans or prescriptions

create table if not exists public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  clinic_id uuid not null references public.clinics on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  email text not null,
  role text not null check (role in ('admin', 'doctor', 'reception')),
  primary key (clinic_id, user_id)
);

create table if not exists public.records (
  clinic_id uuid not null references public.clinics on delete cascade,
  kind text not null check (kind in ('settings', 'doctors', 'patients', 'cases', 'payments', 'expenses',
    'appts', 'rx', 'plans', 'notes', 'images', 'log')),
  id text not null,
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (clinic_id, kind, id)
);
create index if not exists records_pull on public.records (clinic_id, updated_at);

-- The server stamps the time and the author, so a device with a wrong clock or a forged author cannot hide a change.
create or replace function public.stamp() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists stamp on public.records;
create trigger stamp before insert or update on public.records for each row execute function public.stamp();

create or replace function public.my_role(c uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from members where clinic_id = c and user_id = auth.uid()
$$;

create or replace function public.can_read(c uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select case my_role(c)
    when 'admin' then true
    when 'doctor' then k <> 'log'
    when 'reception' then k in ('settings', 'doctors', 'patients', 'appts', 'cases', 'payments', 'expenses')
    else false end
$$;

-- Everyone writes the log (it records their own actions); only the admin reads it.
create or replace function public.can_write(c uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select case my_role(c)
    when 'admin' then true
    when 'doctor' then k not in ('settings', 'doctors')
    when 'reception' then k in ('patients', 'appts', 'cases', 'payments', 'expenses', 'log')
    else false end
$$;

alter table public.clinics enable row level security;
alter table public.members enable row level security;
alter table public.records enable row level security;

drop policy if exists clinics_read on public.clinics;
create policy clinics_read on public.clinics for select using (my_role(id) is not null);
drop policy if exists clinics_rename on public.clinics;
create policy clinics_rename on public.clinics for update using (my_role(id) = 'admin');

drop policy if exists members_read on public.members;
create policy members_read on public.members for select using (user_id = auth.uid() or my_role(clinic_id) = 'admin');
-- members change only through the functions below

drop policy if exists records_read on public.records;
-- Staff may read back their own log entries: Postgres checks this when PostgREST adds a row with ON CONFLICT DO NOTHING.
create policy records_read on public.records for select using (can_read(clinic_id, kind)
  or (kind = 'log' and updated_by = auth.uid() and my_role(clinic_id) is not null));
drop policy if exists records_insert on public.records;
create policy records_insert on public.records for insert with check (can_write(clinic_id, kind));
drop policy if exists records_update on public.records;
create policy records_update on public.records for update using (can_write(clinic_id, kind) and (kind <> 'log' or my_role(clinic_id) = 'admin'))
  with check (can_write(clinic_id, kind));

revoke all on public.clinics, public.members, public.records from anon;

-- The person who creates a clinic becomes its admin. Sign-up is open (staff make their own accounts),
-- so only the first clinic is free for anyone; after that only an existing admin may add another.
create or replace function public.create_clinic(clinic_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from clinics)
    and not exists (select 1 from members where user_id = auth.uid() and role = 'admin') then
    raise exception 'only a clinic admin can create a clinic';
  end if;
  insert into clinics (name) values (clinic_name) returning id into c;
  insert into members values (c, auth.uid(), coalesce(auth.jwt() ->> 'email', ''), 'admin');
  return c;
end $$;

-- Staff first make an account in the app; then the admin adds them by email.
create or replace function public.set_member(c uuid, member_email text, member_role text) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if my_role(c) is distinct from 'admin' then raise exception 'admin only'; end if;
  if member_role not in ('admin', 'doctor', 'reception') then raise exception 'bad role'; end if;
  select id into u from auth.users where lower(email) = lower(trim(member_email));
  if u is null then raise exception 'no account with this email'; end if;
  if u = auth.uid() and member_role <> 'admin' then raise exception 'cannot demote yourself'; end if;
  insert into members values (c, u, lower(trim(member_email)), member_role)
    on conflict (clinic_id, user_id) do update set role = excluded.role;
end $$;

create or replace function public.remove_member(c uuid, member uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role(c) is distinct from 'admin' then raise exception 'admin only'; end if;
  if member = auth.uid() then raise exception 'cannot remove yourself'; end if;
  delete from members where clinic_id = c and user_id = member;
end $$;

revoke execute on function public.create_clinic, public.set_member, public.remove_member from anon, public;
grant execute on function public.create_clinic, public.set_member, public.remove_member to authenticated;

-- Images: private bucket, path <clinic>/<c|r>/<id>. c = clinical (x-rays, plans), r = expense receipts.
insert into storage.buckets (id, name, public) values ('images', 'images', false) on conflict (id) do nothing;

create or replace function public.img_kind(path text) returns text language sql immutable as $$
  select case split_part(path, '/', 2) when 'r' then 'expenses' else 'images' end
$$;
create or replace function public.img_clinic(path text) returns uuid language sql immutable as $$
  select case when split_part(path, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(path, '/', 1)::uuid end
$$;

drop policy if exists images_read on storage.objects;
create policy images_read on storage.objects for select to authenticated
  using (bucket_id = 'images' and can_read(img_clinic(name), img_kind(name)));
drop policy if exists images_add on storage.objects;
create policy images_add on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and can_write(img_clinic(name), img_kind(name)));
-- A deleted x-ray or receipt is removed from the server too (patient data should not outlive its record).
drop policy if exists images_delete on storage.objects;
create policy images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'images' and can_write(img_clinic(name), img_kind(name)));
