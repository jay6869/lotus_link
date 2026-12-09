-- Lotus Link Care: care workers, patient attendants and helpers.
-- Spec: https://claude.ai/artifact/UHqR7YVzN38dBpUTz3zQrY
--
-- Run with `npx supabase db push` (linked project) or paste into the
-- Supabase SQL editor. Safe to run once on an empty project.

create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.provider_type as enum ('care_worker', 'attendant', 'helper');
create type public.application_status as enum (
  'draft', 'submitted', 'under_review', 'changes_requested', 'approved', 'rejected', 'suspended'
);
create type public.doc_kind as enum (
  'qualification', 'nic_front', 'nic_back', 'selfie', 'gn_certificate', 'police_clearance'
);
create type public.doc_status as enum ('pending', 'verified', 'rejected');
create type public.request_status as enum ('open', 'filled', 'cancelled', 'expired');
create type public.response_status as enum ('interested', 'withdrawn', 'chosen', 'not_chosen');
create type public.booking_status as enum ('confirmed', 'in_progress', 'completed', 'cancelled');

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- ---------------------------------------------------------------------------
-- Qualification catalogue
-- ---------------------------------------------------------------------------
create table public.qualification_types (
  code text primary key,
  name text not null,
  issuer text not null,
  counts_for public.provider_type[] not null,
  is_professional boolean not null default false, -- satisfies the care worker requirement
  is_nurse_registration boolean not null default false,
  needs_number boolean not null default false,
  badge text,
  sort int not null default 100
);

insert into public.qualification_types
  (code, name, issuer, counts_for, is_professional, is_nurse_registration, needs_number, badge, sort)
values
  ('nvq_caregiver_l3', 'NVQ Level 3 Caregiver (Elder / General)', 'TVEC accredited centre', '{care_worker,attendant}', true, false, true, 'Qualified caregiver', 10),
  ('nvq_caregiver_l4', 'NVQ Level 4 Caregiver / Nursing Assistant', 'TVEC accredited centre', '{care_worker,attendant}', true, false, true, 'Qualified caregiver', 11),
  ('nvq_elder_care_assistant', 'NVQ Elder Care Assistant', 'TVEC accredited centre', '{care_worker,attendant}', true, false, true, 'Qualified caregiver', 12),
  ('nvq_child_care', 'NVQ Child Caregiver / Advanced Certificate in Child Care', 'TVEC, University of Colombo', '{care_worker}', true, false, false, 'Qualified caregiver', 13),
  ('slbfe_caregiver', 'SLBFE caregiver training certificate', 'Sri Lanka Bureau of Foreign Employment', '{care_worker,attendant}', true, false, false, 'Qualified caregiver', 14),
  ('ayurveda_caregiving', 'Advance Certificate in Ayurveda Care Giving', 'University of Colombo, Faculty of Indigenous Medicine', '{care_worker}', true, false, false, 'Qualified caregiver', 15),
  ('caregiver_certificate', 'Caregiver certificate course (private or university)', 'Private institute or university', '{care_worker,attendant}', true, false, false, 'Qualified caregiver', 16),
  ('diploma_nursing', 'Diploma in Nursing (3 years)', 'Government or private school of nursing', '{care_worker}', true, false, false, 'Trained nurse', 20),
  ('bsc_nursing', 'BSc Nursing', 'State or private university', '{care_worker}', true, false, false, 'Trained nurse', 21),
  ('slnc_registration', 'Sri Lanka Nursing Council registration', 'Sri Lanka Nursing Council', '{care_worker}', true, true, true, 'Registered nurse', 22),
  ('slmc_allied_health', 'SLMC registration (midwife or allied health)', 'Sri Lanka Medical Council', '{care_worker}', true, true, true, 'SLMC registered', 23),
  ('first_aid', 'First aid certificate', 'Sri Lanka Red Cross Society, St John Ambulance', '{care_worker,attendant,helper}', false, false, false, 'First aid', 30),
  ('bls', 'Basic Life Support (BLS)', 'Hospital or training centre', '{care_worker,attendant,helper}', false, false, false, 'First aid', 31),
  ('hospital_experience', 'Hospital attendant experience letter', 'Hospital or nursing home', '{attendant}', false, false, false, 'Hospital experience', 40),
  ('housekeeping', 'Housekeeping / domestic worker certificate', 'NVQ or SLBFE', '{helper}', false, false, false, 'Trained housekeeper', 50),
  ('driving_licence', 'Driving licence', 'Department of Motor Traffic', '{helper}', false, false, true, 'Driver', 51),
  ('other', 'Other certificate', 'Enter the institute name', '{care_worker,attendant,helper}', false, false, false, null, 99);

-- ---------------------------------------------------------------------------
-- Providers (the application + public profile)
-- ---------------------------------------------------------------------------
create table public.providers (
  id uuid primary key references public.profiles (id) on delete cascade,
  types public.provider_type[] not null default '{}',
  nic text not null default '',
  gender text check (gender in ('female', 'male')),
  date_of_birth date,
  languages text[] not null default '{}',
  district text not null default '',
  town text not null default '',
  lat double precision,
  lng double precision,
  location extensions.geography(point, 4326)
    generated always as (
      case when lat is null or lng is null then null
      else extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography end
    ) stored,
  radius_km int not null default 10 check (radius_km between 1 and 100),
  years_experience int not null default 0 check (years_experience >= 0),
  bio text not null default '',
  services text[] not null default '{}',
  rate_hour int check (rate_hour >= 0),
  rate_day int check (rate_day >= 0),
  live_in boolean not null default false,
  overnight boolean not null default false,
  available_now boolean not null default true,
  status public.application_status not null default 'draft',
  review_note text,
  submitted_at timestamptz,
  approved_at timestamptz,
  rating_avg numeric(3, 2) not null default 0,
  rating_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index providers_location_idx on public.providers using gist (location);

create table public.provider_documents (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers (id) on delete cascade,
  kind public.doc_kind not null,
  qualification_code text references public.qualification_types (code),
  institution text,
  year int,
  reference_number text,
  file_path text not null,
  status public.doc_status not null default 'pending',
  review_note text,
  created_at timestamptz not null default now(),
  check ((kind = 'qualification') = (qualification_code is not null))
);

create table public.provider_references (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers (id) on delete cascade,
  name text not null,
  relationship text not null,
  phone text not null,
  checked boolean not null default false,
  created_at timestamptz not null default now()
);

-- Providers may edit their own row, but not the review fields.
create or replace function public.protect_provider_review_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if public.is_admin() or current_setting('lotus.internal', true) = 'on' then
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
    -- Changing what you offer after approval sends the application back to review.
    if old.status = 'approved' and new.types is distinct from old.types then
      new.status := 'submitted';
      new.submitted_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger providers_protect
  before insert or update on public.providers
  for each row execute function public.protect_provider_review_fields();

-- Documents: owners can add, but only admins can change review status.
create or replace function public.protect_document_review_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.review_note := null;
  else
    new.status := old.status;
    new.review_note := old.review_note;
  end if;
  return new;
end;
$$;

create trigger provider_documents_protect
  before insert or update on public.provider_documents
  for each row execute function public.protect_document_review_fields();

-- Badges come only from verified documents.
create or replace function public.provider_badges(p_provider uuid)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select array_remove(array[
    case when exists (select 1 from provider_documents d where d.provider_id = p_provider and d.kind = 'nic_front' and d.status = 'verified')
          and exists (select 1 from provider_documents d where d.provider_id = p_provider and d.kind = 'selfie' and d.status = 'verified')
         then 'ID verified' end,
    case when exists (select 1 from provider_documents d where d.provider_id = p_provider and d.kind = 'police_clearance' and d.status = 'verified')
         then 'Police cleared' end
  ], null)
  || coalesce((
    select array_agg(distinct q.badge order by q.badge)
    from provider_documents d
    join qualification_types q on q.code = d.qualification_code
    where d.provider_id = p_provider and d.status = 'verified' and q.badge is not null
  ), '{}');
$$;

-- What the current provider is cleared for, used by matching.
create or replace function public.provider_level(p_provider uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (
      select 1 from provider_documents d join qualification_types q on q.code = d.qualification_code
      where d.provider_id = p_provider and d.status = 'verified' and q.is_nurse_registration
    ) then 'nurse'
    when exists (
      select 1 from provider_documents d join qualification_types q on q.code = d.qualification_code
      where d.provider_id = p_provider and d.status = 'verified' and q.is_professional
    ) then 'caregiver'
    else 'any'
  end;
$$;

-- Checks the application has what its types need, then submits it.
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
  return 'submitted';
end;
$$;

-- Reviewer actions.
create or replace function public.admin_review_application(
  p_provider uuid,
  p_decision public.application_status,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only reviewers can do this.'; end if;
  if p_decision not in ('under_review', 'changes_requested', 'approved', 'rejected', 'suspended') then
    raise exception 'Not a review decision: %', p_decision;
  end if;
  update providers
     set status = p_decision,
         review_note = p_note,
         approved_at = case when p_decision = 'approved' then now() else approved_at end
   where id = p_provider;
end;
$$;

-- ---------------------------------------------------------------------------
-- Care requests ("alerts") and responses
-- ---------------------------------------------------------------------------
create table public.care_requests (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.profiles (id) on delete cascade,
  provider_type public.provider_type not null,
  services text[] not null default '{}',
  patient_label text not null default '',      -- first name or initials
  patient_age int check (patient_age between 0 and 120),
  patient_gender text check (patient_gender in ('female', 'male')),
  mobility text check (mobility in ('independent', 'needs_help', 'bedridden')),
  condition text not null default '',
  setting text not null default 'home' check (setting in ('home', 'hospital')),
  hospital_name text,
  ward text,                                     -- private until booked
  address_line text,                             -- private until booked
  district text not null,
  lat double precision not null,
  lng double precision not null,
  location extensions.geography(point, 4326)
    generated always as (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) stored,
  urgency text not null default 'scheduled' check (urgency in ('asap', 'today', 'scheduled')),
  start_at timestamptz not null,
  pattern text not null default 'one_visit' check (pattern in ('one_visit', 'daily_hours', 'overnight', 'live_in')),
  hours_per_day int check (hours_per_day between 1 and 24),
  days int not null default 1 check (days between 1 and 365),
  pref_gender text check (pref_gender in ('female', 'male')),
  pref_language text check (pref_language in ('sinhala', 'tamil', 'english')),
  min_qualification text not null default 'any' check (min_qualification in ('any', 'caregiver', 'nurse')),
  budget_amount int check (budget_amount >= 0),
  budget_unit text check (budget_unit in ('hour', 'day', 'total')),
  notes text not null default '',
  consent_health_data boolean not null default false check (consent_health_data),
  status public.request_status not null default 'open',
  expires_at timestamptz not null default now() + interval '48 hours',
  created_at timestamptz not null default now()
);

create index care_requests_location_idx on public.care_requests using gist (location);
create index care_requests_open_idx on public.care_requests (status, expires_at);

create or replace function public.care_request_defaults()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'open';
    new.expires_at := now() + case when new.urgency in ('asap', 'today') then interval '6 hours' else interval '48 hours' end;
  elsif current_setting('lotus.internal', true) is distinct from 'on' then
    -- Seekers can only cancel; filling happens through choose_provider().
    if new.status <> old.status and not (old.status = 'open' and new.status = 'cancelled') then
      raise exception 'You can only cancel an open request.';
    end if;
  end if;
  return new;
end;
$$;

create trigger care_requests_defaults
  before insert or update on public.care_requests
  for each row execute function public.care_request_defaults();

create table public.request_responses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.care_requests (id) on delete cascade,
  provider_id uuid not null references public.providers (id) on delete cascade,
  message text not null default '',
  proposed_rate int check (proposed_rate >= 0),
  status public.response_status not null default 'interested',
  created_at timestamptz not null default now(),
  unique (request_id, provider_id)
);

-- Can this provider take this request? Shared by the feed and respond().
create or replace function public.provider_matches_request(p public.providers, r public.care_requests)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select p.status = 'approved'
     and p.available_now
     and r.status = 'open'
     and r.expires_at > now()
     and r.seeker_id <> p.id
     and r.provider_type = any (p.types)
     and p.location is not null
     and st_dwithin(r.location, p.location, p.radius_km * 1000)
     and (r.pref_gender is null or r.pref_gender = p.gender)
     and (r.pref_language is null or r.pref_language = any (p.languages))
     and case r.min_qualification
           when 'any' then true
           when 'caregiver' then public.provider_level(p.id) in ('caregiver', 'nurse')
           when 'nurse' then public.provider_level(p.id) = 'nurse'
         end;
$$;

-- The provider's feed. Never returns the address, ward or patient name.
create or replace function public.nearby_requests()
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
  my_response public.response_status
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
         rr.status as my_response
  from providers p
  join care_requests r on public.provider_matches_request(p, r)
  left join request_responses rr on rr.request_id = r.id and rr.provider_id = p.id
  where p.id = auth.uid()
  order by (r.urgency = 'asap') desc, distance_km asc, r.created_at desc;
$$;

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
begin
  select * into p from providers where id = auth.uid();
  select * into r from care_requests where id = p_request;
  if p.id is null or r.id is null or not public.provider_matches_request(p, r) then
    raise exception 'This request is no longer available to you.';
  end if;
  insert into request_responses (request_id, provider_id, message, proposed_rate, status)
  values (p_request, p.id, coalesce(p_message, ''), p_rate, 'interested')
  on conflict (request_id, provider_id)
  do update set message = excluded.message, proposed_rate = excluded.proposed_rate, status = 'interested'
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.withdraw_response(p_request uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update request_responses set status = 'withdrawn'
  where request_id = p_request and provider_id = auth.uid() and status = 'interested';
$$;

-- For the seeker: who responded, with public profile fields only.
create or replace function public.request_responders(p_request uuid)
returns table (
  response_id uuid,
  provider_id uuid,
  full_name text,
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
  rating_avg numeric,
  rating_count int,
  badges text[],
  distance_km numeric,
  message text,
  proposed_rate int,
  status public.response_status,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select rr.id, p.id, split_part(pr.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(pr.full_name, ' ', 2), ''), 1) || '.', ''),
         p.gender, extract(year from age(p.date_of_birth))::int, p.district, p.town, p.languages,
         p.years_experience, p.bio, p.services, p.rate_hour, p.rate_day, p.rating_avg, p.rating_count,
         public.provider_badges(p.id),
         round((st_distance(r.location, p.location) / 1000)::numeric, 1),
         rr.message, rr.proposed_rate, rr.status, rr.created_at
  from care_requests r
  join request_responses rr on rr.request_id = r.id and rr.status in ('interested', 'chosen')
  join providers p on p.id = rr.provider_id
  join profiles pr on pr.id = p.id
  where r.id = p_request and r.seeker_id = auth.uid()
  order by cardinality(public.provider_badges(p.id)) desc, p.rating_avg desc, 17 asc;
$$;

-- ---------------------------------------------------------------------------
-- Bookings, reviews, reports
-- ---------------------------------------------------------------------------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.care_requests (id) on delete cascade,
  seeker_id uuid not null references public.profiles (id),
  provider_id uuid not null references public.providers (id),
  agreed_rate int,
  agreed_unit text,
  status public.booking_status not null default 'confirmed',
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_by uuid references public.profiles (id),
  cancel_reason text,
  created_at timestamptz not null default now()
);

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
begin
  select * into rr from request_responses where id = p_response for update;
  select * into r from care_requests where id = rr.request_id for update;
  if r.id is null or r.seeker_id <> auth.uid() then raise exception 'Request not found.'; end if;
  if r.status <> 'open' then raise exception 'This request is no longer open.'; end if;
  if rr.status <> 'interested' then raise exception 'This person is no longer available.'; end if;

  perform set_config('lotus.internal', 'on', true);
  update request_responses set status = case when id = rr.id then 'chosen'::response_status else 'not_chosen'::response_status end
   where request_id = r.id and status = 'interested';
  update care_requests set status = 'filled' where id = r.id;
  insert into bookings (request_id, seeker_id, provider_id, agreed_rate, agreed_unit)
  values (r.id, r.seeker_id, rr.provider_id, coalesce(rr.proposed_rate, r.budget_amount), r.budget_unit)
  returning id into v_booking;
  return v_booking;
end;
$$;

create or replace function public.update_booking(p_booking uuid, p_action text, p_reason text default null)
returns public.booking_status
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
begin
  select * into b from bookings where id = p_booking for update;
  if b.id is null or auth.uid() not in (b.seeker_id, b.provider_id) then raise exception 'Booking not found.'; end if;

  if p_action = 'start' and auth.uid() = b.provider_id and b.status = 'confirmed' then
    update bookings set status = 'in_progress', started_at = now() where id = b.id;
  elsif p_action = 'finish' and auth.uid() = b.provider_id and b.status = 'in_progress' then
    update bookings set status = 'completed', completed_at = now() where id = b.id;
  elsif p_action = 'cancel' and b.status in ('confirmed', 'in_progress') then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason.'; end if;
    update bookings set status = 'cancelled', cancelled_by = auth.uid(), cancel_reason = p_reason where id = b.id;
  else
    raise exception 'You cannot % this booking now.', p_action;
  end if;
  return (select status from bookings where id = b.id);
end;
$$;

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  author_id uuid not null references public.profiles (id) default auth.uid(),
  target_id uuid not null references public.profiles (id),
  stars int not null check (stars between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now(),
  unique (booking_id, author_id)
);

create or replace function public.after_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('lotus.internal', 'on', true);
  update providers p
     set rating_avg = s.avg, rating_count = s.cnt
    from (select avg(stars)::numeric(3, 2) as avg, count(*)::int as cnt from reviews where target_id = new.target_id) s
   where p.id = new.target_id;
  return new;
end;
$$;

create trigger reviews_after_insert
  after insert on public.reviews
  for each row execute function public.after_review();

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings (id) on delete set null,
  reporter_id uuid not null references public.profiles (id) default auth.uid(),
  reported_id uuid not null references public.profiles (id),
  reason text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.qualification_types enable row level security;
alter table public.providers enable row level security;
alter table public.provider_documents enable row level security;
alter table public.provider_references enable row level security;
alter table public.care_requests enable row level security;
alter table public.request_responses enable row level security;
alter table public.bookings enable row level security;
alter table public.reviews enable row level security;
alter table public.reports enable row level security;

-- profiles
create policy "read own profile, booking partners, admins" on public.profiles for select to authenticated
  using (
    id = auth.uid() or public.is_admin()
    or exists (
      select 1 from public.bookings b
      where (b.seeker_id = auth.uid() and b.provider_id = profiles.id)
         or (b.provider_id = auth.uid() and b.seeker_id = profiles.id)
    )
  );
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and is_admin = public.is_admin());

-- qualification catalogue
create policy "catalogue is public" on public.qualification_types for select to anon, authenticated using (true);

-- providers
create policy "read own provider row or admin" on public.providers for select to authenticated
  using (id = auth.uid() or public.is_admin()
         or exists (select 1 from public.bookings b where b.provider_id = providers.id and b.seeker_id = auth.uid()));
create policy "create own provider row" on public.providers for insert to authenticated with check (id = auth.uid());
create policy "update own provider row or admin" on public.providers for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- provider documents
create policy "read own documents or admin" on public.provider_documents for select to authenticated
  using (provider_id = auth.uid() or public.is_admin());
create policy "add own documents" on public.provider_documents for insert to authenticated
  with check (provider_id = auth.uid());
create policy "admins review documents" on public.provider_documents for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "remove own unverified documents" on public.provider_documents for delete to authenticated
  using (provider_id = auth.uid() and status <> 'verified');

-- provider references
create policy "read own references or admin" on public.provider_references for select to authenticated
  using (provider_id = auth.uid() or public.is_admin());
create policy "add own references" on public.provider_references for insert to authenticated
  with check (provider_id = auth.uid());
create policy "admins mark references checked" on public.provider_references for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "remove own references" on public.provider_references for delete to authenticated
  using (provider_id = auth.uid());

-- care requests
create policy "seekers read own requests; booked provider; admins" on public.care_requests for select to authenticated
  using (
    seeker_id = auth.uid() or public.is_admin()
    or exists (select 1 from public.bookings b where b.request_id = care_requests.id and b.provider_id = auth.uid())
  );
create policy "seekers post requests" on public.care_requests for insert to authenticated
  with check (seeker_id = auth.uid());
create policy "seekers edit own requests" on public.care_requests for update to authenticated
  using (seeker_id = auth.uid()) with check (seeker_id = auth.uid());

-- responses: written through respond_to_request(); readable by the two sides
create policy "read responses" on public.request_responses for select to authenticated
  using (
    provider_id = auth.uid() or public.is_admin()
    or exists (select 1 from public.care_requests r where r.id = request_responses.request_id and r.seeker_id = auth.uid())
  );

-- bookings: written through choose_provider() and update_booking()
create policy "booking parties read" on public.bookings for select to authenticated
  using (seeker_id = auth.uid() or provider_id = auth.uid() or public.is_admin());

-- reviews
create policy "read reviews about or by me" on public.reviews for select to authenticated
  using (author_id = auth.uid() or target_id = auth.uid() or public.is_admin());
create policy "review a completed booking" on public.reviews for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.bookings b
      where b.id = reviews.booking_id and b.status = 'completed'
        and ((b.seeker_id = auth.uid() and b.provider_id = reviews.target_id)
          or (b.provider_id = auth.uid() and b.seeker_id = reviews.target_id))
    )
  );

-- reports
create policy "file a report" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());
create policy "read own reports or admin" on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());
create policy "admins resolve reports" on public.reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Functions: only signed-in users.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for provider documents, one folder per user
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('provider-docs', 'provider-docs', false)
on conflict (id) do nothing;

create policy "providers upload own docs" on storage.objects for insert to authenticated
  with check (bucket_id = 'provider-docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "providers and admins read docs" on storage.objects for select to authenticated
  using (bucket_id = 'provider-docs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "providers delete own docs" on storage.objects for delete to authenticated
  using (bucket_id = 'provider-docs' and (storage.foldername(name))[1] = auth.uid()::text);
