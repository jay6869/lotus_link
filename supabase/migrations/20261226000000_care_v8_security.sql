-- Lotus Link Care v8: weaknesses found in the security test of 26 December 2026.
--   * "km away" is worked out from the middle of a square of about one kilometre, never from the
--     house itself. Before, asking from a dozen places gave away a carer's or a family's home to
--     within 30 to 40 metres.
--   * A report needs a visit the two people share. Before, anyone could report any carer, and one
--     report took that carer offline.
--   * Limits on how fast one account can post requests, messages, reports, offers and care notes.
--   * A carer cannot mark their own references as checked, change the NIC number, birth date, gender
--     or name they were checked under, or swap or remove the photo behind a checked document.
--   * A paused or suspended carer cannot be booked on an older offer.
--   * Reviewers read a chat or a care record only where someone reported the visit, and cannot
--     review themselves.
--   * A profile photo must be a file in the person's own folder. Photo storage takes JPG, PNG, WebP
--     and HEIC only (documents also PDF), and no stranger can list who has a photo.
--   * Length limits on every text people write, and sane dates and amounts.
--   * Alerts only ever link to a page of the app.
--   * A second account with the NIC number of a carer who is approved, paused, stopped or was turned
--     down cannot be approved, and reviewers get an alert about it.
--   * An account cannot be deleted, or an application taken back, while a visit is booked or while
--     the team is looking into that account.
--   * Speed, measured with the data of 20,000 people: the carer search counts in one pass (0.23 s
--     became 0.05 s), the two numbers on the tab bar come from one small question (my_unread), the
--     jobs list ends after the 200 best matches and can be asked for one job, the access rules are
--     worked out once per question instead of once per row, and the lists have the indexes they need.
-- Run after 20261222200000_care_v7_fixes.sql. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. The switch that says "the database's own functions are writing"
-- ---------------------------------------------------------------------------
-- Functions set lotus.internal for their own writes, and some leave it on when they end. It only
-- counts while one of those functions is doing the writing: a change that comes straight from the
-- app runs as the signed-in person and never passes, whatever the switch says.
create or replace function public.lotus_internal()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('lotus.internal', true), '') = 'on'
     and current_user not in ('authenticated', 'anon');
$$;

-- Sends an alert unless the same one went to the same person a moment ago.
create or replace function public.notify_once(p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_within interval default interval '10 minutes')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from notifications
              where user_id = p_user and title = p_title and link is not distinct from p_link and created_at > now() - p_within) then
    return;
  end if;
  perform public.notify(p_user, p_kind, p_title, p_body, p_link);
end;
$$;

-- An alert opens a page of the app and nothing else.
create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into notifications (user_id, kind, title, body, link)
  select p_user, p_kind, left(p_title, 200), left(coalesce(p_body, ''), 600),
         case when p_link ~ '^/([^/\\]|$)' then p_link end
  where p_user is not null;
$$;

-- ---------------------------------------------------------------------------
-- 2. Places: about a kilometre, never the house
-- ---------------------------------------------------------------------------
alter table public.providers add column if not exists area extensions.geography(point, 4326)
  generated always as (
    case when lat is null or lng is null then null
         else extensions.st_setsrid(extensions.st_makepoint(round(lng::numeric, 2)::double precision, round(lat::numeric, 2)::double precision), 4326)::extensions.geography end
  ) stored;
alter table public.care_requests add column if not exists area extensions.geography(point, 4326)
  generated always as (
    extensions.st_setsrid(extensions.st_makepoint(round(lng::numeric, 2)::double precision, round(lat::numeric, 2)::double precision), 4326)::extensions.geography
  ) stored;
create index if not exists providers_area_idx on public.providers using gist (area);
create index if not exists care_requests_area_idx on public.care_requests using gist (area);

-- Whole kilometres, and never less than one.
create or replace function public.rough_km(a extensions.geography, b extensions.geography)
returns numeric
language sql
immutable
set search_path = public, extensions
as $$
  select greatest(1, round((st_distance(a, b) / 1000)::numeric));
$$;

-- Whether a request is in a carer's reach is decided from the rough place too. Otherwise a carer
-- could move their own pin and watch the request come and go.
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
         end;
$$;

-- Speed: the list ends after the 200 best matches (asked by name first, then urgent, nearest, newest):
-- nobody reads more, and a busy town no longer sends half a megabyte to every carer's phone each
-- minute. One request can be asked for by its id, which is what the request page needs. The cheap
-- checks (kind of work, inside the carer's own radius) come before the full matching rule.
drop function if exists public.nearby_requests();
create or replace function public.nearby_requests(p_id uuid default null)
returns table (
  id uuid, provider_type public.provider_type, services text[], patient_age int, patient_gender text,
  mobility text, condition text, setting text, hospital_name text, district text, distance_km numeric,
  urgency text, start_at timestamptz, pattern text, hours_per_day int, days int, min_qualification text,
  budget_amount int, budget_unit text, notes text, expires_at timestamptz, created_at timestamptz,
  my_response public.response_status, is_direct boolean, response_count int,
  repeat_weekdays smallint[], auto_book boolean, known_family text
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select r.id, r.provider_type, r.services, r.patient_age, r.patient_gender, r.mobility, r.condition,
         r.setting, r.hospital_name, r.district,
         public.rough_km(r.area, p.location) as distance_km,
         r.urgency, r.start_at, r.pattern, r.hours_per_day, r.days, r.min_qualification,
         r.budget_amount, r.budget_unit, r.notes, r.expires_at, r.created_at,
         rr.status as my_response,
         r.target_provider_id is not null as is_direct,
         (select count(*)::int from request_responses x where x.request_id = r.id and x.status = 'interested'),
         r.repeat_weekdays, r.auto_book,
         case when r.target_provider_id = p.id
               and exists (select 1 from bookings b where b.seeker_id = r.seeker_id and b.provider_id = p.id and b.status <> 'cancelled')
              then public.first_name(r.seeker_id) end
  from providers p
  join care_requests r
    on r.status = 'open' and r.expires_at > now()
   and (p_id is null or r.id = p_id)
   and r.provider_type = any (p.types)
   and (r.target_provider_id = p.id
        or (r.target_provider_id is null and p.available_now and st_dwithin(r.area, p.location, least(p.radius_km, 100) * 1000)))
   and public.provider_matches_request(p, r)
  left join request_responses rr on rr.request_id = r.id and rr.provider_id = p.id
  where p.id = (select auth.uid())
  order by r.target_provider_id is not null desc, (r.urgency = 'asap') desc, distance_km asc, r.created_at desc, r.id
  limit 200;
$$;

create or replace function public.request_responders(p_request uuid)
returns table (
  response_id uuid, provider_id uuid, full_name text, avatar_url text, gender text, age int,
  district text, town text, languages text[], years_experience int, bio text, services text[],
  rate_hour int, rate_day int, rating_avg numeric, rating_count int, badges text[], level text,
  distance_km numeric, message text, proposed_rate int, status public.response_status, created_at timestamptz
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select rr.id, p.id, split_part(pr.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(pr.full_name, ' ', 2), ''), 1) || '.', ''),
         pr.avatar_url, p.gender, extract(year from age(p.date_of_birth))::int, p.district, p.town, p.languages,
         p.years_experience, p.bio, p.services, p.rate_hour, p.rate_day, p.rating_avg, p.rating_count,
         public.provider_badges(p.id), public.provider_level(p.id),
         public.rough_km(p.area, r.location),
         rr.message, rr.proposed_rate, rr.status, rr.created_at
  from care_requests r
  join request_responses rr on rr.request_id = r.id and rr.status in ('interested', 'chosen')
  join providers p on p.id = rr.provider_id
  join profiles pr on pr.id = p.id
  where r.id = p_request and r.seeker_id = (select auth.uid())
  order by cardinality(public.provider_badges(p.id)) desc, p.rating_avg desc, 19 asc;
$$;

-- Carers nearby are told about a new request. Only carers within reach are looked at, not all of them.
create or replace function public.alert_carers(r public.care_requests)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  p public.providers;
  v_known boolean := r.target_provider_id is not null
    and exists (select 1 from bookings where seeker_id = r.seeker_id and provider_id = r.target_provider_id and status <> 'cancelled');
  v_title text := case
    when v_known then public.first_name(r.seeker_id) || ' wants to book you again'
    when r.target_provider_id is not null then 'New request for you'
    when r.urgency = 'asap' then 'Urgent request nearby'
    else 'New care request nearby'
  end;
begin
  for p in
    select * from providers pv
     where pv.status = 'approved'
       and case when r.target_provider_id is not null then pv.id = r.target_provider_id
                else pv.available_now and r.provider_type = any (pv.types) and st_dwithin(pv.location, r.area, 100000) end
  loop
    if public.provider_matches_request(p, r) then
      perform public.notify(
        p.id, 'request', v_title,
        case when r.repeat_weekdays is not null then 'Weekly visits in '
             else initcap(replace(r.provider_type::text, '_', ' ')) || ' needed in ' end
          || r.district || ', ' || public.rough_km(r.area, p.location) || ' km away',
        '/job/' || r.id
      );
    end if;
  end loop;
end;
$$;

-- Search shows a first name and one letter, so it also only searches the first name.
-- Speed: a carer's track record, badges and level decide the order, so they are needed for every carer
-- that passes the filters. They are counted in one pass over the bookings and the documents, not with
-- three questions per carer, and the search is planned with the values it is asked with (a search for
-- everyone and a look at one carer need different plans). With 2,800 carers: 0.4 s before, 0.05 s now.
-- Past some 100,000 bookings, keep these counts on the carer's row instead of counting them here.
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

-- ---------------------------------------------------------------------------
-- 3. How much one account may send
-- ---------------------------------------------------------------------------
-- Numbers a real family or carer never reaches. Change them here (Table editor) if they turn out too
-- tight or too loose; the app cannot read or change this table.
create table if not exists public.app_limits (
  what text primary key,
  per_minute int,
  per_hour int,
  per_day int,
  at_once int,
  note text
);
alter table public.app_limits enable row level security;
revoke all on public.app_limits from anon, authenticated;
grant select, insert, update, delete on public.app_limits to service_role;
insert into public.app_limits (what, per_minute, per_hour, per_day, at_once, note) values
  ('requests', null, 6, 20, 10, 'New care requests from one family. at_once: open at the same time.'),
  ('messages', 30, 400, 2000, null, 'Chat messages from one person.'),
  ('reports', null, 3, 5, null, 'Safety reports from one person.'),
  ('offers', null, 30, 120, null, 'Offers from one carer.'),
  ('care_notes', 20, 120, 600, null, 'Care record entries from one carer.'),
  ('documents', null, 40, 120, 60, 'Documents of one carer. at_once: kept at the same time.'),
  ('references', null, 20, 40, 10, 'References of one carer. at_once: kept at the same time.')
on conflict (what) do nothing;

-- Trigger: enforce_limit('<what>', '<column that holds the person>').
create or replace function public.enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.app_limits;
  v_who uuid := (to_jsonb(new) ->> tg_argv[1])::uuid;
  n_minute int; n_hour int; n_day int; n_now int;
begin
  select * into l from app_limits where what = tg_argv[0];
  if not found or v_who is null then return new; end if;
  execute format(
    'select count(*) filter (where created_at > now() - interval ''1 minute''),
            count(*) filter (where created_at > now() - interval ''1 hour''),
            count(*)
       from %I.%I where %I = $1 and created_at > now() - interval ''1 day''',
    tg_table_schema, tg_table_name, tg_argv[1])
    into n_minute, n_hour, n_day using v_who;
  if n_minute >= l.per_minute or n_hour >= l.per_hour or n_day >= l.per_day then
    raise exception '%', case tg_argv[0]
      when 'requests' then 'You have posted several requests in a short time. Please wait a while before you post another.'
      when 'messages' then 'You are sending messages very quickly. Wait a moment and try again.'
      when 'reports' then 'You have sent several reports today. We are looking into them and will call you.'
      when 'offers' then 'You have answered many requests in a short time. Please wait a while.'
      when 'care_notes' then 'You are adding notes very quickly. Wait a moment and try again.'
      else 'You have added a lot in a short time. Please wait a while and try again.'
    end;
  end if;
  if l.at_once is not null then
    if tg_argv[0] = 'requests' then
      select count(*) into n_now from care_requests where seeker_id = v_who and status = 'open' and expires_at > now();
      if n_now >= l.at_once then
        raise exception 'You already have % open requests. Cancel one you no longer need, then post again.', l.at_once;
      end if;
    else
      execute format('select count(*) from %I.%I where %I = $1', tg_table_schema, tg_table_name, tg_argv[1]) into n_now using v_who;
      if n_now >= l.at_once then
        raise exception 'You have added as many as fit here. Remove one you no longer need, then add the new one.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create index if not exists care_requests_seeker_idx on public.care_requests (seeker_id, created_at desc);
create index if not exists messages_sender_idx on public.messages (sender_id, created_at desc);
create index if not exists reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index if not exists request_responses_provider_idx on public.request_responses (provider_id, created_at desc);
create index if not exists care_logs_author_idx on public.care_logs (author_id, created_at desc);
create index if not exists provider_documents_provider_idx on public.provider_documents (provider_id);
create index if not exists provider_references_provider_idx on public.provider_references (provider_id);

-- The database's own writes (weekly visits, a replacement carer) are not counted.
drop trigger if exists care_requests_limit on public.care_requests;
create trigger care_requests_limit before insert on public.care_requests
  for each row when (not public.lotus_internal()) execute function public.enforce_limit('requests', 'seeker_id');
drop trigger if exists messages_limit on public.messages;
create trigger messages_limit before insert on public.messages
  for each row execute function public.enforce_limit('messages', 'sender_id');
drop trigger if exists reports_limit on public.reports;
create trigger reports_limit before insert on public.reports
  for each row execute function public.enforce_limit('reports', 'reporter_id');
drop trigger if exists request_responses_limit on public.request_responses;
create trigger request_responses_limit before insert on public.request_responses
  for each row execute function public.enforce_limit('offers', 'provider_id');
drop trigger if exists care_logs_limit on public.care_logs;
create trigger care_logs_limit before insert on public.care_logs
  for each row execute function public.enforce_limit('care_notes', 'author_id');
drop trigger if exists provider_documents_limit on public.provider_documents;
create trigger provider_documents_limit before insert on public.provider_documents
  for each row execute function public.enforce_limit('documents', 'provider_id');
drop trigger if exists provider_references_limit on public.provider_references;
create trigger provider_references_limit before insert on public.provider_references
  for each row execute function public.enforce_limit('references', 'provider_id');

-- Changing a request again and again tells the carers who offered once in ten minutes. Offering and
-- taking it back: see after_response_update() below.
create or replace function public.after_request_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider uuid;
begin
  if old.status <> 'open' or new.status not in ('open', 'cancelled') or current_setting('lotus.internal', true) = 'on' then return new; end if;
  -- Clearing away a request that had ended already is no news.
  if new.status = 'cancelled' and old.expires_at < now() then return new; end if;
  for v_provider in select provider_id from request_responses where request_id = new.id and status = 'interested' loop
    if new.status = 'cancelled' then
      perform public.notify(v_provider, 'request', 'Request cancelled',
        public.first_name(new.seeker_id) || ' no longer needs help with this one.', '/job/' || new.id);
    else
      perform public.notify_once(v_provider, 'request', 'Request updated',
        public.first_name(new.seeker_id) || ' changed the details. Check it still suits you.', '/job/' || new.id);
    end if;
  end loop;
  return new;
end;
$$;

create or replace function public.after_response_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.care_requests;
  v_name text;
  v_said int;
begin
  if old.status = 'interested' and new.status = 'not_chosen' then
    perform public.notify(new.provider_id, 'request', 'Another carer was chosen',
      'Thank you for offering. New requests near you are under Jobs.', '/work');
    return new;
  end if;
  -- decline_request() and a booking on the carer's yes send their own alert.
  if current_setting('lotus.internal', true) = 'on' or current_setting('lotus.quiet', true) = 'on' then return new; end if;
  if not ((old.status = 'interested' and new.status = 'withdrawn') or (old.status = 'withdrawn' and new.status = 'interested')) then return new; end if;
  select * into r from care_requests where id = new.request_id;
  if r.status <> 'open' or r.expires_at < now() then return new; end if;
  -- A carer who takes an offer back and offers again is told about each time, so the last alert is
  -- always the truth. Someone who keeps switching is not: after four alerts in an hour about one
  -- carer and one request the family has heard enough, and the request itself shows who offers.
  v_name := public.first_name(new.provider_id);
  select count(*) into v_said from notifications
   where user_id = r.seeker_id and link = '/request/' || r.id and created_at > now() - interval '1 hour'
     and title in (v_name || ' took their offer back', v_name || ' can help');
  if v_said >= 4 then return new; end if;
  if new.status = 'withdrawn' then
    perform public.notify(r.seeker_id, 'response', v_name || ' took their offer back',
      'Open your request to see who else can help.', '/request/' || r.id);
  else
    perform public.notify(r.seeker_id, 'response', v_name || ' can help',
      coalesce(nullif(new.message, ''), 'Open your request to see their profile and choose.'), '/request/' || r.id);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Reports: only about someone you share a visit with
-- ---------------------------------------------------------------------------
drop policy if exists "file a report" on public.reports;
create policy "file a report" on public.reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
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
set search_path = public
as $$
begin
  if exists (select 1 from reports where booking_id = new.booking_id and reporter_id = new.reporter_id and not resolved) then
    raise exception 'You have already reported this visit. We are looking into it and will call you.';
  end if;
  return new;
end;
$$;
drop trigger if exists reports_once on public.reports;
create trigger reports_once before insert on public.reports
  for each row execute function public.check_report();

-- ---------------------------------------------------------------------------
-- 5. What a carer was checked under stays as checked
-- ---------------------------------------------------------------------------
create or replace function public.protect_provider_review_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  -- Reviewers decide about others, never about themselves.
  if public.lotus_internal() or (public.is_admin() and new.id is distinct from auth.uid()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'draft';
    new.review_note := null;
    new.submitted_at := null;
    new.approved_at := null;
    new.rating_avg := 0;
    new.rating_count := 0;
  else
    new.status := old.status;
    new.review_note := old.review_note;
    new.submitted_at := old.submitted_at;
    new.approved_at := old.approved_at;
    new.rating_avg := old.rating_avg;
    new.rating_count := old.rating_count;
    if old.status in ('submitted', 'under_review', 'approved', 'suspended')
       and (new.nic is distinct from old.nic or new.date_of_birth is distinct from old.date_of_birth or new.gender is distinct from old.gender) then
      raise exception 'Your NIC number, date of birth and gender were checked by our team. Write to support if one of them is wrong.';
    end if;
    -- Changing what you offer after approval sends the application back to review.
    if old.status = 'approved' and new.types is distinct from old.types then
      new.status := 'submitted';
      new.submitted_at := now();
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.protect_document_review_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.is_admin() and new.provider_id is distinct from auth.uid() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.review_note := null;
  else
    new.status := old.status;
    new.review_note := old.review_note;
    new.file_path := old.file_path;
  end if;
  return new;
end;
$$;

create or replace function public.protect_reference_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.is_admin() and new.provider_id is distinct from auth.uid() then
    return new;
  end if;
  if tg_op = 'INSERT' then new.checked := false; else new.checked := old.checked; end if;
  return new;
end;
$$;
drop trigger if exists provider_references_protect on public.provider_references;
create trigger provider_references_protect before insert or update on public.provider_references
  for each row execute function public.protect_reference_fields();

-- A document row points into the carer's own folder.
drop policy if exists "add own documents" on public.provider_documents;
create policy "add own documents" on public.provider_documents for insert to authenticated
  with check (
    provider_id = (select auth.uid())
    and file_path like (select auth.uid())::text || '/%'
    and file_path !~ '(^|/)\.\.(/|$)'
  );

-- Name and photo. A profile photo is a file in the person's own photo folder, not an address
-- on some other server. A carer's name stays as it was checked against the NIC.
create or replace function public.protect_profile()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.lotus_internal() then return new; end if;
  if new.avatar_url is distinct from old.avatar_url and new.avatar_url is not null
     and new.avatar_url !~ ('^https?://[A-Za-z0-9.:-]+/storage/v1/object/public/avatars/' || new.id::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'That photo cannot be used. Choose one from your phone.';
  end if;
  if lower(regexp_replace(trim(new.full_name), '\s+', ' ', 'g')) is distinct from lower(regexp_replace(trim(old.full_name), '\s+', ' ', 'g'))
     and not public.is_admin()
     and exists (select 1 from providers p where p.id = new.id and p.status in ('submitted', 'under_review', 'approved', 'suspended')) then
    raise exception 'Your name was checked against your NIC. Write to support if it needs to change.';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protect on public.profiles;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile();

-- One person, one carer account. A NIC number is written in two ways (9 digits and a letter, or
-- 12 digits); both become the same key. Without this a carer our team stopped could apply again
-- from a new account and nobody would notice.
create or replace function public.nic_key(p_nic text)
returns text
language sql
immutable
as $$
  select case
    when upper(btrim(coalesce(p_nic, ''))) ~ '^[0-9]{9}[VX]$' then '19' || substr(btrim(p_nic), 1, 5) || '0' || substr(btrim(p_nic), 6, 4)
    else nullif(upper(btrim(coalesce(p_nic, ''))), '')
  end
$$;

create or replace function public.admin_review_application(p_provider uuid, p_decision public.application_status, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only reviewers can do this.'; end if;
  if p_provider = auth.uid() then raise exception 'You cannot review your own application. Ask another reviewer.'; end if;
  if p_decision not in ('under_review', 'changes_requested', 'approved', 'rejected', 'suspended') then
    raise exception 'Not a review decision: %', p_decision;
  end if;
  if p_decision = 'approved' and exists (
       select 1 from providers me join providers o on o.id <> me.id and public.nic_key(o.nic) = public.nic_key(me.nic)
        where me.id = p_provider and o.status in ('approved', 'under_review', 'suspended', 'rejected')) then
    raise exception 'Another account has the same NIC number and is approved, paused, stopped or was turned down. Settle that account first.';
  end if;
  update providers
     set status = p_decision,
         review_note = left(p_note, 2000),
         approved_at = case when p_decision = 'approved' then now() else approved_at end
   where id = p_provider;
end;
$$;

-- Sending the application. As before, plus: the switch is put back afterwards, and reviewers hear
-- when the NIC number is already known from another account. The applicant is not told: an
-- answer here would let anyone ask whether a NIC number belongs to one of our carers.
create or replace function public.submit_application()
returns public.application_status
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.providers;
  missing text[] := '{}';
  ref_count int;
  v_was text := current_setting('lotus.internal', true);
  v_other record;
  v_admin uuid;
begin
  select * into p from providers where id = auth.uid();
  if not found then
    raise exception 'Start your application first.';
  end if;
  if p.status not in ('draft', 'changes_requested') then
    raise exception 'This application has already been sent.';
  end if;

  if cardinality(p.types) = 0 then missing := array_append(missing, 'choose at least one type of work'); end if;
  if p.nic !~ '^([0-9]{9}[VvXx]|[0-9]{12})$' then missing := array_append(missing, 'a valid NIC number'); end if;
  if p.gender is null then missing := array_append(missing, 'gender'); end if;
  if p.date_of_birth is null or p.date_of_birth > (current_date - interval '18 years') then
    missing := array_append(missing, 'date of birth (you must be 18 or older)');
  end if;
  if p.lat is null or p.district = '' then missing := array_append(missing, 'your district and location'); end if;
  if cardinality(p.services) = 0 then missing := array_append(missing, 'at least one service'); end if;
  if cardinality(p.languages) = 0 then missing := array_append(missing, 'languages you speak'); end if;

  if not exists (select 1 from provider_documents where provider_id = p.id and kind = 'nic_front') then missing := array_append(missing, 'NIC front photo'); end if;
  if not exists (select 1 from provider_documents where provider_id = p.id and kind = 'nic_back') then missing := array_append(missing, 'NIC back photo'); end if;
  if not exists (select 1 from provider_documents where provider_id = p.id and kind = 'selfie') then missing := array_append(missing, 'a selfie'); end if;
  if not exists (select 1 from provider_documents where provider_id = p.id and kind = 'gn_certificate') then missing := array_append(missing, 'Grama Niladhari character certificate'); end if;

  if 'care_worker' = any (p.types) and not exists (
    select 1 from provider_documents d join qualification_types q on q.code = d.qualification_code
    where d.provider_id = p.id and q.is_professional and d.status <> 'rejected'
  ) then
    missing := array_append(missing, 'a care qualification (NVQ caregiver, nursing diploma, BSc Nursing or similar)');
  end if;

  if 'care_worker' = any (p.types) or 'attendant' = any (p.types) then
    select count(*) into ref_count from provider_references where provider_id = p.id;
    if ref_count < 2 then missing := array_append(missing, 'two references'); end if;
  end if;

  if cardinality(missing) > 0 then
    raise exception 'Please add: %', array_to_string(missing, '; ');
  end if;

  perform set_config('lotus.internal', 'on', true);
  update providers set status = 'submitted', submitted_at = now(), review_note = null where id = p.id;
  perform set_config('lotus.internal', coalesce(v_was, ''), true);

  for v_other in
    select o.id, o.status from providers o
     where o.id <> p.id and o.status <> 'draft' and public.nic_key(o.nic) = public.nic_key(p.nic)
     limit 3
  loop
    for v_admin in select id from profiles where is_admin loop
      perform public.notify(v_admin, 'review', 'Same NIC as another account',
        public.first_name(p.id) || ' applied with a NIC number that the account of ' || public.first_name(v_other.id)
          || ' (' || replace(v_other.status::text, '_', ' ') || ') also uses. Check both before you approve.',
        '/admin/' || p.id);
    end loop;
  end loop;
  return 'submitted';
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Requests: the same rules, a switch that cannot be borrowed, and sane dates
-- ---------------------------------------------------------------------------
create or replace function public.care_request_defaults()
returns trigger
language plpgsql
as $$
begin
  -- Rows written by the functions in these files arrive complete, except for the end of the
  -- request: replace_carer() and open_request_to_all() still fill in the old 48 hours.
  if public.lotus_internal() then
    if new.status = 'open' and new.urgency = 'scheduled' and (tg_op = 'INSERT' or new.expires_at is distinct from old.expires_at) then
      new.expires_at := public.request_ends(new.urgency, new.start_at);
    end if;
    return new;
  end if;
  if (tg_op = 'INSERT' or new.start_at <> old.start_at)
     and (new.start_at < now() - interval '1 day' or new.start_at > now() + interval '400 days') then
    raise exception 'Check the date. A visit starts today or on a later day, at most a year from now.';
  end if;
  if tg_op = 'INSERT' then
    new.status := 'open';
    new.expires_at := public.request_ends(new.urgency, new.start_at);
    new.declined_by := null;
    new.replaces_booking_id := null;
    -- Booking on the carer's yes shares the address at once, so it needs a carer who already has it.
    new.auto_book := coalesce(new.auto_book, false)
      and new.target_provider_id is not null
      and new.budget_amount is not null
      and exists (select 1 from public.bookings b
                   where b.seeker_id = new.seeker_id and b.provider_id = new.target_provider_id and b.status <> 'cancelled');
  else
    -- Seekers can only cancel; filling happens through choose_provider().
    if new.status <> old.status and not (old.status = 'open' and new.status = 'cancelled') then
      raise exception 'You can only cancel an open request.';
    end if;
    -- Who it is from, who it goes to and the type of help stay as posted.
    if new.seeker_id <> old.seeker_id
       or new.provider_type <> old.provider_type
       or new.target_provider_id is distinct from old.target_provider_id
       or new.auto_book <> old.auto_book
       or new.declined_by is distinct from old.declined_by
       or new.replaces_booking_id is distinct from old.replaces_booking_id
       or new.expires_at <> old.expires_at
       or new.created_at <> old.created_at
       or not new.consent_health_data then
      raise exception 'That part of a request cannot be changed. Post a new request instead.';
    end if;
    if new.status = old.status and (old.status <> 'open' or old.expires_at < now()) then
      raise exception 'Only an open request can be changed.';
    end if;
    if new.status = 'open' and (new.start_at <> old.start_at or new.urgency <> old.urgency) then
      new.expires_at := public.request_ends(new.urgency, new.start_at);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.block_contact_details()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_col text;
begin
  if public.lotus_internal() then return new; end if;
  foreach v_col in array tg_argv loop
    if (v_new ->> v_col) is distinct from (v_old ->> v_col) and public.has_contact_details(v_new ->> v_col) then
      raise exception 'Please leave out phone numbers, emails and chat apps. You can call each other and chat here once the visit is booked.';
    end if;
  end loop;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Bookings: only with a carer who is approved right now
-- ---------------------------------------------------------------------------
create or replace function public.book_request(r public.care_requests, p_provider uuid, p_rate int)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unit text := coalesce(r.budget_unit, 'day');
  v_plan uuid;
  v_booking uuid;
begin
  -- An offer can be older than a pause or a suspension.
  if not exists (select 1 from providers where id = p_provider and status = 'approved') then
    raise exception 'This carer is not taking bookings at the moment. Please choose someone else.';
  end if;
  perform set_config('lotus.internal', 'on', true);
  update request_responses
     set status = case when provider_id = p_provider then 'chosen'::response_status else 'not_chosen'::response_status end
   where request_id = r.id and status = 'interested';
  update care_requests set status = 'filled' where id = r.id;
  if r.repeat_weekdays is not null then
    insert into care_plans (seeker_id, provider_id, request_id, weekdays, start_time, agreed_rate, agreed_unit)
    values (r.seeker_id, p_provider, r.id, r.repeat_weekdays, (r.start_at at time zone 'Asia/Colombo')::time, p_rate, v_unit)
    returning id into v_plan;
  end if;
  insert into bookings (request_id, seeker_id, provider_id, agreed_rate, agreed_unit, plan_id, visit_on)
  values (r.id, r.seeker_id, p_provider, p_rate, v_unit, v_plan,
          case when v_plan is not null then (r.start_at at time zone 'Asia/Colombo')::date end)
  returning id into v_booking;
  if v_plan is not null then perform public.top_up_plan(v_plan); end if;
  return v_booking;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Reviewers read a chat or a care record only where a visit was reported
-- ---------------------------------------------------------------------------
drop policy if exists "booking parties read messages" on public.messages;
create policy "booking parties read messages" on public.messages for select to authenticated
  using (
    public.is_booking_party(booking_id)
    or (public.is_admin() and exists (select 1 from public.reports r where r.booking_id = messages.booking_id))
  );
drop policy if exists "booking parties read care log" on public.care_logs;
create policy "booking parties read care log" on public.care_logs for select to authenticated
  using (
    public.is_booking_party(booking_id)
    or (public.is_admin() and exists (select 1 from public.reports r where r.booking_id = care_logs.booking_id))
  );

-- ---------------------------------------------------------------------------
-- 9. Photos and documents
-- ---------------------------------------------------------------------------
update storage.buckets set file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] where id = 'avatars';
update storage.buckets set file_size_limit = 15728640,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'] where id = 'provider-docs';

create or replace function public.my_file_count(p_bucket text)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from storage.objects o
   where o.bucket_id = p_bucket and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;

-- Nobody lists the photo folders any more: the folder names are account ids. A photo still opens
-- for anyone who has its address, which is what shows it in the app.
drop policy if exists "avatars are public" on storage.objects;
drop policy if exists "users see own avatar files" on storage.objects;
create policy "users see own avatar files" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "users upload own avatar" on storage.objects;
create policy "users upload own avatar" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
    and public.my_file_count('avatars') < 20
  );

-- Documents: only for people with a carer application, never over a file a document already points
-- to, and the photo behind a checked document stays where it is.
drop policy if exists "providers upload own docs" on storage.objects;
create policy "providers upload own docs" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'provider-docs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.providers p where p.id = (select auth.uid()))
    and not exists (select 1 from public.provider_documents d where d.file_path = name)
    and public.my_file_count('provider-docs') < 80
  );
drop policy if exists "providers delete own docs" on storage.objects;
create policy "providers delete own docs" on storage.objects for delete to authenticated
  using (
    bucket_id = 'provider-docs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.provider_documents d where d.file_path = name and d.status = 'verified')
  );

-- Leaving: a carer first takes back the application (the checked documents with it), then the app
-- removes the files, then the account goes. The account does not go while a file is still there.
--
-- An account takes its visits, chats, care notes, reviews and reports with it. So it stays while
-- the other person still counts on a booking, and while our team is looking at it: otherwise a
-- carer who was reported could wipe the record and start again.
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
  if exists (select 1 from providers where id = auth.uid() and (status = 'suspended' or (status = 'under_review' and approved_at is not null)))
     or exists (select 1 from reports where reported_id = auth.uid() and not resolved) then
    raise exception 'Our team is checking this account, so it cannot be deleted from the app right now. Write to support and we will help you.';
  end if;
end;
$$;

create or replace function public.withdraw_my_application()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_was text := current_setting('lotus.internal', true);
begin
  perform public.check_leaving();
  if not exists (select 1 from providers where id = auth.uid()) then return; end if;
  perform set_config('lotus.internal', 'on', true);
  delete from provider_documents where provider_id = auth.uid();
  delete from provider_references where provider_id = auth.uid();
  -- Back to the start for someone who was waiting or approved. An application we turned down stays turned down.
  update providers
     set status = 'draft', submitted_at = null, approved_at = null, review_note = null
   where id = auth.uid() and status in ('submitted', 'under_review', 'approved');
  perform set_config('lotus.internal', coalesce(v_was, ''), true);
end;
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.check_leaving();
  if exists (select 1 from storage.objects o
              where o.bucket_id in ('provider-docs', 'avatars') and (storage.foldername(o.name))[1] = auth.uid()::text) then
    raise exception 'Your photos and documents could not be removed yet. Check your connection and try again.';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Length limits. Existing rows are left as they are (not valid); every new or changed row is checked.
-- ---------------------------------------------------------------------------
do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('profiles', 'profiles_lengths', 'char_length(full_name) <= 120 and char_length(phone) <= 24 and char_length(coalesce(avatar_url, '''')) <= 400 and char_length(coalesce(emergency_name, '''')) <= 120 and char_length(coalesce(emergency_phone, '''')) <= 24'),
      ('providers', 'providers_lengths', 'char_length(coalesce(nic, '''')) <= 16 and char_length(coalesce(bio, '''')) <= 1500 and char_length(coalesce(town, '''')) <= 120 and char_length(coalesce(district, '''')) <= 60 and cardinality(types) <= 3 and cardinality(services) <= 40 and cardinality(languages) <= 10'),
      ('providers', 'providers_ranges', '(lat is null or lat between -90 and 90) and (lng is null or lng between -180 and 180) and coalesce(rate_hour, 0) <= 1000000 and coalesce(rate_day, 0) <= 10000000 and coalesce(years_experience, 0) <= 80'),
      ('care_requests', 'care_requests_lengths', 'char_length(coalesce(patient_label, '''')) <= 120 and char_length(coalesce(condition, '''')) <= 1500 and char_length(coalesce(hospital_name, '''')) <= 200 and char_length(coalesce(ward, '''')) <= 160 and char_length(coalesce(address_line, '''')) <= 600 and char_length(coalesce(notes, '''')) <= 1500 and char_length(district) <= 60 and cardinality(services) <= 40'),
      ('care_requests', 'care_requests_ranges', 'lat between -90 and 90 and lng between -180 and 180 and coalesce(budget_amount, 0) <= 10000000'),
      ('request_responses', 'request_responses_lengths', 'char_length(coalesce(message, '''')) <= 1000 and coalesce(proposed_rate, 0) <= 10000000'),
      ('reviews', 'reviews_lengths', 'char_length(coalesce(comment, '''')) <= 1500'),
      ('reports', 'reports_lengths', 'char_length(reason) between 1 and 1500'),
      ('bookings', 'bookings_lengths', 'char_length(coalesce(cancel_reason, '''')) <= 1500'),
      ('provider_documents', 'provider_documents_lengths', 'char_length(file_path) <= 300 and char_length(coalesce(institution, '''')) <= 200 and char_length(coalesce(reference_number, '''')) <= 80 and (year is null or year between 1940 and 2100)'),
      ('provider_references', 'provider_references_lengths', 'char_length(name) <= 160 and char_length(relationship) <= 240 and char_length(phone) <= 24'),
      ('push_tokens', 'push_tokens_lengths', 'char_length(token) <= 300')
    ) as t(tbl, name, expr)
  loop
    execute format('alter table public.%I drop constraint if exists %I', c.tbl, c.name);
    execute format('alter table public.%I add constraint %I check (%s) not valid', c.tbl, c.name, c.expr);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. Speed
-- ---------------------------------------------------------------------------
create index if not exists request_responses_request_idx on public.request_responses (request_id, status);
create index if not exists reviews_target_idx on public.reviews (target_id, created_at desc);
create index if not exists reviews_author_idx on public.reviews (author_id);
create index if not exists reports_booking_idx on public.reports (booking_id);
create index if not exists reports_reported_idx on public.reports (reported_id);
create index if not exists reports_open_idx on public.reports (created_at desc) where not resolved;
create index if not exists favourites_provider_idx on public.favourites (provider_id);
create index if not exists providers_status_idx on public.providers (status);
create index if not exists care_requests_target_idx on public.care_requests (target_provider_id) where target_provider_id is not null;
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index if not exists messages_unread_idx on public.messages (booking_id) where read_at is null;
create index if not exists profiles_admin_idx on public.profiles (id) where is_admin;

-- The two numbers on the tab bar. Before, the app fetched every booking it ever had to add them up.
create or replace function public.my_unread()
returns table (alerts int, messages int)
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*)::int from notifications n
           where n.user_id = (select auth.uid()) and n.read_at is null and n.kind <> 'message'),
         (select count(*)::int from bookings b join messages m on m.booking_id = b.id
           where (select auth.uid()) in (b.seeker_id, b.provider_id) and m.read_at is null and m.sender_id <> (select auth.uid()));
$$;

-- Access rules, with the same meaning as before. "(select auth.uid())" and "(select public.is_admin())"
-- are worked out once per question; written plainly they were worked out again for every row, which
-- made a reviewer's list of 30,000 requests take most of a second.
drop policy if exists "booking parties read" on public.bookings;
create policy "booking parties read" on public.bookings for select to authenticated
  using (seeker_id = (select auth.uid()) or provider_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "booking parties read care log" on public.care_logs;
create policy "booking parties read care log" on public.care_logs for select to authenticated
  using (public.is_booking_party(booking_id)
         or ((select public.is_admin()) and exists (select 1 from public.reports r where r.booking_id = care_logs.booking_id)));
drop policy if exists "carer writes care log on active bookings" on public.care_logs;
create policy "carer writes care log on active bookings" on public.care_logs for insert to authenticated
  with check (author_id = (select auth.uid())
              and exists (select 1 from public.bookings b
                           where b.id = care_logs.booking_id and b.provider_id = (select auth.uid()) and b.status in ('confirmed', 'in_progress')));

drop policy if exists "plan parties read" on public.care_plans;
create policy "plan parties read" on public.care_plans for select to authenticated
  using (seeker_id = (select auth.uid()) or provider_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "seekers edit own requests" on public.care_requests;
create policy "seekers edit own requests" on public.care_requests for update to authenticated
  using (seeker_id = (select auth.uid())) with check (seeker_id = (select auth.uid()));
drop policy if exists "seekers post requests" on public.care_requests;
create policy "seekers post requests" on public.care_requests for insert to authenticated
  with check (seeker_id = (select auth.uid()));
drop policy if exists "seekers read own requests; booked provider; admins" on public.care_requests;
create policy "seekers read own requests; booked provider; admins" on public.care_requests for select to authenticated
  using (seeker_id = (select auth.uid()) or (select public.is_admin())
         or exists (select 1 from public.bookings b where b.request_id = care_requests.id and b.provider_id = (select auth.uid())));

drop policy if exists "own saved carers" on public.favourites;
create policy "own saved carers" on public.favourites for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "booking parties read messages" on public.messages;
create policy "booking parties read messages" on public.messages for select to authenticated
  using (public.is_booking_party(booking_id)
         or ((select public.is_admin()) and exists (select 1 from public.reports r where r.booking_id = messages.booking_id)));
drop policy if exists "booking parties send messages" on public.messages;
create policy "booking parties send messages" on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_booking_party(booking_id));

drop policy if exists "clear own notifications" on public.notifications;
create policy "clear own notifications" on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "mark own notifications read" on public.notifications;
create policy "mark own notifications read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "read own notifications" on public.notifications;
create policy "read own notifications" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "read own profile, current booking partners, admins" on public.profiles;
create policy "read own profile, current booking partners, admins" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin())
         or exists (select 1 from public.bookings b
                     where ((b.seeker_id = (select auth.uid()) and b.provider_id = profiles.id)
                         or (b.provider_id = (select auth.uid()) and b.seeker_id = profiles.id))
                       and public.booking_is_current(b)));
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()) and is_admin = (select public.is_admin()));

drop policy if exists "admins review documents" on public.provider_documents;
create policy "admins review documents" on public.provider_documents for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "read own documents or admin" on public.provider_documents;
create policy "read own documents or admin" on public.provider_documents for select to authenticated
  using (provider_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "remove own unverified documents" on public.provider_documents;
create policy "remove own unverified documents" on public.provider_documents for delete to authenticated
  using (provider_id = (select auth.uid()) and status <> 'verified');

drop policy if exists "add own references" on public.provider_references;
create policy "add own references" on public.provider_references for insert to authenticated
  with check (provider_id = (select auth.uid()));
drop policy if exists "admins mark references checked" on public.provider_references;
create policy "admins mark references checked" on public.provider_references for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "read own references or admin" on public.provider_references;
create policy "read own references or admin" on public.provider_references for select to authenticated
  using (provider_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "remove own references" on public.provider_references;
create policy "remove own references" on public.provider_references for delete to authenticated
  using (provider_id = (select auth.uid()));

drop policy if exists "create own provider row" on public.providers;
create policy "create own provider row" on public.providers for insert to authenticated
  with check (id = (select auth.uid()));
drop policy if exists "read own provider row or admin" on public.providers;
create policy "read own provider row or admin" on public.providers for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "update own provider row or admin" on public.providers;
create policy "update own provider row or admin" on public.providers for update to authenticated
  using (id = (select auth.uid()) or (select public.is_admin())) with check (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "read own push tokens" on public.push_tokens;
create policy "read own push tokens" on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "admins resolve reports" on public.reports;
create policy "admins resolve reports" on public.reports for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "read own reports or admin" on public.reports;
create policy "read own reports or admin" on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "read responses" on public.request_responses;
create policy "read responses" on public.request_responses for select to authenticated
  using (provider_id = (select auth.uid()) or (select public.is_admin())
         or exists (select 1 from public.care_requests r where r.id = request_responses.request_id and r.seeker_id = (select auth.uid())));

drop policy if exists "read reviews about or by me" on public.reviews;
create policy "read reviews about or by me" on public.reviews for select to authenticated
  using (author_id = (select auth.uid()) or target_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "review a completed booking" on public.reviews;
create policy "review a completed booking" on public.reviews for insert to authenticated
  with check (author_id = (select auth.uid())
              and exists (select 1 from public.bookings b
                           where b.id = reviews.booking_id and b.status = 'completed'
                             and ((b.seeker_id = (select auth.uid()) and b.provider_id = reviews.target_id)
                               or (b.provider_id = (select auth.uid()) and b.seeker_id = reviews.target_id))));

drop policy if exists "providers and admins read docs" on storage.objects;
create policy "providers and admins read docs" on storage.objects for select to authenticated
  using (bucket_id = 'provider-docs' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
drop policy if exists "users delete own avatar" on storage.objects;
create policy "users delete own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users replace own avatar" on storage.objects;
create policy "users replace own avatar" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- 12. Who may call what
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to service_role;
grant execute on function public.lotus_internal(), public.my_file_count(text), public.withdraw_my_application(),
  public.nearby_requests(uuid), public.my_unread() to authenticated;
revoke execute on function
  public.notify(uuid, text, text, text, text), public.notify_once(uuid, text, text, text, text, interval),
  public.rough_km(extensions.geography, extensions.geography), public.alert_carers(public.care_requests),
  public.book_request(public.care_requests, uuid, int), public.enforce_limit(), public.first_name(uuid),
  public.check_leaving(), public.nic_key(text)
  from authenticated;
