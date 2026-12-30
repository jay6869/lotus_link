-- Lotus Link v10: doctor visits, beside the care workers.
--   * A doctor adds clinics and sessions. Families see them after a reviewer has checked the SLMC number.
--   * A family takes a number, sees the live line and when to leave home, and pays at the clinic.
--   * A number from any other hospital can be added by hand, so nothing here needs an agreement with a hospital.
--   * A checked carer can go along: an ordinary care request, linked to the visit.
--   * What the doctor said is written down once, with the patient's agreement, for the family.
-- Run after 20261228000000_care_v9_leaving.sql. Running it twice does no harm.
--
-- The app writes none of these tables itself, and reads none of them. Every change and every answer goes through a
-- function below, and the functions decide who may see what. Another patient's name never reaches a family.
-- Until this has run, the app hides everything about doctors.
-- The sample data in src/lib/demo-doctors.ts follows the same rules. Change both together.

do $$ begin
  if to_regprocedure('public.lotus_internal()') is null or to_regprocedure('public.check_leaving()') is null then
    raise exception 'Run 20261226000000_care_v8_security.sql first, then this file again.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 3 and 80),
  slmc_no text not null check (char_length(slmc_no) between 2 and 20),
  specialty text not null check (specialty in ('general', 'child', 'elders', 'heart', 'diabetes', 'women', 'eye', 'ent', 'skin', 'bones', 'teeth', 'mind', 'other')),
  languages text[] not null default '{}' check (languages <@ '{sinhala,tamil,english}'::text[]),
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'changes_requested', 'rejected', 'suspended')),
  review_note text check (char_length(review_note) <= 600),
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
-- Who checked it, and when it was last sent in.
alter table public.doctors add column if not exists checked_by uuid references public.profiles (id) on delete set null;
alter table public.doctors add column if not exists sent_at timestamptz not null default now();

create table if not exists public.doctor_places (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  address text not null default '' check (char_length(address) <= 300),
  district text not null check (char_length(district) <= 40),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  fee int check (fee between 0 and 100000),
  created_at timestamptz not null default now()
);
-- A clinic the doctor took off the list. The visits that were there keep it.
alter table public.doctor_places add column if not exists removed boolean not null default false;

create table if not exists public.doctor_sessions (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id) on delete cascade,
  place_id uuid not null references public.doctor_places (id) on delete cascade,
  starts_at timestamptz not null,
  minutes_each int not null default 10 check (minutes_each between 2 and 60),
  max_patients int not null default 20 check (max_patients between 1 and 100),
  status text not null default 'open' check (status in ('open', 'ended', 'cancelled')),
  late_minutes int not null default 0 check (late_minutes between 0 and 300),
  arrived_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.doctor_visits (
  id uuid primary key default gen_random_uuid(),
  -- Empty for somebody who walked in and was added at the clinic.
  owner_id uuid references public.profiles (id) on delete cascade,
  -- Empty for a number from another hospital; then the out_ columns say where.
  session_id uuid references public.doctor_sessions (id) on delete cascade,
  number int not null check (number between 1 and 300),
  status text not null default 'booked' check (status in ('booked', 'here', 'inside', 'seen', 'missed', 'cancelled')),
  patient_label text not null default '',
  patient_age int check (patient_age between 0 and 120),
  reason text not null default '' check (char_length(reason) <= 300),
  questions text not null default '' check (char_length(questions) <= 1000),
  travel_minutes int not null default 30 check (travel_minutes between 0 and 600),
  called_at timestamptz,
  seen_at timestamptz,
  request_id uuid references public.care_requests (id) on delete set null,
  consent_health_data boolean not null default false,
  out_doctor text check (char_length(out_doctor) <= 80),
  out_place text check (char_length(out_place) <= 120),
  out_district text,
  out_starts_at timestamptz,
  -- The number that is inside there now, told by whoever is in the waiting room.
  out_serving int check (out_serving between 1 and 300),
  out_serving_at timestamptz,
  out_first int,
  out_first_at timestamptz,
  created_at timestamptz not null default now(),
  check ((session_id is null) = (out_doctor is not null and out_place is not null and out_starts_at is not null)),
  check (owner_id is null or consent_health_data),
  check (session_id is not null or owner_id is not null),
  unique (session_id, number)
);
-- When they were told that it is nearly their turn.
alter table public.doctor_visits add column if not exists near_at timestamptz;
-- Somebody who walks in may stay without a name.
alter table public.doctor_visits drop constraint if exists doctor_visits_patient_label_check;
alter table public.doctor_visits add constraint doctor_visits_patient_label_check
  check (char_length(patient_label) <= 60 and (owner_id is null or patient_label <> ''));

create table if not exists public.doctor_notes (
  visit_id uuid primary key references public.doctor_visits (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  said text not null default '' check (char_length(said) <= 2000),
  medicines text not null default '' check (char_length(medicines) <= 1000),
  tests text not null default '' check (char_length(tests) <= 1000),
  next_on date,
  -- The patient agreed that this is written down for the family.
  patient_agreed boolean not null check (patient_agreed),
  updated_at timestamptz not null default now()
);

-- Two accounts can't both be the same doctor, however the number is typed.
drop index if exists public.doctors_slmc_idx;
create unique index if not exists doctors_slmc_key on public.doctors ((regexp_replace(upper(slmc_no), '[^0-9A-Z]', '', 'g'))) where status = 'approved';
create index if not exists doctors_checked_by_idx on public.doctors (checked_by);
create index if not exists doctor_places_doctor_idx on public.doctor_places (doctor_id);
-- One doctor starts at one place at a time. A cancelled session frees its time again.
alter table public.doctor_sessions drop constraint if exists doctor_sessions_place_id_starts_at_key;
create unique index if not exists doctor_sessions_start_key on public.doctor_sessions (doctor_id, starts_at) where status = 'open';
create index if not exists doctor_sessions_next_idx on public.doctor_sessions (doctor_id, status, starts_at);
create index if not exists doctor_sessions_place_idx on public.doctor_sessions (place_id);
create index if not exists doctor_visits_owner_idx on public.doctor_visits (owner_id, created_at desc);
create index if not exists doctor_visits_request_idx on public.doctor_visits (request_id);
create index if not exists doctor_notes_author_idx on public.doctor_notes (author_id);

-- ---------------------------------------------------------------------------
-- 2. Who may touch the tables: nobody
-- ---------------------------------------------------------------------------
alter table public.doctors enable row level security;
alter table public.doctor_places enable row level security;
alter table public.doctor_sessions enable row level security;
alter table public.doctor_visits enable row level security;
alter table public.doctor_notes enable row level security;

-- Older Supabase projects hand every new table to everyone; take that back first.
revoke all on public.doctors, public.doctor_places, public.doctor_sessions, public.doctor_visits, public.doctor_notes from public, anon, authenticated;
grant select, insert, update, delete on public.doctors, public.doctor_places, public.doctor_sessions, public.doctor_visits, public.doctor_notes to service_role;

-- The app asks for the ids of its own visits, only to find out that this file has run.
grant select (id) on public.doctor_visits to authenticated;
drop policy if exists "read own doctor visits" on public.doctor_visits;
create policy "read own doctor visits" on public.doctor_visits for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "read own doctor profile" on public.doctors;

-- Like requests and messages: no account can fill the lines of a clinic. Change the numbers in the Table editor.
insert into public.app_limits (what, per_minute, per_hour, per_day, at_once, note) values
  ('doctor_visits', null, 10, 30, null, 'Numbers taken or added by one family.'),
  ('doctor_places', null, 20, 40, null, 'Clinics added by one doctor.'),
  ('doctor_sessions', null, 120, 240, null, 'Sessions added by one doctor.')
on conflict (what) do nothing;
drop trigger if exists doctor_visits_limit on public.doctor_visits;
create trigger doctor_visits_limit before insert on public.doctor_visits
  for each row when (new.owner_id is not null) execute function public.enforce_limit('doctor_visits', 'owner_id');
drop trigger if exists doctor_places_limit on public.doctor_places;
create trigger doctor_places_limit before insert on public.doctor_places
  for each row execute function public.enforce_limit('doctor_places', 'doctor_id');
drop trigger if exists doctor_sessions_limit on public.doctor_sessions;
create trigger doctor_sessions_limit before insert on public.doctor_sessions
  for each row execute function public.enforce_limit('doctor_sessions', 'doctor_id');

-- Names these functions had in an earlier version of this file.
drop function if exists public.search_doctors(text, text, text, uuid);
drop function if exists public.add_doctor_place(text, text, text, double precision, double precision, int);
drop function if exists public.admin_doctors(uuid);
drop function if exists public.doctor_notify(uuid, text, text, text);

-- ---------------------------------------------------------------------------
-- 3. Helpers. Only the functions below call them
-- ---------------------------------------------------------------------------
-- The carer who goes along: chosen for the linked request, until a day after the visit.
create or replace function public.visit_carer(p_request uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select b.provider_id from bookings b
   where b.request_id = p_request and public.booking_is_current(b)
   order by b.created_at desc
   limit 1;
$$;

-- Still going on, or still to come. A session nobody closed is over 14 hours after it started.
create or replace function public.session_is_live(s public.doctor_sessions)
returns boolean
language sql
stable
set search_path = public
as $$
  select s.status = 'open' and s.starts_at > now() - interval '14 hours';
$$;

create or replace function public.place_json(p public.doctor_places)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address, 'district', p.district, 'lat', p.lat, 'lng', p.lng, 'fee', p.fee);
$$;

-- Tells the family, and the carer who goes along. It never names the doctor or the patient: it shows on a lock screen.
create or replace function public.doctor_notify(p_visit uuid, p_title text, p_body text)
returns void
language sql
security definer
set search_path = public
as $$
  select public.notify(x.who, 'doctor', p_title, p_body, '/visit/' || v.id)
    from doctor_visits v
    cross join lateral (values (v.owner_id), (public.visit_carer(v.request_id))) x(who)
    join profiles a on a.id = x.who
   where v.id = p_visit and v.owner_id is not null;
$$;

-- The line of a session as the holder of p_number sees it: how many, never who.
create or replace function public.doctor_queue(p_session uuid, p_number int)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'starts_at', s.starts_at, 'late_minutes', s.late_minutes, 'arrived_at', s.arrived_at, 'minutes_each', s.minutes_each,
    'ahead', count(v.id) filter (where v.number < p_number and v.status in ('booked', 'here', 'inside')),
    'called_at', max(v.called_at) filter (where v.status = 'inside'),
    'now_number', max(v.number) filter (where v.status = 'inside'),
    'seen', count(v.id) filter (where v.status = 'seen' and v.called_at is not null and v.seen_at is not null),
    'seen_minutes', coalesce(round(sum(extract(epoch from v.seen_at - v.called_at)) filter (where v.status = 'seen' and v.called_at is not null and v.seen_at is not null) / 60), 0)
  )
    from doctor_sessions s
    left join doctor_visits v on v.session_id = s.id
   where s.id = p_session
   group by s.id;
$$;

-- Everyone with three people or fewer before them hears it once, however the line got shorter.
create or replace function public.doctor_tell_near(p_session uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  for r in
    with line as (
      select v.id, v.status, row_number() over (order by v.number) - 1 as ahead
        from doctor_visits v
       where v.session_id = p_session and v.status in ('booked', 'here', 'inside')
    )
    update doctor_visits v set near_at = now()
      from line l
     where v.id = l.id and v.near_at is null and l.status <> 'inside' and l.ahead between 1 and 3
    returning v.id, l.ahead
  loop
    perform public.doctor_notify(r.id, 'Nearly your turn', case when r.ahead = 1 then 'One person is before you.' else r.ahead || ' people are before you.' end);
  end loop;
end;
$$;

-- A number that is given back or taken away. If nobody was chosen yet to go along, nobody is needed any more either:
-- the carers who offered are told by after_request_update().
create or replace function public.doctor_visit_off(p_visit uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_request uuid;
begin
  update doctor_visits set status = 'cancelled' where id = p_visit returning request_id into v_request;
  update care_requests set status = 'cancelled' where id = v_request and status = 'open';
end;
$$;

-- The doctor can't come: whoever is still in line is told and gets the number cancelled.
create or replace function public.doctor_session_off(p_session uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  -- First the session, then its numbers: the same order everywhere, so two changes never wait for each other.
  perform 1 from doctor_sessions where id = p_session for update;
  update doctor_visits set status = 'seen', seen_at = now() where session_id = p_session and status = 'inside';
  for r in select id from doctor_visits where session_id = p_session and status in ('booked', 'here', 'missed') order by number for update loop
    perform public.doctor_notify(r.id, 'The doctor can''t come', 'Your number is cancelled and nothing was charged. Open it to pick another time.');
    perform public.doctor_visit_off(r.id);
  end loop;
  update doctor_sessions set status = 'cancelled' where id = p_session;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. For families: find a doctor and take a number
-- ---------------------------------------------------------------------------
-- In the order of who can see somebody first. No ratings and no paid places: the Medical Council does not allow
-- doctors to be advertised as better than others.
create or replace function public.search_doctors(p_query text default null, p_specialty text default null, p_district text default null, p_id uuid default null, p_limit int default 100)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.next_at nulls last, x.full_name), '[]'::jsonb) from (
    select d.id, d.full_name, d.specialty, d.languages, d.slmc_no, d.checked_at,
           (select coalesce(jsonb_agg(public.place_json(p) order by p.created_at), '[]'::jsonb)
              from doctor_places p where p.doctor_id = d.id and not p.removed) as places,
           (select min(s.starts_at) from doctor_sessions s
             where s.doctor_id = d.id and s.status = 'open' and s.starts_at > now() - interval '3 hours'
               and (select count(*) from doctor_visits v where v.session_id = s.id and v.status <> 'cancelled') < s.max_patients) as next_at
      from doctors d
     where (select auth.uid()) is not null and d.status = 'approved'
       and (p_id is null or d.id = p_id)
       and (p_specialty is null or d.specialty = p_specialty)
       and (p_district is null or exists (select 1 from doctor_places p where p.doctor_id = d.id and not p.removed and p.district = p_district))
       and (coalesce(trim(p_query), '') = ''
            or position(lower(trim(p_query)) in lower(d.full_name)) > 0
            or exists (select 1 from doctor_places p
                        where p.doctor_id = d.id and not p.removed and position(lower(trim(p_query)) in lower(p.name || ' ' || p.address)) > 0))
     order by next_at nulls last, d.full_name
     limit least(greatest(coalesce(p_limit, 100), 1), 100)
  ) x;
$$;

create or replace function public.open_doctor_sessions(p_doctor uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x.j order by x.starts_at), '[]'::jsonb) from (
    select s.starts_at, jsonb_build_object(
             'id', s.id, 'doctor_id', d.id, 'doctor_name', d.full_name, 'specialty', d.specialty, 'place', public.place_json(p),
             'number', n.number, 'left', greatest(0, s.max_patients - n.taken), 'queue', public.doctor_queue(s.id, n.number)) as j
      from doctor_sessions s
      join doctors d on d.id = s.doctor_id and d.status = 'approved'
      join doctor_places p on p.id = s.place_id
      cross join lateral (
        select coalesce(max(v.number), 0) + 1 as number, count(*) filter (where v.status <> 'cancelled') as taken
          from doctor_visits v where v.session_id = s.id) n
     where (select auth.uid()) is not null and s.doctor_id = p_doctor and s.status = 'open' and s.starts_at > now() - interval '3 hours'
     order by s.starts_at
     limit 60
  ) x;
$$;

create or replace function public.book_doctor(p_session uuid, p_patient text, p_age int, p_reason text, p_travel int, p_consent boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  s doctor_sessions;
  v_number int;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if not coalesce(p_consent, false) then raise exception 'Tick the box to share these details with the clinic.'; end if;
  if coalesce(trim(p_patient), '') = '' then raise exception 'Add who is seeing the doctor.'; end if;
  -- One after the other, so two people never get the same number.
  select * into s from doctor_sessions where id = p_session for update;
  if s.id is null or s.status <> 'open' or s.starts_at < now() - interval '3 hours'
     or not exists (select 1 from doctors d where d.id = s.doctor_id and d.status = 'approved') then
    raise exception 'This session is closed. Pick another time.';
  end if;
  select coalesce(max(number), 0) + 1 into v_number from doctor_visits where session_id = s.id;
  if v_number > 300 or (select count(*) from doctor_visits v where v.session_id = s.id and v.status <> 'cancelled') >= s.max_patients then
    raise exception 'All numbers for this session are taken. Pick another time.';
  end if;
  -- Numbers cost nothing, so nobody may collect them.
  if (select count(*) from doctor_visits v where v.session_id = s.id and v.owner_id = auth.uid() and v.status in ('booked', 'here', 'inside')) >= 3 then
    raise exception 'You already have 3 numbers for this session.';
  end if;
  insert into doctor_visits (owner_id, session_id, number, patient_label, patient_age, reason, travel_minutes, consent_health_data)
  values (auth.uid(), s.id, v_number, trim(p_patient), p_age, coalesce(trim(p_reason), ''), coalesce(p_travel, 30), true)
  returning id into v_id;
  return v_id;
end;
$$;

-- A number from a hospital or clinic that is not on Lotus Link.
create or replace function public.add_doctor_number(p_doctor text, p_place text, p_district text, p_starts_at timestamptz, p_number int, p_patient text, p_age int, p_travel int, p_consent boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if not coalesce(p_consent, false) then raise exception 'Tick the box to keep these details in Lotus Link.'; end if;
  if coalesce(trim(p_patient), '') = '' then raise exception 'Add who is seeing the doctor.'; end if;
  if coalesce(trim(p_doctor), '') = '' or coalesce(trim(p_place), '') = '' then raise exception 'Add the doctor and the hospital.'; end if;
  if p_number is null or p_number not between 1 and 300 then raise exception 'Check the number.'; end if;
  if p_starts_at is null or p_starts_at < now() - interval '12 hours' then raise exception 'That time has passed. Pick a later time.'; end if;
  if p_starts_at > now() + interval '400 days' then
    raise exception 'Check the date. A visit starts today or on a later day, at most a year from now.';
  end if;
  insert into doctor_visits (owner_id, number, patient_label, patient_age, travel_minutes, consent_health_data, out_doctor, out_place, out_district, out_starts_at)
  values (auth.uid(), p_number, trim(p_patient), p_age, coalesce(p_travel, 30), true, trim(p_doctor), trim(p_place), left(p_district, 40), p_starts_at)
  returning id into v_id;
  return v_id;
end;
$$;

-- My visits, or one visit. One visit also opens for the carer who goes along, without what it is about.
create or replace function public.my_doctor_visits(p_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x.j order by x.starts_at desc), '[]'::jsonb) from (
    select coalesce(s.starts_at, v.out_starts_at) as starts_at,
           jsonb_build_object(
             'id', v.id, 'role', case when v.owner_id = auth.uid() then 'family' else 'carer' end,
             'outside', v.session_id is null, 'status', v.status, 'number', v.number,
             'doctor_id', d.id, 'doctor_name', coalesce(d.full_name, v.out_doctor), 'specialty', d.specialty,
             'place', case when p.id is not null then public.place_json(p)
                           else jsonb_build_object('id', null, 'name', v.out_place, 'address', '', 'district', v.out_district, 'lat', null, 'lng', null, 'fee', null) end,
             'session_id', v.session_id, 'session_status', coalesce(s.status, 'open'),
             'queue', case when s.id is not null then public.doctor_queue(s.id, v.number) else jsonb_build_object(
                'starts_at', v.out_starts_at, 'late_minutes', 0, 'arrived_at', v.out_first_at, 'minutes_each', 8,
                'ahead', greatest(0, v.number - coalesce(v.out_serving, 1)), 'called_at', v.out_serving_at, 'now_number', v.out_serving,
                'seen', coalesce(v.out_serving - v.out_first, 0),
                'seen_minutes', coalesce(round(extract(epoch from v.out_serving_at - v.out_first_at) / 60), 0)) end,
             'patient_label', v.patient_label, 'patient_age', v.patient_age,
             'reason', case when v.owner_id = auth.uid() then v.reason else '' end,
             'questions', v.questions, 'travel_minutes', v.travel_minutes, 'seen_at', v.seen_at, 'created_at', v.created_at,
             'escort', (select jsonb_build_object(
                                 'request_id', r.id, 'request_status', r.status,
                                 'offers', (select count(*) from request_responses rr where rr.request_id = r.id and rr.status = 'interested'),
                                 'booking_id', b.id, 'booking_status', b.status, 'carer_name', c.full_name, 'carer_avatar', c.avatar_url)
                          from care_requests r
                          left join lateral (select * from bookings b1 where b1.request_id = r.id order by b1.created_at desc limit 1) b on true
                          left join profiles c on c.id = b.provider_id
                         where r.id = v.request_id),
             'note', (select jsonb_build_object('said', n.said, 'medicines', n.medicines, 'tests', n.tests, 'next_on', n.next_on,
                                                'by', coalesce(public.first_name(n.author_id), ''), 'mine', coalesce(n.author_id = auth.uid(), false), 'updated_at', n.updated_at)
                        from doctor_notes n where n.visit_id = v.id)
           ) as j
      from doctor_visits v
      left join doctor_sessions s on s.id = v.session_id
      left join doctors d on d.id = s.doctor_id
      left join doctor_places p on p.id = s.place_id
     where case when auth.uid() is null then false
                when p_id is null then v.owner_id = auth.uid()
                else v.id = p_id and (v.owner_id = auth.uid() or public.visit_carer(v.request_id) = auth.uid()) end
     order by coalesce(s.starts_at, v.out_starts_at) desc
     limit 100
  ) x;
$$;

create or replace function public.update_doctor_visit(p_visit uuid, p_action text, p_value text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v doctor_visits;
  s doctor_sessions;
  v_family boolean;
  n int;
begin
  select * into v from doctor_visits where id = p_visit;
  v_family := coalesce(v.owner_id = auth.uid(), false);
  if v.id is null or not (v_family or coalesce(public.visit_carer(v.request_id) = auth.uid(), false)) then
    raise exception 'Doctor visit not found.';
  end if;
  -- Giving a number back moves the line, so it waits its turn behind whatever the counter is doing.
  if p_action = 'cancel' then perform 1 from doctor_sessions where id = v.session_id for update; end if;
  select * into v from doctor_visits where id = p_visit for update;

  if p_action = 'questions' and v_family then
    update doctor_visits set questions = left(coalesce(trim(p_value), ''), 1000) where id = v.id;
    return;
  end if;
  if p_action = 'link' and v_family then
    if not exists (select 1 from care_requests r where r.id = p_value::uuid and r.seeker_id = auth.uid()) then raise exception 'Request not found.'; end if;
    update doctor_visits set request_id = p_value::uuid where id = v.id;
    return;
  end if;
  if v.status not in ('booked', 'here', 'missed', 'inside') then raise exception 'This visit is already over.'; end if;
  select * into s from doctor_sessions where id = v.session_id;

  if p_action = 'travel' and v_family then
    update doctor_visits set travel_minutes = p_value::int where id = v.id;
  elsif p_action = 'cancel' and v_family and v.status <> 'inside' then
    perform public.doctor_visit_off(v.id);
    -- Whoever was already chosen to go along is not cancelled with it: the family decides that in the booking.
    perform public.notify(public.visit_carer(v.request_id), 'doctor', 'The doctor visit is cancelled', 'Ask the family if they still need you.', '/visit/' || v.id);
    if s.arrived_at is not null and public.session_is_live(s) then perform public.doctor_tell_near(s.id); end if;
  elsif p_action = 'here' and v.status = 'booked' then
    update doctor_visits set status = 'here' where id = v.id;
  elsif p_action = 'serving' and v.session_id is null then
    -- Whoever is in the waiting room says which number is inside.
    if coalesce(p_value, '') !~ '^[0-9]{1,3}$' or p_value::int not between 1 and 300 then raise exception 'Check the number.'; end if;
    n := p_value::int;
    update doctor_visits
       set out_serving = n, out_serving_at = now(),
           out_first = case when out_first is null or n < out_first then n else out_first end,
           out_first_at = case when out_first is null or n < out_first then now() else out_first_at end
     where id = v.id;
    -- The family at home hears it when the carer is the one who looked.
    if not v_family and v.number - n between 1 and 3 then
      perform public.notify(v.owner_id, 'doctor', 'Nearly your turn', 'Number ' || n || ' is inside now.', '/visit/' || v.id);
    end if;
  elsif p_action = 'seen' and v_family and (s.id is null or not public.session_is_live(s)) then
    -- With a live line the clinic says so. Afterwards, and for other hospitals, the family does.
    update doctor_visits set status = 'seen', seen_at = now() where id = v.id;
  else
    raise exception 'That can''t be changed now.';
  end if;
end;
$$;

-- What the doctor said, written by the family or by the carer who was there.
create or replace function public.save_doctor_note(p_visit uuid, p_said text, p_medicines text, p_tests text, p_next_on date, p_agreed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v doctor_visits;
begin
  select * into v from doctor_visits where id = p_visit;
  if v.id is null or not (coalesce(v.owner_id = auth.uid(), false) or coalesce(public.visit_carer(v.request_id) = auth.uid(), false)) then
    raise exception 'Doctor visit not found.';
  end if;
  if v.status in ('cancelled', 'booked') then raise exception 'You can write this down once the visit has started.'; end if;
  if not coalesce(p_agreed, false) then raise exception 'Ask the patient first, then tick the box.'; end if;
  if coalesce(trim(p_said), '') = '' and coalesce(trim(p_medicines), '') = '' and coalesce(trim(p_tests), '') = '' and p_next_on is null then
    raise exception 'Write something the doctor said.';
  end if;
  insert into doctor_notes (visit_id, author_id, said, medicines, tests, next_on, patient_agreed)
  values (v.id, auth.uid(), coalesce(trim(p_said), ''), coalesce(trim(p_medicines), ''), coalesce(trim(p_tests), ''), p_next_on, true)
  on conflict (visit_id) do update
    set author_id = excluded.author_id, said = excluded.said, medicines = excluded.medicines, tests = excluded.tests, next_on = excluded.next_on, updated_at = now();
  if v.owner_id <> auth.uid() then
    perform public.notify_once(v.owner_id, 'doctor', 'What the doctor said', 'The notes from the visit are ready to read.', '/visit/' || v.id);
  end if;
end;
$$;

-- The doctor visit behind a care booking, for its family and its carer.
create or replace function public.visit_of_request(p_request uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select v.id from doctor_visits v
   where v.request_id = p_request and (v.owner_id = auth.uid() or public.visit_carer(p_request) = auth.uid())
   order by v.created_at desc
   limit 1;
$$;

-- ---------------------------------------------------------------------------
-- 5. For doctors: list a clinic and run the line
-- ---------------------------------------------------------------------------
create or replace function public.apply_as_doctor(p_name text, p_slmc text, p_specialty text, p_languages text[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare d doctors; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  select * into d from doctors where owner_id = auth.uid() for update;
  if d.status in ('approved', 'suspended', 'rejected') then raise exception 'Your details were already checked. Write to us from Help to change them.'; end if;
  insert into doctors (owner_id, full_name, slmc_no, specialty, languages)
  values (auth.uid(), trim(p_name), trim(p_slmc), p_specialty, coalesce(p_languages, '{}'))
  on conflict (owner_id) do update
    set full_name = excluded.full_name, slmc_no = excluded.slmc_no, specialty = excluded.specialty, languages = excluded.languages,
        status = 'submitted', review_note = null, sent_at = case when doctors.status = 'submitted' then doctors.sent_at else now() end
  returning id into v_id;
  -- Once for each time it is sent in, not for every correction while it waits.
  if d.id is null or d.status <> 'submitted' then
    perform public.notify(a.id, 'review', 'New doctor to check', 'Look up the SLMC number before you approve.', '/admin/doctor/' || v_id)
       from profiles a where a.is_admin and a.id <> auth.uid();
  end if;
  return v_id;
end;
$$;

-- A new clinic, or changes to one that is there.
create or replace function public.save_doctor_place(p_id uuid, p_name text, p_address text, p_district text, p_lat double precision, p_lng double precision, p_fee int)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_doctor uuid; v_id uuid;
begin
  select id into v_doctor from doctors where owner_id = auth.uid() for update;
  if v_doctor is null then raise exception 'Add your doctor details first.'; end if;
  if char_length(coalesce(trim(p_name), '')) < 2 or coalesce(trim(p_address), '') = '' or coalesce(trim(p_district), '') = '' then
    raise exception 'Add the name, the address and the district of the clinic.';
  end if;
  if p_id is not null then
    update doctor_places set name = trim(p_name), address = trim(p_address), district = p_district, lat = p_lat, lng = p_lng, fee = p_fee
     where id = p_id and doctor_id = v_doctor and not removed returning id into v_id;
    if v_id is null then raise exception 'Clinic not found.'; end if;
    return v_id;
  end if;
  if (select count(*) from doctor_places where doctor_id = v_doctor and not removed) >= 10 then raise exception 'You can list up to 10 places.'; end if;
  insert into doctor_places (doctor_id, name, address, district, lat, lng, fee)
  values (v_doctor, trim(p_name), trim(p_address), p_district, p_lat, p_lng, p_fee) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.remove_doctor_place(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_place uuid;
begin
  select p.id into v_place from doctor_places p join doctors d on d.id = p.doctor_id
   where p.id = p_id and d.owner_id = auth.uid() and not p.removed for update of p;
  if v_place is null then raise exception 'Clinic not found.'; end if;
  if exists (select 1 from doctor_sessions s where s.place_id = v_place and public.session_is_live(s)) then
    raise exception 'Cancel the sessions at this clinic first.';
  end if;
  update doctor_places set removed = true where id = v_place;
end;
$$;

-- One session, or the same one every week for up to 8 weeks. Returns how many were added.
create or replace function public.add_doctor_sessions(p_place uuid, p_starts_at timestamptz, p_minutes int, p_max int, p_weeks int default 1)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare v_doctor uuid; n int;
begin
  -- The lock keeps a clinic from being removed at the same moment.
  select d.id into v_doctor from doctors d join doctor_places p on p.doctor_id = d.id
   where d.owner_id = auth.uid() and d.status = 'approved' and p.id = p_place and not p.removed for update of p;
  if v_doctor is null then raise exception 'You can add sessions once your details are checked.'; end if;
  if p_starts_at is null or p_starts_at < now() then raise exception 'That time has passed. Pick a later time.'; end if;
  if p_starts_at > now() + interval '400 days' then
    raise exception 'Check the date. A visit starts today or on a later day, at most a year from now.';
  end if;
  insert into doctor_sessions (doctor_id, place_id, starts_at, minutes_each, max_patients)
  select v_doctor, p_place, p_starts_at + make_interval(weeks => w), p_minutes, p_max
    from generate_series(0, least(greatest(coalesce(p_weeks, 1), 1), 8) - 1) w
  on conflict (doctor_id, starts_at) where status = 'open' do nothing;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'You already have a session at that time.'; end if;
  return n;
end;
$$;

create or replace function public.my_desk()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'doctor', (select jsonb_build_object('id', d.id, 'full_name', d.full_name, 'slmc_no', d.slmc_no, 'specialty', d.specialty, 'languages', d.languages,
                                         'status', d.status, 'review_note', d.review_note)
                 from doctors d where d.owner_id = auth.uid()),
    'places', (select coalesce(jsonb_agg(public.place_json(p) order by p.created_at), '[]'::jsonb)
                 from doctor_places p join doctors d on d.id = p.doctor_id where d.owner_id = auth.uid() and not p.removed),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object(
                          'id', s.id, 'starts_at', s.starts_at, 'place_name', p.name, 'status', s.status, 'arrived_at', s.arrived_at, 'max_patients', s.max_patients,
                          'taken', (select count(*) from doctor_visits v where v.session_id = s.id and v.status <> 'cancelled'),
                          'waiting', (select count(*) from doctor_visits v where v.session_id = s.id and v.status in ('booked', 'here', 'inside'))) order by s.starts_at), '[]'::jsonb)
                   from doctor_sessions s join doctors d on d.id = s.doctor_id join doctor_places p on p.id = s.place_id
                  where d.owner_id = auth.uid() and public.session_is_live(s)));
$$;

-- The people of one session, for the clinic's own counter. Two days later nobody there needs the names any more.
create or replace function public.desk_queue(p_session uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare s doctor_sessions;
begin
  select x.* into s from doctor_sessions x join doctors d on d.id = x.doctor_id
   where x.id = p_session and d.owner_id = auth.uid() and d.status = 'approved' and x.starts_at > now() - interval '2 days';
  if s.id is null then raise exception 'Session not found.'; end if;
  return jsonb_build_object(
    'id', s.id, 'status', s.status, 'max_patients', s.max_patients,
    'place_name', (select name from doctor_places where id = s.place_id),
    'queue', public.doctor_queue(s.id, 1000),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
                        'id', v.id, 'number', v.number, 'status', v.status, 'patient_label', v.patient_label, 'patient_age', v.patient_age,
                        'reason', v.reason, 'walk_in', v.owner_id is null) order by v.number), '[]'::jsonb)
                 from doctor_visits v where v.session_id = s.id and v.status <> 'cancelled'));
end;
$$;

create or replace function public.desk_action(p_session uuid, p_action text, p_visit uuid default null, p_value text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s doctor_sessions;
  v_first uuid;
  v_number int;
  r record;
begin
  -- One action after the other: two people at the counter can't move the line at the same moment.
  select x.* into s from doctor_sessions x join doctors d on d.id = x.doctor_id
   where x.id = p_session and d.owner_id = auth.uid() and d.status = 'approved' for update of x;
  if s.id is null then raise exception 'Session not found.'; end if;
  if s.status <> 'open' then raise exception 'This session is over.'; end if;

  if p_action = 'arrived' then
    if s.arrived_at is not null then return; end if;
    update doctor_sessions set arrived_at = now() where id = s.id;
    for r in select id, number from doctor_visits where session_id = s.id and status in ('booked', 'here') loop
      perform public.doctor_notify(r.id, 'The doctor is here', 'Your number is ' || r.number || '. Open it to see when to leave.');
    end loop;

  elsif p_action = 'late' then
    if s.arrived_at is not null then raise exception 'The doctor is already here.'; end if;
    if coalesce(p_value, '') !~ '^[0-9]{1,3}$' or p_value::int > 240 then raise exception 'Check the number.'; end if;
    if p_value::int = s.late_minutes then return; end if;
    update doctor_sessions set late_minutes = p_value::int where id = s.id;
    for r in select id from doctor_visits where session_id = s.id and status in ('booked', 'here') loop
      if p_value::int = 0 then
        perform public.doctor_notify(r.id, 'The doctor is on time again', 'Open it to see your new time.');
      else
        perform public.doctor_notify(r.id, 'The doctor is running late', 'About ' || p_value::int || ' minutes behind. Open it to see your new time.');
      end if;
    end loop;

  elsif p_action = 'next' then
    if s.arrived_at is null then raise exception 'Tap "The doctor is here" first.'; end if;
    -- The person on the button comes along with the tap. If somebody else moved the line on already, nobody is skipped.
    select id, number into v_first, v_number from doctor_visits where session_id = s.id and status in ('booked', 'here') order by number limit 1;
    if v_first is distinct from p_visit then raise exception 'The line has moved on. Look who is next.'; end if;
    update doctor_visits set status = 'seen', seen_at = now() where session_id = s.id and status = 'inside';
    if v_first is null then return; end if;
    update doctor_visits set status = 'inside', called_at = now() where id = v_first and status in ('booked', 'here');
    -- They gave the number back in this very moment.
    if not found then raise exception 'The line has moved on. Look who is next.'; end if;
    perform public.doctor_notify(v_first, 'It is your turn', 'Go in now. Your number is ' || v_number || '.');
    perform public.doctor_tell_near(s.id);

  elsif p_action = 'missed' then
    update doctor_visits set status = 'missed', called_at = null where id = p_visit and session_id = s.id and status in ('booked', 'here', 'inside');
    if not found then raise exception 'This person is not in the line any more.'; end if;
    perform public.doctor_notify(p_visit, 'Your number was called', 'If you are there, tell the clinic. They can put you back in line.');
    if s.arrived_at is not null then perform public.doctor_tell_near(s.id); end if;

  elsif p_action = 'back' then
    update doctor_visits set status = 'here' where id = p_visit and session_id = s.id and status = 'missed';
    if not found then raise exception 'This person is not in the line any more.'; end if;

  elsif p_action = 'here' then
    update doctor_visits set status = 'here' where id = p_visit and session_id = s.id and status = 'booked';

  elsif p_action = 'walk_in' then
    select coalesce(max(number), 0) + 1 into v_number from doctor_visits where session_id = s.id;
    if v_number > 300 then raise exception 'All numbers for this session are taken. Pick another time.'; end if;
    insert into doctor_visits (session_id, number, patient_label, status) values (s.id, v_number, left(trim(coalesce(p_value, '')), 60), 'here');

  elsif p_action = 'end' then
    update doctor_visits set status = 'seen', seen_at = now() where session_id = s.id and status = 'inside';
    for r in update doctor_visits set status = 'missed' where session_id = s.id and status in ('booked', 'here') returning id loop
      perform public.doctor_notify(r.id, 'The clinic has finished', 'Your number was not called. Open it to pick another time.');
    end loop;
    update doctor_sessions set status = 'ended' where id = s.id;
    -- People without an account who walked in some days ago: the names are not needed any more.
    update doctor_visits v set patient_label = '' from doctor_sessions x
     where x.id = v.session_id and x.doctor_id = s.doctor_id and x.starts_at < now() - interval '2 days' and v.owner_id is null and v.patient_label <> '';

  elsif p_action = 'cancel' then
    -- Once somebody was seen, the session ends; it isn't cancelled.
    if exists (select 1 from doctor_visits where session_id = s.id and status in ('inside', 'seen')) then raise exception 'That can''t be changed now.'; end if;
    perform public.doctor_session_off(s.id);

  else
    raise exception 'That can''t be changed now.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Leaving Lotus Link
-- ---------------------------------------------------------------------------
-- As before for carers. A doctor who was stopped can't delete the account to start again, and nobody leaves people in line.
create or replace function public.check_leaving()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if exists (select 1 from bookings where (seeker_id = auth.uid() or provider_id = auth.uid()) and status in ('confirmed', 'in_progress')) then
    raise exception 'You still have a booking. Finish it or cancel it first, so the other person is told.';
  end if;
  if exists (select 1 from doctors d join doctor_sessions s on s.doctor_id = d.id join doctor_visits v on v.session_id = s.id
              where d.owner_id = auth.uid() and public.session_is_live(s) and v.status in ('booked', 'here', 'inside') and v.owner_id <> auth.uid()) then
    raise exception 'People still have a number at your clinic. End or cancel those sessions first, so they are told.';
  end if;
  if exists (select 1 from providers where id = auth.uid() and (status = 'suspended' or (status = 'under_review' and approved_at is not null)))
     or exists (select 1 from doctors where owner_id = auth.uid() and status = 'suspended')
     or exists (select 1 from reports where reported_id = auth.uid() and not resolved) then
    raise exception 'Our team is checking this account, so it cannot be deleted from the app right now. Write to support and we will help you.';
  end if;
end;
$$;

-- A doctor's account is gone, from the app or from the dashboard. The families keep their visits and what the doctor
-- said, as they do for any hospital that is not on Lotus Link. Whoever was still in line is told.
create or replace function public.before_doctor_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  -- Walk-ins, numbers the doctor took, and families who are deleted in the same moment: nobody is left to keep them for.
  delete from doctor_visits v using doctor_sessions s
   where v.session_id = s.id and s.doctor_id = old.id
     and (v.owner_id is null or v.owner_id = old.owner_id or not exists (select 1 from profiles f where f.id = v.owner_id));
  for r in select s.id from doctor_sessions s where s.doctor_id = old.id and public.session_is_live(s) loop
    perform public.doctor_session_off(r.id);
  end loop;
  update doctor_visits v
     set session_id = null, out_doctor = old.full_name, out_place = p.name, out_district = p.district, out_starts_at = s.starts_at,
         status = case when v.status in ('booked', 'here', 'inside') then 'missed' else v.status end
    from doctor_sessions s join doctor_places p on p.id = s.place_id
   where v.session_id = s.id and s.doctor_id = old.id;
  return old;
end;
$$;
drop trigger if exists doctors_before_delete on public.doctors;
create trigger doctors_before_delete before delete on public.doctors for each row execute function public.before_doctor_delete();

-- ---------------------------------------------------------------------------
-- 7. For reviewers
-- ---------------------------------------------------------------------------
-- Who waits, the longest wait first; one doctor; or everybody with who waits on top.
create or replace function public.admin_doctors(p_id uuid default null, p_all boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only reviewers can do this.'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', d.id, 'full_name', d.full_name, 'slmc_no', d.slmc_no, 'specialty', d.specialty, 'languages', d.languages, 'status', d.status,
             'review_note', d.review_note, 'checked_at', d.checked_at, 'sent_at', d.sent_at, 'account_name', a.full_name, 'account_phone', a.phone,
             'places', (select coalesce(jsonb_agg(public.place_json(p) order by p.created_at), '[]'::jsonb) from doctor_places p where p.doctor_id = d.id and not p.removed)
           ) order by d.status = 'submitted' desc, d.sent_at), '[]'::jsonb)
      from doctors d join profiles a on a.id = d.owner_id
     where case when p_id is not null then d.id = p_id else coalesce(p_all, false) or d.status = 'submitted' end);
end;
$$;

create or replace function public.admin_review_doctor(p_doctor uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare d doctors; r record; v_note text := nullif(trim(p_note), '');
begin
  if not public.is_admin() then raise exception 'Only reviewers can do this.'; end if;
  if p_decision not in ('approved', 'changes_requested', 'rejected', 'suspended') then raise exception 'Not a review decision: %', p_decision; end if;
  select * into d from doctors where id = p_doctor for update;
  if d.id is null then raise exception 'Not found.'; end if;
  if d.owner_id = auth.uid() then raise exception 'You cannot review your own application. Ask another reviewer.'; end if;
  if p_decision <> 'approved' and v_note is null then raise exception 'Please add a note for the applicant.'; end if;
  if p_decision = 'approved' and exists (
       select 1 from doctors x where x.id <> d.id and x.status = 'approved'
          and regexp_replace(upper(x.slmc_no), '[^0-9A-Z]', '', 'g') = regexp_replace(upper(d.slmc_no), '[^0-9A-Z]', '', 'g')) then
    raise exception 'Another approved doctor already uses this SLMC number.';
  end if;
  update doctors
     set status = p_decision, review_note = left(v_note, 600), checked_by = auth.uid(),
         checked_at = case when p_decision = 'approved' then now() else checked_at end
   where id = d.id;
  if p_decision = 'approved' then
    perform public.notify(d.owner_id, 'doctor', 'Your clinic can open', 'Your SLMC number is checked. Add your first session.', '/desk');
  else
    perform public.notify(d.owner_id, 'doctor', 'About your doctor details', v_note, '/desk');
    -- Nobody should travel to a doctor who is off the list.
    for r in select s.id from doctor_sessions s where s.doctor_id = d.id and public.session_is_live(s) loop
      perform public.doctor_session_off(r.id);
    end loop;
  end if;
end;
$$;

create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only reviewers can do this.'; end if;
  return jsonb_build_object(
    'to_review', (select count(*) from providers where status in ('submitted', 'under_review')),
    'approved', (select count(*) from providers where status = 'approved'),
    'open_requests', (select count(*) from care_requests where status = 'open' and expires_at > now()),
    'active_bookings', (select count(*) from bookings where status in ('confirmed', 'in_progress')),
    'completed_bookings', (select count(*) from bookings where status = 'completed'),
    'open_reports', (select count(*) from reports where not resolved),
    'doctors_to_review', (select count(*) from doctors where status = 'submitted')
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Who may call what
-- ---------------------------------------------------------------------------
-- Signed-in people call the app's functions, nobody else does, and the helpers stay inside the database.
-- Only the functions of this file are named here, so nothing that another module keeps in this database is closed by it.
revoke execute on function
  public.search_doctors(text, text, text, uuid, int), public.open_doctor_sessions(uuid), public.book_doctor(uuid, text, int, text, int, boolean),
  public.add_doctor_number(text, text, text, timestamptz, int, text, int, int, boolean), public.my_doctor_visits(uuid), public.update_doctor_visit(uuid, text, text),
  public.save_doctor_note(uuid, text, text, text, date, boolean), public.visit_of_request(uuid), public.apply_as_doctor(text, text, text, text[]),
  public.save_doctor_place(uuid, text, text, text, double precision, double precision, int), public.remove_doctor_place(uuid),
  public.add_doctor_sessions(uuid, timestamptz, int, int, int), public.my_desk(), public.desk_queue(uuid), public.desk_action(uuid, text, uuid, text),
  public.admin_doctors(uuid, boolean), public.admin_review_doctor(uuid, text, text), public.admin_stats()
  from public, anon;
grant execute on function
  public.search_doctors(text, text, text, uuid, int), public.open_doctor_sessions(uuid), public.book_doctor(uuid, text, int, text, int, boolean),
  public.add_doctor_number(text, text, text, timestamptz, int, text, int, int, boolean), public.my_doctor_visits(uuid), public.update_doctor_visit(uuid, text, text),
  public.save_doctor_note(uuid, text, text, text, date, boolean), public.visit_of_request(uuid), public.apply_as_doctor(text, text, text, text[]),
  public.save_doctor_place(uuid, text, text, text, double precision, double precision, int), public.remove_doctor_place(uuid),
  public.add_doctor_sessions(uuid, timestamptz, int, int, int), public.my_desk(), public.desk_queue(uuid), public.desk_action(uuid, text, uuid, text),
  public.admin_doctors(uuid, boolean), public.admin_review_doctor(uuid, text, text), public.admin_stats()
  to authenticated, service_role;
revoke execute on function
  public.visit_carer(uuid), public.session_is_live(public.doctor_sessions), public.place_json(public.doctor_places), public.doctor_notify(uuid, text, text),
  public.doctor_queue(uuid, int), public.doctor_tell_near(uuid), public.doctor_visit_off(uuid), public.doctor_session_off(uuid), public.before_doctor_delete(),
  public.check_leaving()
  from public, anon, authenticated;
grant execute on function
  public.visit_carer(uuid), public.session_is_live(public.doctor_sessions), public.place_json(public.doctor_places), public.doctor_notify(uuid, text, text),
  public.doctor_queue(uuid, int), public.doctor_tell_near(uuid), public.doctor_visit_off(uuid), public.doctor_session_off(uuid), public.before_doctor_delete(),
  public.check_leaving()
  to service_role;
