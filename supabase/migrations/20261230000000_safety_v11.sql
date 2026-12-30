-- Lotus Link v11: what the app stores ask of every app where people write to each other.
--   * Block a person. They can't write to you, see your requests, find you or be found by you. A visit that was still to
--     come is cancelled and they are told that, not that they were blocked.
--   * Words that don't belong here. Text with one of them is not saved. The list is a table you can change.
--   * Report a profile without having had a visit. It goes to the reviewers and pauses nobody: only a report about a
--     visit does that, because anybody can open a profile.
--   * A test group. The stores want to try every side of the app before each version goes out, and so do we. People in the
--     group only ever meet each other: no real carer gets an alert from them, and no family finds them.
-- Run after 20261229000000_doctor_visits_v10.sql. Running it twice does no harm.

do $$ begin
  if to_regclass('public.doctor_visits') is null then
    raise exception 'Run 20261229000000_doctor_visits_v10.sql first, then this file again.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Blocked people
-- ---------------------------------------------------------------------------
create table if not exists public.blocked_people (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  -- What they were called at that moment, so the list stays readable.
  label text not null default '' check (char_length(label) <= 120),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists blocked_people_blocked_idx on public.blocked_people (blocked_id);
alter table public.blocked_people enable row level security;
revoke all on public.blocked_people from public, anon, authenticated;
grant select, insert, update, delete on public.blocked_people to service_role;

-- The test group. Nobody can read or change this from the app: put somebody in or take them out in the SQL editor (README,
-- "Test accounts"). It is kept beside the profiles, because people may change their own profile.
create table if not exists public.test_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.test_accounts enable row level security;
revoke all on public.test_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.test_accounts to service_role;

-- One of the two is in the test group and the other is not.
create or replace function public.is_apart(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from test_accounts t where t.user_id = a) <> exists (select 1 from test_accounts t where t.user_id = b);
$$;

-- Either of the two blocked the other, or only one of them is in the test group. People can only ask it about themselves.
create or replace function public.are_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (auth.uid() is null or auth.uid() in (a, b)) and a is not null and b is not null
     and (exists (select 1 from blocked_people x where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a))
          or public.is_apart(a, b));
$$;

-- The short name of somebody this person has met here, or whose profile everybody can open. Empty for anyone else, so
-- nobody learns a name from an id.
create or replace function public.met_as(p_person uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select split_part(o.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(o.full_name, ' ', 2), ''), 1) || '.', '')
    from profiles o
   where o.id = p_person
     and (exists (select 1 from providers p where p.id = o.id and p.status = 'approved')
          or exists (select 1 from bookings b where (b.seeker_id = auth.uid() and b.provider_id = o.id) or (b.provider_id = auth.uid() and b.seeker_id = o.id))
          or exists (select 1 from request_responses rr join care_requests r on r.id = rr.request_id
                      where (r.seeker_id = auth.uid() and rr.provider_id = o.id) or (rr.provider_id = auth.uid() and r.seeker_id = o.id)));
$$;

-- Writes the block down and ends what was still to come between the two. Only the functions that know who is meant call it.
create or replace function public.block_now(p_person uuid, p_label text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_was text := current_setting('lotus.internal', true);
  r record;
begin
  if exists (select 1 from bookings where status = 'in_progress'
              and ((seeker_id = v_me and provider_id = p_person) or (seeker_id = p_person and provider_id = v_me))) then
    raise exception 'A visit with this person is going on now. End it first, then block them.';
  end if;
  insert into blocked_people (blocker_id, blocked_id, label) values (v_me, p_person, left(coalesce(p_label, ''), 120)) on conflict do nothing;
  if not found then return; end if;

  -- Visits end the usual way, so the other one doesn't wait for somebody who won't come.
  for r in select id from care_plans where status = 'active'
              and ((seeker_id = v_me and provider_id = p_person) or (seeker_id = p_person and provider_id = v_me)) order by id loop
    perform public.end_care_plan(r.id);
  end loop;
  update bookings set status = 'cancelled', cancelled_by = v_me, cancel_reason = 'Something else'
   where status = 'confirmed' and ((seeker_id = v_me and provider_id = p_person) or (seeker_id = p_person and provider_id = v_me));

  perform set_config('lotus.internal', 'on', true);
  update request_responses rr set status = 'withdrawn' from care_requests q
   where q.id = rr.request_id and rr.status = 'interested'
     and ((q.seeker_id = v_me and rr.provider_id = p_person) or (q.seeker_id = p_person and rr.provider_id = v_me));
  -- A request that went to one of them alone: the family can send it to other carers.
  for r in update care_requests set declined_by = target_provider_id
            where status = 'open' and declined_by is null
              and ((seeker_id = v_me and target_provider_id = p_person) or (seeker_id = p_person and target_provider_id = v_me))
        returning id, seeker_id loop
    if r.seeker_id <> v_me then
      perform public.notify(r.seeker_id, 'booking', public.first_name(v_me) || ' can''t come this time', 'Open your request to ask other carers nearby.', '/request/' || r.id);
    end if;
  end loop;
  perform set_config('lotus.internal', coalesce(v_was, ''), true);
  delete from favourites where user_id = v_me and provider_id = p_person;
  -- What they have together at a pharmacy: update 12 brings this function.
  if to_regprocedure('public.end_medicines_between(uuid, uuid)') is not null then
    execute 'select public.end_medicines_between($1, $2)' using v_me, p_person;
  end if;
end;
$$;

create or replace function public.block_person(p_person uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_label text;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  v_label := public.met_as(p_person);
  if p_person is null or p_person = auth.uid() or v_label is null then raise exception 'Person not found.'; end if;
  perform public.block_now(p_person, v_label);
end;
$$;

create or replace function public.unblock_person(p_person uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from blocked_people where blocker_id = auth.uid() and blocked_id = p_person;
$$;

create or replace function public.my_blocks()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('person_id', blocked_id, 'label', label, 'created_at', created_at) order by created_at desc), '[]'::jsonb)
    from blocked_people where blocker_id = auth.uid();
$$;

-- No message goes either way.
create or replace function public.refuse_blocked_chat()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_other uuid;
begin
  select case when b.seeker_id = new.sender_id then b.provider_id else b.seeker_id end into v_other from bookings b where b.id = new.booking_id;
  if exists (select 1 from blocked_people where blocker_id = new.sender_id and blocked_id = v_other) then
    raise exception 'You blocked this person. Unblock them first, under Profile.';
  end if;
  if exists (select 1 from blocked_people where blocker_id = v_other and blocked_id = new.sender_id) then
    raise exception 'You can''t write to this person.';
  end if;
  return new;
end;
$$;
drop trigger if exists messages_blocked on public.messages;
create trigger messages_blocked before insert on public.messages
  for each row execute function public.refuse_blocked_chat();

-- Nor a request made to one carer.
create or replace function public.refuse_blocked_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.are_blocked(new.seeker_id, new.target_provider_id) then
    raise exception 'This carer is not taking bookings at the moment. Please choose someone else.';
  end if;
  return new;
end;
$$;
drop trigger if exists care_requests_blocked on public.care_requests;
create trigger care_requests_blocked before insert on public.care_requests
  for each row when (new.target_provider_id is not null) execute function public.refuse_blocked_request();

-- The numbers and the address of a visit are for the two people of that visit, as long as they want to know each other.
create or replace function public.booking_is_current(b public.bookings)
returns boolean
language sql
stable
set search_path = public
as $$
  select (b.status in ('confirmed', 'in_progress') or (b.status = 'completed' and b.completed_at > now() - interval '1 day'))
     and not public.are_blocked(b.seeker_id, b.provider_id);
$$;

-- As before, and never between two people of whom one blocked the other, or of whom only one is in the test group.
create or replace function public.provider_matches_request(p public.providers, r public.care_requests)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select p.status = 'approved'
     and r.status = 'open'
     and r.expires_at > now()
     and r.seeker_id <> p.id
     and r.provider_type = any (p.types)
     and p.location is not null
     and r.declined_by is distinct from p.id
     and case
           when r.target_provider_id is not null then r.target_provider_id = p.id
           else p.available_now
                and st_dwithin(r.area, p.location, p.radius_km * 1000)
                and (r.pref_gender is null or r.pref_gender = p.gender)
                and (r.pref_language is null or r.pref_language = any (p.languages))
                and case r.min_qualification
                      when 'any' then true
                      when 'caregiver' then public.provider_level(p.id) in ('caregiver', 'nurse')
                      when 'nurse' then public.provider_level(p.id) = 'nurse'
                    end
                -- The carer being replaced is not asked again.
                and not exists (select 1 from bookings b where b.id = r.replaces_booking_id and b.provider_id = p.id)
         end
     and not exists (select 1 from blocked_people x
                      where (x.blocker_id = r.seeker_id and x.blocked_id = p.id) or (x.blocker_id = p.id and x.blocked_id = r.seeker_id))
     and not public.is_apart(r.seeker_id, p.id);
$$;

-- As before (see update 8 for the order and the speed), without the people one of the two blocked, and the test group apart.
create or replace function public.search_providers(
  p_type public.provider_type default null,
  p_district text default null,
  p_query text default null,
  p_min_rating numeric default 0,
  p_gender text default null,
  p_language text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_only_saved boolean default false,
  p_id uuid default null
)
returns table (
  id uuid, full_name text, avatar_url text, types public.provider_type[], gender text, age int,
  district text, town text, languages text[], years_experience int, bio text, services text[],
  rate_hour int, rate_day int, live_in boolean, overnight boolean, available_now boolean,
  rating_avg numeric, rating_count int, badges text[], level text, distance_km numeric,
  completed_jobs int, is_saved boolean, repeat_families int, late_cancels int, my_last_booking uuid
)
language plpgsql
stable
security definer
set search_path = public, extensions
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
begin
  return query
  with c as materialized (
    select p.*, pr.full_name as person_name, pr.avatar_url as person_photo
    from providers p
    join profiles pr on pr.id = p.id
    where p.status = 'approved'
      and (p_id is null or p.id = p_id)
      and (p_type is null or p_type = any (p.types))
      and (p_district is null or p.district = p_district)
      and (p_gender is null or p.gender = p_gender)
      and (p_language is null or p_language = any (p.languages))
      and p.rating_avg >= coalesce(p_min_rating, 0)
      and (not p_only_saved or exists (select 1 from favourites f where f.user_id = (select auth.uid()) and f.provider_id = p.id))
      and (p_query is null or p_query = ''
           or split_part(pr.full_name, ' ', 1) ilike '%' || p_query || '%' or p.bio ilike '%' || p_query || '%' or p.town ilike '%' || p_query || '%'
           or exists (select 1 from unnest(p.services) s where replace(s, '_', ' ') ilike '%' || p_query || '%'))
      and p.id not in (select x.blocked_id from blocked_people x where x.blocker_id = (select auth.uid())
                       union all select x.blocker_id from blocked_people x where x.blocked_id = (select auth.uid()))
      and (p.id in (select t.user_id from test_accounts t)) = (exists (select 1 from test_accounts t where t.user_id = (select auth.uid())))
  ),
  per_family as (
    select b.provider_id, b.seeker_id, count(*) as visits
    from bookings b
    where b.status = 'completed' and (p_id is null or b.provider_id = p_id)
    group by b.provider_id, b.seeker_id
  ),
  done as (
    select f.provider_id, sum(f.visits)::int as visits_done, (count(*) filter (where f.visits > 1))::int as families_back
    from per_family f group by f.provider_id
  ),
  late as (
    select b.provider_id, count(*)::int as cancelled_late
    from bookings b
    join care_requests r on r.id = b.request_id
    where b.status = 'cancelled' and b.cancelled_by = b.provider_id and (p_id is null or b.provider_id = p_id)
      and b.cancelled_at > now() - interval '90 days' and b.cancelled_at > r.start_at - interval '12 hours'
    group by b.provider_id
  ),
  checked as (
    select d.provider_id,
           array_remove(array[
             case when bool_or(d.kind = 'nic_front') and bool_or(d.kind = 'selfie') then 'ID verified' end,
             case when bool_or(d.kind = 'police_clearance') then 'Police cleared' end
           ], null)
           || coalesce(array_agg(distinct q.badge order by q.badge) filter (where q.badge is not null), '{}') as earned,
           case when coalesce(bool_or(q.is_nurse_registration), false) then 'nurse'
                when coalesce(bool_or(q.is_professional), false) then 'caregiver'
                else 'any' end as grade
    from provider_documents d
    left join qualification_types q on q.code = d.qualification_code
    where d.status = 'verified' and (p_id is null or d.provider_id = p_id)
    group by d.provider_id
  )
  select c.id,
         split_part(c.person_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(c.person_name, ' ', 2), ''), 1) || '.', ''),
         c.person_photo, c.types, c.gender, extract(year from age(c.date_of_birth))::int, c.district, c.town,
         c.languages, c.years_experience, c.bio, c.services, c.rate_hour, c.rate_day, c.live_in, c.overnight,
         c.available_now, c.rating_avg, c.rating_count,
         coalesce(k.earned, '{}'), coalesce(k.grade, 'any'),
         case when p_lat is null or p_lng is null or c.area is null then null
              else public.rough_km(c.area, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography) end,
         coalesce(d.visits_done, 0),
         exists (select 1 from favourites f where f.user_id = (select auth.uid()) and f.provider_id = c.id),
         coalesce(d.families_back, 0), coalesce(l.cancelled_late, 0),
         (select b.id from bookings b where b.seeker_id = (select auth.uid()) and b.provider_id = c.id and b.status = 'completed'
           order by b.completed_at desc limit 1)
  from c
  left join done d on d.provider_id = c.id
  left join late l on l.provider_id = c.id
  left join checked k on k.provider_id = c.id
  order by c.available_now desc,
           -- Ratings count for more as they add up; checks, visits here and returning families help; late cancellations cost.
           (c.rating_avg * c.rating_count + 4.0 * 5) / (c.rating_count + 5)
             + 0.10 * cardinality(coalesce(k.earned, '{}'))
             + 0.01 * least(coalesce(d.visits_done, 0), 50)
             + 0.05 * least(coalesce(d.families_back, 0), 10)
             - 0.20 * least(coalesce(l.cancelled_late, 0), 5) desc,
           c.rating_count desc, c.id
  limit 100;
end;
$$;

-- Doctors as in update 10, without the people one of the two blocked, and the test group apart.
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
       and not public.are_blocked((select auth.uid()), d.owner_id)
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
       and not public.are_blocked((select auth.uid()), d.owner_id)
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
     or not exists (select 1 from doctors d where d.id = s.doctor_id and d.status = 'approved' and not public.are_blocked(auth.uid(), d.owner_id)) then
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

-- ---------------------------------------------------------------------------
-- 2. Words that don't belong here
-- ---------------------------------------------------------------------------
-- Change the list in the Table editor. A word counts when it stands alone; with a star at the end (fuck*) also when it
-- goes on. 'abuse' is refused in everything people write to each other. 'medicine' is refused in the list of a medicine
-- request: strictly controlled medicines are not arranged through a phone.
-- This is a start. Somebody who speaks Sinhala and Tamil every day, and a doctor for the medicines, should look at it.
create table if not exists public.refused_words (
  word text primary key check (char_length(word) between 2 and 60 and word = lower(word)),
  kind text not null default 'abuse' check (kind in ('abuse', 'medicine')),
  note text check (char_length(note) <= 200)
);
alter table public.refused_words enable row level security;
revoke all on public.refused_words from public, anon, authenticated;
grant select, insert, update, delete on public.refused_words to service_role;

insert into public.refused_words (word, kind) values
  ('fuck*', 'abuse'), ('motherfuck*', 'abuse'), ('cunt*', 'abuse'), ('bitch*', 'abuse'), ('whore*', 'abuse'), ('slut*', 'abuse'), ('asshole*', 'abuse'),
  ('dickhead*', 'abuse'), ('nigger*', 'abuse'), ('faggot*', 'abuse'), ('blowjob*', 'abuse'), ('handjob*', 'abuse'), ('porn', 'abuse'), ('porno', 'abuse'), ('nudes', 'abuse'),
  ('kill yourself', 'abuse'), ('i will kill you', 'abuse'), ('i will rape*', 'abuse'), ('rape you', 'abuse'),
  ('hutta', 'abuse'), ('hutto', 'abuse'), ('huththa', 'abuse'), ('huththo', 'abuse'), ('hutti', 'abuse'), ('huththi', 'abuse'), ('hukan*', 'abuse'), ('pakaya', 'abuse'), ('pakayo', 'abuse'),
  ('wesi', 'abuse'), ('wesige', 'abuse'), ('vesi', 'abuse'), ('vesige', 'abuse'),
  ('හුත්තා', 'abuse'), ('හුත්තෝ', 'abuse'), ('හුත්තො', 'abuse'), ('හුත්ති', 'abuse'), ('හුකන*', 'abuse'), ('හුකපන්', 'abuse'), ('පකයා', 'abuse'), ('පකයෝ', 'abuse'), ('පකයො', 'abuse'),
  ('වේසි', 'abuse'), ('වේසිගෙ', 'abuse'), ('වේසිගේ', 'abuse'), ('වේසාවි', 'abuse'),
  ('thevdiya*', 'abuse'), ('thevidiya*', 'abuse'), ('punda', 'abuse'), ('pundai', 'abuse'), ('koothi', 'abuse'),
  ('தேவடியா*', 'abuse'), ('தேவிடியா*', 'abuse'), ('புண்டை*', 'abuse'), ('புண்ட', 'abuse'), ('கூதி', 'abuse'),
  ('morphine*', 'medicine'), ('pethidine*', 'medicine'), ('meperidine*', 'medicine'), ('fentanyl*', 'medicine'), ('oxycodone*', 'medicine'), ('hydrocodone*', 'medicine'),
  ('hydromorphone*', 'medicine'), ('methadone*', 'medicine'), ('buprenorphine*', 'medicine'), ('heroin*', 'medicine'), ('opium*', 'medicine'), ('cocaine*', 'medicine'),
  ('ketamine*', 'medicine'), ('tramadol*', 'medicine'), ('codeine*', 'medicine'), ('pregabalin*', 'medicine'), ('midazolam*', 'medicine'), ('flunitrazepam*', 'medicine'),
  ('methylphenidate*', 'medicine'), ('amphetamine*', 'medicine'), ('methamphetamine*', 'medicine'), ('cannabis*', 'medicine'), ('ganja', 'medicine'), ('marijuana*', 'medicine'),
  ('misoprostol*', 'medicine'), ('cytotec*', 'medicine'), ('mifepristone*', 'medicine')
on conflict (word) do nothing;

create or replace function public.has_refused_words(p_text text, p_kind text default 'abuse')
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- Letters, digits and the signs of Sinhala and Tamil stay; everything between words becomes one space.
  with t as (
    select ' ' || regexp_replace(regexp_replace(lower(normalize(coalesce(p_text, ''), NFKC)), '[\u200b-\u200f\u2060\ufeff]', '', 'g'),
                                 '[^[:alnum:]\u0d80-\u0dff\u0b80-\u0bff]+', ' ', 'g') || ' ' as words
  )
  select exists (
    select 1 from refused_words w, t
     where w.kind = p_kind
       and position(case when right(w.word, 1) = '*' then ' ' || left(w.word, -1) else ' ' || w.word || ' ' end in t.words) > 0);
$$;

-- Trigger arguments name the columns to check. Only changed text is looked at.
create or replace function public.refuse_words()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_col text;
begin
  foreach v_col in array tg_argv loop
    if (v_new ->> v_col) is distinct from (v_old ->> v_col) and public.has_refused_words(v_new ->> v_col) then
      raise exception 'Some words in this text can''t be used here. Please write it another way.';
    end if;
  end loop;
  return new;
end;
$$;

do $$
declare c record;
begin
  for c in
    select * from (values
      ('messages', 'body'), ('care_logs', 'body'), ('reviews', 'comment'), ('request_responses', 'message'),
      ('care_requests', 'notes, condition, hospital_name, patient_label'), ('providers', 'bio, town'), ('profiles', 'full_name'),
      ('doctors', 'full_name'), ('doctor_places', 'name, address')
    ) as t(tbl, cols)
  loop
    execute format('drop trigger if exists %I on public.%I', c.tbl || '_words', c.tbl);
    -- Sign-up must not fail over a name: handle_new_user() below drops it instead.
    execute format('create trigger %I before %s on public.%I for each row execute function public.refuse_words(%s)',
      c.tbl || '_words', case when c.tbl = 'profiles' then 'update' else 'insert or update' end, c.tbl,
      (select string_agg(quote_literal(trim(x)), ', ') from unnest(string_to_array(c.cols, ',')) x));
  end loop;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := coalesce(new.raw_user_meta_data ->> 'full_name', '');
begin
  if public.has_contact_details(v_name) then
    v_name := trim(regexp_replace(v_name, '[0-9@+()./:_-]+', '', 'g'));
  end if;
  if public.has_refused_words(v_name) then v_name := ''; end if;
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    v_name,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'phone', ''),
      case when coalesce(new.phone, '') <> '' then '+' || ltrim(new.phone, '+') end,
      ''
    )
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Reporting a profile
-- ---------------------------------------------------------------------------
alter table public.reports add column if not exists about text not null default 'visit';
alter table public.reports drop constraint if exists reports_about_check;
alter table public.reports add constraint reports_about_check check (about in ('visit', 'carer', 'doctor', 'pharmacy', 'medicine'));
-- The doctor, the pharmacy or the medicine request it is about.
alter table public.reports add column if not exists subject_id uuid;
create index if not exists reports_subject_idx on public.reports (subject_id) where subject_id is not null;

-- The app writes reports about a visit itself. Everything else goes through a function.
drop policy if exists "file a report" on public.reports;
create policy "file a report" on public.reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid()) and about = 'visit' and subject_id is null
    and exists (
      select 1 from public.bookings b
       where b.id = booking_id
         and ((b.seeker_id = (select auth.uid()) and b.provider_id = reported_id)
           or (b.provider_id = (select auth.uid()) and b.seeker_id = reported_id))
    )
  );

create or replace function public.check_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.about = 'visit' and exists (select 1 from reports where booking_id = new.booking_id and reporter_id = new.reporter_id and not resolved) then
    raise exception 'You have already reported this visit. We are looking into it and will call you.';
  end if;
  if new.about <> 'visit' and exists (select 1 from reports where about = new.about and reported_id = new.reported_id
       and subject_id is not distinct from new.subject_id and reporter_id = new.reporter_id and not resolved) then
    raise exception 'You have already reported this. We are looking into it.';
  end if;
  return new;
end;
$$;

-- Only a report about a visit pauses a carer: whoever sends it was there. Before, a report without a visit did it too.
create or replace function public.after_report_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.about = 'visit' and exists (select 1 from bookings where id = new.booking_id and provider_id = new.reported_id) then
    perform public.pause_provider(new.reported_id, 'Paused while a safety report is checked. A reviewer will call you.');
  end if;
  perform public.notify(id, 'review', 'New safety report', left(new.reason, 120), '/admin') from profiles where is_admin;
  return new;
end;
$$;

-- "This profile is fake", "This photo doesn't belong here". The person's account id stays inside.
create or replace function public.report_listing(p_about text, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_person uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please say what is wrong.'; end if;
  if p_about = 'carer' then select id into v_person from providers where id = p_id and status = 'approved';
  elsif p_about = 'doctor' then select owner_id into v_person from doctors where id = p_id and status = 'approved';
  end if;
  if v_person is null then raise exception 'Not found.'; end if;
  if v_person = auth.uid() then raise exception 'You can''t report yourself.'; end if;
  insert into reports (reporter_id, reported_id, about, subject_id, reason)
  values (auth.uid(), v_person, p_about, case when p_about <> 'carer' then p_id end, left(trim(p_reason), 1500));
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Who may call what
-- ---------------------------------------------------------------------------
revoke execute on function
  public.are_blocked(uuid, uuid), public.block_person(uuid), public.unblock_person(uuid), public.my_blocks(), public.report_listing(text, uuid, text)
  from public, anon;
grant execute on function
  public.are_blocked(uuid, uuid), public.block_person(uuid), public.unblock_person(uuid), public.my_blocks(), public.report_listing(text, uuid, text)
  to authenticated, service_role;
revoke execute on function
  public.is_apart(uuid, uuid), public.met_as(uuid), public.block_now(uuid, text), public.refuse_blocked_chat(), public.refuse_blocked_request(), public.has_refused_words(text, text), public.refuse_words(),
  public.check_report(), public.after_report_insert()
  from public, anon, authenticated;
grant execute on function
  public.is_apart(uuid, uuid), public.met_as(uuid), public.block_now(uuid, text), public.refuse_blocked_chat(), public.refuse_blocked_request(), public.has_refused_words(text, text), public.refuse_words(),
  public.check_report(), public.after_report_insert()
  to service_role;
