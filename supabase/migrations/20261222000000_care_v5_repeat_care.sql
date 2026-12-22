-- Lotus Link Care v5: reasons to keep booking in the app.
--   * Book again: a family asks a carer they know, and one tap from the carer books it.
--   * Weekly visits: one booking repeats on chosen days until either side stops it.
--   * Another carer: when a carer cancels, declines or does not come, the same
--     request goes to other carers nearby.
--   * Phone numbers, emails and chat apps are kept out of text people see before a
--     booking, and a phone number stops being shared a day after the visit ends.
--   * Carers with returning families and few late cancellations are listed higher.
-- Run after 20261218120000_care_v4_api_access.sql. It runs as one transaction in the
-- Supabase SQL Editor, so it either finishes or changes nothing.

-- ---------------------------------------------------------------------------
-- Contact details do not belong in text that is visible before a booking
-- ---------------------------------------------------------------------------
-- Keep the rules in step with src/lib/contact.ts. scripts/contact-cases.json holds
-- the examples both are tested against.
create or replace function public.has_contact_details(p_text text)
returns boolean
language plpgsql
immutable
parallel safe
set search_path = public
as $$
declare
  t text;
  w text[];
  -- Anything but digits and letters may sit between the digits of a phone number.
  sep constant text := '[^0-9a-z\u0d80-\u0dff\u0b80-\u0bff]{0,4}';
  not_letter constant text := '[^a-z\u0d80-\u0dff\u0b80-\u0bff]';
begin
  if coalesce(p_text, '') = '' then return false; end if;
  t := lower(normalize(p_text, NFKC));
  -- Invisible characters, and the box around keycap digits.
  t := regexp_replace(t, '[\u200b-\u200f\u2060\ufeff\ufe0f\u20e3]', '', 'g');
  t := translate(t, '௦௧௨௩௪௫௬௭௮௯෦෧෨෩෪෫෬෭෮෯٠١٢٣٤٥٦٧٨٩', '012345678901234567890123456789');

  -- Emails, links and chat apps.
  if t ~ '[a-z0-9._%+-]+ ?(@|\(at\)|\[at\]) ?[a-z0-9-]+ ?(\.|\(dot\)|\[dot\]) ?[a-z]{2,}'
     or t ~ '(^|[^a-z])(gmail|hotmail|yahoo ?mail)(?![a-z])'
     or t ~ 'https?://|www\.|(^|[^a-z0-9])(wa|t|fb|m)\.me(?![a-z])|[a-z0-9-]\.(com|lk|net|org|link)(?![a-z])'
     or t ~ '(^|[^a-z])(what''?s ?app|wh?ats?app?|viber|telegram|messenger|facebook|fb|instagram|insta|tiktok|imo|skype|wechat)(?![a-z])'
     or t ~ 'වට්ස|වට්සැප්|වයිබර|ෆේස්බුක්|ටෙලිග්ර|வாட்ஸ|வாட்சப்|வைபர|பேஸ்புக்|டெலிகிராம்' then
    return true;
  end if;

  -- Digits written as words, in English, Sinhala and Tamil.
  foreach w slice 1 in array array[
    ['0', 'zero|oh|binduwa|binduva|bindu|බින්දුව|බිංදුව|බින්දු|බිංදු|poojiyam|பூஜ்யம்|பூஜ்ஜியம்|பூச்சியம்|சைபர்'],
    ['1', 'one|eka|එක|onru|ondru|onnu|ஒன்று|ஒண்ணு'],
    ['2', 'two|deka|දෙක|rendu|irandu|இரண்டு|ரெண்டு'],
    ['3', 'three|thuna|tuna|තුන|moonu|moondru|மூன்று|மூணு'],
    ['4', 'four|hathara|hatara|හතර|naalu|naangu|நான்கு|நாலு'],
    ['5', 'five|paha|පහ|anju|ainthu|ஐந்து|அஞ்சு'],
    ['6', 'six|haya|හය|aaru|ஆறு'],
    ['7', 'seven|hatha|hata|හත|ezhu|elu|ஏழு'],
    ['8', 'eight|ata|අට|ettu|எட்டு'],
    ['9', 'nine|nawaya|navaya|namaya|නවය|නමය|onbathu|ombathu|ஒன்பது|ஒம்பது']
  ] loop
    t := regexp_replace(t, '(^|' || not_letter || ')(' || w[2] || ')(?=$|' || not_letter || ')', '\1' || w[1], 'g');
  end loop;
  t := regexp_replace(t, 'double ?([0-9])', '\1\1', 'g');
  t := regexp_replace(t, 'triple ?([0-9])', '\1\1\1', 'g');
  -- Letters that stand in for digits: O77, 07l.
  t := regexp_replace(t, '(^|[^a-z])o(?=[^0-9a-z]{0,2}[0-9])', '\10', 'g');
  t := regexp_replace(t, '([0-9])o(?![a-z])', '\10', 'g');
  t := regexp_replace(t, '([0-9][^0-9a-z]{0,2})[il|](?=[0-9])', '\11', 'g');

  -- Dates and times are runs of digits too, but not phone numbers.
  t := regexp_replace(t, '(?<![0-9])(0?[1-9]|[12][0-9]|3[01])[./-](0?[1-9]|1[0-2])[./-](20[0-9]{2}|[0-9]{2})(?![.-]?[0-9])', ' x ', 'g');
  t := regexp_replace(t, '(?<![0-9])20[0-9]{2}[./-](0?[1-9]|1[0-2])[./-](0?[1-9]|[12][0-9]|3[01])(?![0-9])', ' x ', 'g');
  t := regexp_replace(t, '(?<![0-9.:])([01]?[0-9]|2[0-4])[:.][0-5][0-9](?![.:]?[0-9])', ' x ', 'g');

  -- 077 123 4567 and 011 234 5678; 94 77 123 4567; +44 ...; 77 123 4567.
  return t ~ ('(^|[^0-9])0(' || sep || '[0-9]){9}')
      or t ~ ('(^|[^0-9])94' || sep || '[1-9](' || sep || '[0-9]){8}(?![0-9])')
      or t ~ ('\+(' || sep || '[0-9]){9}')
      or t ~ '(^|[^0-9,.])7[0-8][ .-]?[0-9]{3}[ .-]?[0-9]{4}(?![0-9])'
      or t ~ '(^|[^0-9,.])7[0-8][0-9][ .-][0-9]{3}[ .-][0-9]{3}(?![0-9])';
end;
$$;

-- Trigger arguments name the columns to check. Only changed text is checked, so
-- older rows can still be updated in other ways.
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
  if current_setting('lotus.internal', true) = 'on' then return new; end if;
  foreach v_col in array tg_argv loop
    if (v_new ->> v_col) is distinct from (v_old ->> v_col) and public.has_contact_details(v_new ->> v_col) then
      raise exception 'Please leave out phone numbers, emails and chat apps. You can call each other and chat here once the visit is booked.';
    end if;
  end loop;
  return new;
end;
$$;

create trigger request_responses_contact before insert or update on public.request_responses
  for each row execute function public.block_contact_details('message');
create trigger care_requests_contact before insert or update on public.care_requests
  for each row execute function public.block_contact_details('notes', 'condition', 'hospital_name');
create trigger providers_contact before insert or update on public.providers
  for each row execute function public.block_contact_details('bio', 'town');
create trigger reviews_contact before insert or update on public.reviews
  for each row execute function public.block_contact_details('comment');
create trigger profiles_contact before update on public.profiles
  for each row execute function public.block_contact_details('full_name');

-- A nine digit "rate" is a phone number. Existing rows are left alone.
alter table public.request_responses add constraint request_responses_rate_size check (proposed_rate < 10000000) not valid;
alter table public.care_requests add constraint care_requests_budget_size check (budget_amount < 10000000) not valid;
alter table public.providers add constraint providers_rate_size check (rate_hour < 10000000 and rate_day < 10000000) not valid;

-- Sign-up must not fail over a name, so a number in it is dropped instead.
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
-- Weekly visits
-- ---------------------------------------------------------------------------
-- Every visit is still its own request and booking, so arriving, care notes, chat,
-- skipping one visit and rating work as before. The plan says which days repeat and
-- the visits for the next 14 days are created ahead.
create table public.care_plans (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.profiles (id) on delete cascade,
  provider_id uuid not null references public.providers (id) on delete cascade,
  request_id uuid not null references public.care_requests (id) on delete cascade, -- the details every visit copies
  weekdays smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]), -- 0 is Sunday, in Sri Lanka
  start_time time not null,
  agreed_rate int,
  agreed_unit text,
  status text not null default 'active' check (status in ('active', 'ended')),
  ended_by uuid references public.profiles (id) on delete set null,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create index care_plans_seeker_idx on public.care_plans (seeker_id) where status = 'active';
create index care_plans_provider_idx on public.care_plans (provider_id) where status = 'active';
alter table public.care_plans enable row level security;
create policy "plan parties read" on public.care_plans for select to authenticated
  using (auth.uid() in (seeker_id, provider_id) or public.is_admin());
-- Written only through the functions below.
grant select on public.care_plans to authenticated;
grant select, insert, update, delete on public.care_plans to service_role;

alter table public.care_requests
  add column repeat_weekdays smallint[],
  add column auto_book boolean not null default false,
  add column declined_by uuid references public.providers (id) on delete set null,
  add column replaces_booking_id uuid references public.bookings (id) on delete set null,
  add constraint care_requests_repeat check (
    repeat_weekdays is null
    or (cardinality(repeat_weekdays) between 1 and 7
        and repeat_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]
        and pattern in ('one_visit', 'overnight') and days = 1)
  );
comment on column public.care_requests.repeat_weekdays is 'Weekly visits on these days (0 is Sunday, Sri Lanka time). Null for a single booking.';
comment on column public.care_requests.auto_book is 'Asked of a carer who has worked for this family: their yes at this rate books it.';
create index care_requests_replaces_idx on public.care_requests (replaces_booking_id) where replaces_booking_id is not null;

alter table public.bookings
  add column plan_id uuid references public.care_plans (id) on delete set null,
  add column visit_on date,
  add column cancelled_at timestamptz;
create unique index bookings_plan_visit_idx on public.bookings (plan_id, visit_on) where plan_id is not null;
create index if not exists bookings_seeker_idx on public.bookings (seeker_id);
create index if not exists bookings_provider_idx on public.bookings (provider_id);

create or replace function public.stamp_booking_cancel()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then new.cancelled_at := now(); end if;
  return new;
end;
$$;
create trigger bookings_cancel_time before update on public.bookings
  for each row execute function public.stamp_booking_cancel();

-- Creates the visits that are missing in the next 14 days. A skipped (cancelled)
-- visit keeps its row, so it does not come back.
create or replace function public.top_up_plan(p_plan uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  pl public.care_plans;
  v_today date := (now() at time zone 'Asia/Colombo')::date;
  v_first date;
  v_day date;
  v_start timestamptz;
  v_request uuid;
  v_added int := 0;
  v_was text := current_setting('lotus.internal', true);
begin
  select * into pl from care_plans where id = p_plan and status = 'active' for update;
  if not found then return 0; end if;
  -- No new visits while a carer is paused or suspended.
  if not exists (select 1 from providers where id = pl.provider_id and status = 'approved') then return 0; end if;
  select (start_at at time zone 'Asia/Colombo')::date into v_first from care_requests where id = pl.request_id;
  perform set_config('lotus.internal', 'on', true);
  for v_day in select g::date from generate_series(greatest(v_today, v_first + 1), v_today + 14, interval '1 day') g loop
    continue when not (extract(dow from v_day)::smallint = any (pl.weekdays));
    v_start := (v_day + pl.start_time) at time zone 'Asia/Colombo';
    continue when v_start <= now();
    continue when exists (select 1 from bookings where plan_id = pl.id and visit_on = v_day);
    insert into care_requests (seeker_id, provider_type, services, patient_label, patient_age, patient_gender, mobility, condition,
        setting, hospital_name, ward, address_line, district, lat, lng, urgency, start_at, pattern, hours_per_day, days,
        min_qualification, budget_amount, budget_unit, notes, consent_health_data, target_provider_id, status, expires_at)
      select seeker_id, provider_type, services, patient_label, patient_age, patient_gender, mobility, condition,
        setting, hospital_name, ward, address_line, district, lat, lng, 'scheduled', v_start, pattern, hours_per_day, 1,
        min_qualification, budget_amount, budget_unit, notes, consent_health_data, pl.provider_id, 'filled', v_start
      from care_requests where id = pl.request_id
      returning id into v_request;
    insert into bookings (request_id, seeker_id, provider_id, agreed_rate, agreed_unit, plan_id, visit_on)
    values (v_request, pl.seeker_id, pl.provider_id, pl.agreed_rate, pl.agreed_unit, pl.id, v_day);
    v_added := v_added + 1;
  end loop;
  perform set_config('lotus.internal', coalesce(v_was, ''), true);
  return v_added;
end;
$$;

-- The app calls this now and then, in case nobody finished a visit for a while.
create or replace function public.top_up_my_plans()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan uuid;
  v_added int := 0;
begin
  for v_plan in select id from care_plans where status = 'active' and auth.uid() in (seeker_id, provider_id) order by id loop
    v_added := v_added + public.top_up_plan(v_plan);
  end loop;
  return v_added;
end;
$$;

create or replace function public.end_care_plan(p_plan uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  pl public.care_plans;
  v_count int;
begin
  select * into pl from care_plans where id = p_plan for update;
  if pl.id is null or auth.uid() not in (pl.seeker_id, pl.provider_id) then raise exception 'Booking not found.'; end if;
  if pl.status <> 'active' then raise exception 'These weekly visits have already stopped.'; end if;
  update care_plans set status = 'ended', ended_by = auth.uid(), ended_at = now() where id = pl.id;
  -- One alert for all of them, not one for each visit.
  perform set_config('lotus.quiet', 'on', true);
  update bookings b set status = 'cancelled', cancelled_by = auth.uid(), cancel_reason = 'Weekly visits stopped'
    from care_requests r
   where r.id = b.request_id and b.plan_id = pl.id and b.status = 'confirmed' and r.start_at > now();
  get diagnostics v_count = row_count;
  perform set_config('lotus.quiet', '', true);
  perform public.notify(
    case when auth.uid() = pl.seeker_id then pl.provider_id else pl.seeker_id end,
    'booking', public.first_name(auth.uid()) || ' stopped the weekly visits',
    case when auth.uid() = pl.provider_id then 'Open Bookings to find another carer.' else 'The visits that were still to come are cancelled.' end,
    '/bookings');
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Requests: who may be asked, and how a request turns into a booking
-- ---------------------------------------------------------------------------
create or replace function public.care_request_defaults()
returns trigger
language plpgsql
as $$
begin
  -- Rows written by the functions in this file arrive complete.
  if current_setting('lotus.internal', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'open';
    new.expires_at := now() + case when new.urgency in ('asap', 'today') then interval '6 hours' else interval '48 hours' end;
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
  end if;
  return new;
end;
$$;

-- A request made to one carer now reaches them even while they are not taking new
-- nearby requests, so families they know can always ask.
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
                and st_dwithin(r.location, p.location, p.radius_km * 1000)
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
  for p in select * from providers where status = 'approved' and (r.target_provider_id is null or id = r.target_provider_id) loop
    if public.provider_matches_request(p, r) then
      perform public.notify(
        p.id, 'request', v_title,
        case when r.repeat_weekdays is not null then 'Weekly visits in '
             else initcap(replace(r.provider_type::text, '_', ' ')) || ' needed in ' end
          || r.district || ', ' || round((st_distance(r.location, p.location) / 1000)::numeric, 1) || ' km away',
        '/job/' || r.id
      );
    end if;
  end loop;
end;
$$;

create or replace function public.after_request_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- The visits a weekly plan creates are booked already.
  if new.status = 'open' then perform public.alert_carers(new); end if;
  return new;
end;
$$;

create or replace function public.after_request_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider uuid;
begin
  if new.status <> 'open' or old.status <> 'open' or current_setting('lotus.internal', true) = 'on' then return new; end if;
  for v_provider in select provider_id from request_responses where request_id = new.id and status = 'interested' loop
    perform public.notify(v_provider, 'request', 'Request updated',
      public.first_name(new.seeker_id) || ' changed the details. Check it still suits you.', '/job/' || new.id);
  end loop;
  return new;
end;
$$;

create or replace function public.after_response_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seeker uuid;
begin
  if current_setting('lotus.quiet', true) = 'on' then return new; end if;
  select seeker_id into v_seeker from care_requests where id = new.request_id;
  perform public.notify(
    v_seeker, 'response', public.first_name(new.provider_id) || ' can help',
    coalesce(nullif(new.message, ''), 'Open your request to see their profile and choose.'),
    '/request/' || new.request_id
  );
  return new;
end;
$$;

-- The one place a request becomes a booking. The caller has checked and locked it.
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

create or replace function public.choose_provider(p_response uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  rr public.request_responses;
  r public.care_requests;
  v_booking uuid;
  other uuid;
begin
  select * into rr from request_responses where id = p_response for update;
  select * into r from care_requests where id = rr.request_id for update;
  if r.id is null or r.seeker_id <> auth.uid() then raise exception 'Request not found.'; end if;
  if r.status <> 'open' then raise exception 'This request is no longer open.'; end if;
  if rr.status <> 'interested' then raise exception 'This person is no longer available.'; end if;

  for other in select provider_id from request_responses where request_id = r.id and status = 'interested' and id <> rr.id loop
    perform public.notify(other, 'filled', 'Request filled', 'The family chose another carer this time.', null);
  end loop;
  v_booking := public.book_request(r, rr.provider_id, coalesce(rr.proposed_rate, r.budget_amount));
  perform public.notify(rr.provider_id, 'booked', 'You have a new booking',
    public.first_name(r.seeker_id) || ' chose you. Their number and address are now in the booking.', '/booking/' || v_booking);
  return v_booking;
end;
$$;

-- Offering to help. When a family books a carer they know again, the carer's yes at
-- the family's rate books it. A higher rate goes back to the family as an offer.
create or replace function public.respond_to_request(
  p_request uuid,
  p_message text default '',
  p_rate int default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.providers;
  r public.care_requests;
  v_id uuid;
  v_booking uuid;
  v_auto boolean;
begin
  select * into p from providers where id = auth.uid();
  select * into r from care_requests where id = p_request for update;
  if p.id is null or r.id is null or not public.provider_matches_request(p, r) then
    raise exception 'This request is no longer available to you.';
  end if;
  v_auto := r.auto_book and r.target_provider_id = p.id and r.budget_amount is not null
            and coalesce(p_rate, r.budget_amount) <= r.budget_amount;
  if v_auto then perform set_config('lotus.quiet', 'on', true); end if;
  insert into request_responses (request_id, provider_id, message, proposed_rate, status)
  values (p_request, p.id, coalesce(p_message, ''), p_rate, 'interested')
  on conflict (request_id, provider_id)
  do update set message = excluded.message, proposed_rate = excluded.proposed_rate, status = 'interested'
  returning id into v_id;
  if v_auto then
    perform set_config('lotus.quiet', '', true);
    v_booking := public.book_request(r, p.id, coalesce(p_rate, r.budget_amount));
    perform public.notify(r.seeker_id, 'booked', public.first_name(p.id) || ' said yes',
      case when r.repeat_weekdays is not null then 'Your weekly visits are booked.' else 'The visit is booked.' end, '/booking/' || v_booking);
  end if;
  return v_id;
end;
$$;

-- A carer who was asked directly says no, so the family is not left waiting.
create or replace function public.decline_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.care_requests;
begin
  select * into r from care_requests where id = p_request for update;
  if r.id is null or auth.uid() is null or r.target_provider_id is distinct from auth.uid() or r.status <> 'open' or r.declined_by is not null then
    raise exception 'This request is no longer available to you.';
  end if;
  perform set_config('lotus.internal', 'on', true);
  update request_responses set status = 'withdrawn' where request_id = r.id and provider_id = auth.uid() and status = 'interested';
  update care_requests set declined_by = auth.uid() where id = r.id;
  perform public.notify(r.seeker_id, 'booking', public.first_name(auth.uid()) || ' can''t come this time',
    'Open your request to ask other carers nearby.', '/request/' || r.id);
end;
$$;

-- The family sends a request made to one carer to everyone nearby.
create or replace function public.open_request_to_all(p_request uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.care_requests;
begin
  select * into r from care_requests where id = p_request for update;
  if r.id is null or r.seeker_id is distinct from auth.uid() then raise exception 'Request not found.'; end if;
  if r.status <> 'open' then raise exception 'This request is no longer open.'; end if;
  if r.target_provider_id is null then return; end if;
  if r.start_at <= now() then raise exception 'That time has passed. Pick a later time.'; end if;
  perform set_config('lotus.internal', 'on', true);
  update care_requests
     set target_provider_id = null, auto_book = false,
         expires_at = now() + case when urgency in ('asap', 'today') then interval '6 hours' else interval '48 hours' end
   where id = r.id
   returning * into r;
  perform public.alert_carers(r);
end;
$$;

-- ---------------------------------------------------------------------------
-- Another carer, when the booked one cancelled or did not come
-- ---------------------------------------------------------------------------
create or replace function public.replace_carer(p_booking uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  r public.care_requests;
  v_plan public.care_plans;
  v_repeat smallint[];
  v_start timestamptz;
  v_urgency text;
  v_id uuid;
begin
  select * into b from bookings where id = p_booking for update;
  if b.id is null or b.seeker_id is distinct from auth.uid() then raise exception 'Booking not found.'; end if;
  if b.status not in ('confirmed', 'cancelled') then raise exception 'This visit has already started.'; end if;
  select * into r from care_requests where id = b.request_id;
  if r.start_at < now() - interval '1 day' then raise exception 'That visit is in the past. Post a new request instead.'; end if;
  select * into v_plan from care_plans where id = b.plan_id;
  -- When the carer stopped the weekly visits, the new carer is asked for all of them.
  if v_plan.status = 'ended' and v_plan.ended_by is distinct from v_plan.seeker_id then v_repeat := v_plan.weekdays; end if;

  -- Asked twice, it is still one request.
  select x.id into v_id from care_requests x join bookings y on y.id = x.replaces_booking_id
   where (y.id = b.id or (v_repeat is not null and y.plan_id = b.plan_id and x.repeat_weekdays is not null))
     and (x.status = 'filled' or (x.status = 'open' and x.expires_at > now()))
   order by x.created_at desc limit 1;
  if v_id is not null then return v_id; end if;

  if b.status = 'confirmed' then
    update bookings set status = 'cancelled', cancelled_by = auth.uid(), cancel_reason = 'Carer did not come' where id = b.id;
  end if;
  v_start := greatest(r.start_at, date_trunc('minute', now()) + interval '1 hour');
  v_urgency := case when v_start < now() + interval '3 hours' then 'asap' when v_start < now() + interval '12 hours' then 'today' else 'scheduled' end;
  perform set_config('lotus.internal', 'on', true);
  insert into care_requests (seeker_id, provider_type, services, patient_label, patient_age, patient_gender, mobility, condition,
      setting, hospital_name, ward, address_line, district, lat, lng, urgency, start_at, pattern, hours_per_day, days,
      pref_gender, pref_language, min_qualification, budget_amount, budget_unit, notes, consent_health_data,
      repeat_weekdays, replaces_booking_id, status, expires_at)
  values (r.seeker_id, r.provider_type, r.services, r.patient_label, r.patient_age, r.patient_gender, r.mobility, r.condition,
      r.setting, r.hospital_name, r.ward, r.address_line, r.district, r.lat, r.lng, v_urgency, v_start, r.pattern, r.hours_per_day, r.days,
      r.pref_gender, r.pref_language, r.min_qualification, coalesce(b.agreed_rate, r.budget_amount), coalesce(b.agreed_unit, r.budget_unit), r.notes, r.consent_health_data,
      v_repeat, b.id, 'open', now() + case when v_urgency = 'scheduled' then interval '48 hours' else interval '6 hours' end)
  returning id into v_id;
  return v_id;
end;
$$;

-- Status alerts. New: quiet while a whole plan stops, a pointer to another carer when
-- the carer cancels, and the next weekly visits after each one ends.
create or replace function public.after_booking_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = old.status then return new; end if;
  if new.status in ('completed', 'cancelled') then
    delete from visit_locations where booking_id = new.id;
    if new.plan_id is not null then perform public.top_up_plan(new.plan_id); end if;
  end if;
  if current_setting('lotus.quiet', true) = 'on' then return new; end if;
  if new.status = 'in_progress' then
    perform public.notify(new.seeker_id, 'booking', public.first_name(new.provider_id) || ' has arrived', 'The visit has started.', '/booking/' || new.id);
  elsif new.status = 'completed' then
    perform public.notify(new.seeker_id, 'booking', 'Visit finished',
      'Please confirm the visit finished and rate ' || public.first_name(new.provider_id) || '.', '/booking/' || new.id);
  elsif new.status = 'cancelled' and new.cancelled_by = new.provider_id then
    perform public.notify(new.seeker_id, 'booking', public.first_name(new.provider_id) || ' can''t come',
      'Open the booking to find another carer.', '/booking/' || new.id);
  elsif new.status = 'cancelled' then
    perform public.notify(new.provider_id, 'booking', 'Booking cancelled', coalesce(new.cancel_reason, ''), '/booking/' || new.id);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Phone numbers are shared for the visit, not for good
-- ---------------------------------------------------------------------------
create or replace function public.booking_is_current(b public.bookings)
returns boolean
language sql
stable
set search_path = public
as $$
  select b.status in ('confirmed', 'in_progress') or (b.status = 'completed' and b.completed_at > now() - interval '1 day');
$$;

-- The other person on a booking. The name and photo stay; the numbers do not.
create or replace function public.booking_contact(p_booking uuid)
returns table (id uuid, full_name text, avatar_url text, phone text, emergency_name text, emergency_phone text)
language sql
stable
security definer
set search_path = public
as $$
  select o.id, o.full_name, o.avatar_url,
         case when public.booking_is_current(b) then o.phone end,
         case when public.booking_is_current(b) then o.emergency_name end,
         case when public.booking_is_current(b) then o.emergency_phone end
  from bookings b
  join profiles o on o.id = case when b.provider_id = auth.uid() then b.seeker_id else b.provider_id end
  where b.id = p_booking and auth.uid() in (b.seeker_id, b.provider_id);
$$;

drop policy "read own profile, booking partners, admins" on public.profiles;
create policy "read own profile, current booking partners, admins" on public.profiles for select to authenticated
  using (
    id = auth.uid() or public.is_admin()
    or exists (
      select 1 from public.bookings b
      where ((b.seeker_id = auth.uid() and b.provider_id = profiles.id)
          or (b.provider_id = auth.uid() and b.seeker_id = profiles.id))
        and public.booking_is_current(b)
    )
  );

-- A carer's own row holds their NIC number, birth date and exact home. Families only
-- ever need the public profile from search_providers(), so a booking no longer opens it.
drop policy "read own provider row or admin" on public.providers;
create policy "read own provider row or admin" on public.providers for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- Lists: weekly visits, returning families, and who is worth showing first
-- ---------------------------------------------------------------------------
drop function public.nearby_requests();
create function public.nearby_requests()
returns table (
  id uuid,
  provider_type public.provider_type,
  services text[],
  patient_age int,
  patient_gender text,
  mobility text,
  condition text,
  setting text,
  hospital_name text,
  district text,
  distance_km numeric,
  urgency text,
  start_at timestamptz,
  pattern text,
  hours_per_day int,
  days int,
  min_qualification text,
  budget_amount int,
  budget_unit text,
  notes text,
  expires_at timestamptz,
  created_at timestamptz,
  my_response public.response_status,
  is_direct boolean,
  response_count int,
  repeat_weekdays smallint[],
  auto_book boolean,
  known_family text          -- first name, only for a family this carer has worked for who asked them
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select r.id, r.provider_type, r.services, r.patient_age, r.patient_gender, r.mobility, r.condition,
         r.setting, r.hospital_name, r.district,
         round((st_distance(r.location, p.location) / 1000)::numeric, 1) as distance_km,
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
  join care_requests r on public.provider_matches_request(p, r)
  left join request_responses rr on rr.request_id = r.id and rr.provider_id = p.id
  where p.id = auth.uid()
  order by r.target_provider_id is not null desc, (r.urgency = 'asap') desc, distance_km asc, r.created_at desc;
$$;

drop function public.my_bookings();
create function public.my_bookings()
returns table (
  id uuid,
  request_id uuid,
  role text,
  status public.booking_status,
  other_id uuid,
  other_name text,
  other_avatar text,
  provider_type public.provider_type,
  services text[],
  start_at timestamptz,
  pattern text,
  days int,
  district text,
  setting text,
  hospital_name text,
  agreed_rate int,
  agreed_unit text,
  unread int,
  last_message text,
  last_message_at timestamptz,
  created_at timestamptz,
  hours_per_day int,
  plan_id uuid,
  repeat_weekdays smallint[],   -- while the weekly visits go on
  carer_cancelled boolean,
  replaced boolean              -- another carer has been asked or booked
)
language sql
stable
security definer
set search_path = public
as $$
  select b.id, b.request_id,
         case when b.provider_id = auth.uid() then 'carer' else 'family' end,
         b.status,
         case when b.provider_id = auth.uid() then b.seeker_id else b.provider_id end,
         o.full_name, o.avatar_url,
         r.provider_type, r.services, r.start_at, r.pattern, r.days, r.district, r.setting, r.hospital_name,
         b.agreed_rate, b.agreed_unit,
         (select count(*)::int from messages m where m.booking_id = b.id and m.sender_id <> auth.uid() and m.read_at is null),
         lm.body, lm.created_at, b.created_at,
         r.hours_per_day, b.plan_id,
         case when pl.status = 'active' then pl.weekdays end,
         b.status = 'cancelled' and b.cancelled_by is not distinct from b.provider_id,
         exists (select 1 from care_requests x join bookings y on y.id = x.replaces_booking_id
                  where (y.id = b.id or (pl.status = 'ended' and y.plan_id = b.plan_id and x.repeat_weekdays is not null))
                    and (x.status = 'filled' or (x.status = 'open' and x.expires_at > now())))
  from bookings b
  join care_requests r on r.id = b.request_id
  join profiles o on o.id = case when b.provider_id = auth.uid() then b.seeker_id else b.provider_id end
  left join care_plans pl on pl.id = b.plan_id
  left join lateral (select body, created_at from messages m where m.booking_id = b.id order by created_at desc limit 1) lm on true
  where auth.uid() in (b.seeker_id, b.provider_id)
  order by case b.status when 'in_progress' then 0 when 'confirmed' then 1 else 2 end, r.start_at desc;
$$;

-- What a carer's visits in the app say about them. Returning families have had two
-- or more finished visits; a late cancellation is less than 12 hours before a visit,
-- counted for 90 days.
create or replace function public.provider_track_record(p_provider uuid)
returns table (completed_jobs int, repeat_families int, late_cancels int)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*)::int from bookings where provider_id = p_provider and status = 'completed'),
    (select count(*)::int from (select 1 from bookings where provider_id = p_provider and status = 'completed'
                                 group by seeker_id having count(*) > 1) f),
    (select count(*)::int from bookings b join care_requests r on r.id = b.request_id
      where b.provider_id = p_provider and b.status = 'cancelled' and b.cancelled_by = b.provider_id
        and b.cancelled_at > now() - interval '90 days' and b.cancelled_at > r.start_at - interval '12 hours');
$$;

drop function public.search_providers(public.provider_type, text, text, numeric, text, text, double precision, double precision, boolean, uuid);
create function public.search_providers(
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
  id uuid,
  full_name text,
  avatar_url text,
  types public.provider_type[],
  gender text,
  age int,
  district text,
  town text,
  languages text[],
  years_experience int,
  bio text,
  services text[],
  rate_hour int,
  rate_day int,
  live_in boolean,
  overnight boolean,
  available_now boolean,
  rating_avg numeric,
  rating_count int,
  badges text[],
  level text,
  distance_km numeric,
  completed_jobs int,
  is_saved boolean,
  repeat_families int,
  late_cancels int,
  my_last_booking uuid       -- my latest finished visit with this carer, to book again from
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select p.id,
         split_part(pr.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(pr.full_name, ' ', 2), ''), 1) || '.', ''),
         pr.avatar_url, p.types, p.gender, extract(year from age(p.date_of_birth))::int, p.district, p.town,
         p.languages, p.years_experience, p.bio, p.services, p.rate_hour, p.rate_day, p.live_in, p.overnight,
         p.available_now, p.rating_avg, p.rating_count,
         bd.badges, public.provider_level(p.id),
         case when p_lat is null or p_lng is null or p.location is null then null
              else round((st_distance(p.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography) / 1000)::numeric, 1) end,
         tr.completed_jobs,
         exists (select 1 from favourites f where f.user_id = auth.uid() and f.provider_id = p.id),
         tr.repeat_families, tr.late_cancels,
         (select b.id from bookings b where b.seeker_id = auth.uid() and b.provider_id = p.id and b.status = 'completed'
           order by b.completed_at desc limit 1)
  from providers p
  join profiles pr on pr.id = p.id
  cross join lateral public.provider_track_record(p.id) tr
  cross join lateral (select public.provider_badges(p.id) as badges) bd
  where p.status = 'approved'
    and (p_id is null or p.id = p_id)
    and (p_type is null or p_type = any (p.types))
    and (p_district is null or p.district = p_district)
    and (p_gender is null or p.gender = p_gender)
    and (p_language is null or p_language = any (p.languages))
    and p.rating_avg >= coalesce(p_min_rating, 0)
    and (not p_only_saved or exists (select 1 from favourites f where f.user_id = auth.uid() and f.provider_id = p.id))
    and (p_query is null or p_query = ''
         or pr.full_name ilike '%' || p_query || '%' or p.bio ilike '%' || p_query || '%' or p.town ilike '%' || p_query || '%'
         or exists (select 1 from unnest(p.services) s where replace(s, '_', ' ') ilike '%' || p_query || '%'))
  order by p.available_now desc,
           -- Ratings count for more as they add up; checks, visits here and returning families help; late cancellations cost.
           (p.rating_avg * p.rating_count + 4.0 * 5) / (p.rating_count + 5)
             + 0.10 * cardinality(bd.badges)
             + 0.01 * least(tr.completed_jobs, 50)
             + 0.05 * least(tr.repeat_families, 10)
             - 0.20 * least(tr.late_cancels, 5) desc,
           p.rating_count desc
  limit 100;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.top_up_my_plans(), public.end_care_plan(uuid), public.decline_request(uuid), public.open_request_to_all(uuid),
  public.replace_carer(uuid), public.booking_contact(uuid), public.booking_is_current(public.bookings),
  public.nearby_requests(), public.my_bookings(), public.has_contact_details(text),
  public.search_providers(public.provider_type, text, text, numeric, text, text, double precision, double precision, boolean, uuid)
  to authenticated;
grant execute on all functions in schema public to service_role;

-- Only the database's own functions send alerts, look up names or make bookings.
-- Earlier migrations left notify() open, so a signed-in person could have sent
-- anyone an alert with any text in it.
revoke execute on function
  public.notify(uuid, text, text, text, text), public.first_name(uuid), public.alert_carers(public.care_requests),
  public.book_request(public.care_requests, uuid, int), public.top_up_plan(uuid), public.provider_track_record(uuid)
  from authenticated;
