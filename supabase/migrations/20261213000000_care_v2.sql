-- Lotus Link Care v2: carer directory, direct requests, request alerts, chat,
-- notifications, care log, saved carers, dashboards and account deletion.
-- Run after 20261209000000_care_module.sql.

-- ---------------------------------------------------------------------------
-- Profiles: photo, emergency contact, app mode
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column avatar_url text,
  add column emergency_name text,
  add column emergency_phone text,
  add column mode text not null default 'family' check (mode in ('family', 'carer'));

-- Deleting an account removes the person's bookings, reviews and reports too.
alter table public.bookings drop constraint bookings_seeker_id_fkey,
  add constraint bookings_seeker_id_fkey foreign key (seeker_id) references public.profiles (id) on delete cascade;
alter table public.bookings drop constraint bookings_provider_id_fkey,
  add constraint bookings_provider_id_fkey foreign key (provider_id) references public.providers (id) on delete cascade;
alter table public.bookings drop constraint bookings_cancelled_by_fkey,
  add constraint bookings_cancelled_by_fkey foreign key (cancelled_by) references public.profiles (id) on delete set null;
alter table public.reviews drop constraint reviews_author_id_fkey,
  add constraint reviews_author_id_fkey foreign key (author_id) references public.profiles (id) on delete cascade;
alter table public.reviews drop constraint reviews_target_id_fkey,
  add constraint reviews_target_id_fkey foreign key (target_id) references public.profiles (id) on delete cascade;
alter table public.reports drop constraint reports_reporter_id_fkey,
  add constraint reports_reporter_id_fkey foreign key (reporter_id) references public.profiles (id) on delete cascade;
alter table public.reports drop constraint reports_reported_id_fkey,
  add constraint reports_reported_id_fkey foreign key (reported_id) references public.profiles (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Notifications (in-app inbox; written only by the functions below)
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
create policy "read own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "mark own notifications read" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "clear own notifications" on public.notifications for delete to authenticated using (user_id = auth.uid());

create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into notifications (user_id, kind, title, body, link)
  select p_user, p_kind, p_title, coalesce(p_body, ''), p_link
  where p_user is not null;
$$;

create or replace function public.first_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(split_part(full_name, ' ', 1), ''), 'Someone') from profiles where id = p_user;
$$;

-- ---------------------------------------------------------------------------
-- Direct requests: a family can ask one carer from their profile
-- ---------------------------------------------------------------------------
alter table public.care_requests add column target_provider_id uuid references public.providers (id) on delete set null;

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
     and case
           when r.target_provider_id is not null then r.target_provider_id = p.id
           else st_dwithin(r.location, p.location, p.radius_km * 1000)
                and (r.pref_gender is null or r.pref_gender = p.gender)
                and (r.pref_language is null or r.pref_language = any (p.languages))
                and case r.min_qualification
                      when 'any' then true
                      when 'caregiver' then public.provider_level(p.id) in ('caregiver', 'nurse')
                      when 'nurse' then public.provider_level(p.id) = 'nurse'
                    end
         end;
$$;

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
  response_count int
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
         (select count(*)::int from request_responses x where x.request_id = r.id and x.status = 'interested')
  from providers p
  join care_requests r on public.provider_matches_request(p, r)
  left join request_responses rr on rr.request_id = r.id and rr.provider_id = p.id
  where p.id = auth.uid()
  order by r.target_provider_id is not null desc, (r.urgency = 'asap') desc, distance_km asc, r.created_at desc;
$$;

-- New request: alert every matching carer (this is the "alert" families send out).
create or replace function public.after_request_insert()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  p public.providers;
  v_title text;
begin
  v_title := case
    when new.target_provider_id is not null then 'New request for you'
    when new.urgency = 'asap' then 'Urgent request nearby'
    else 'New care request nearby'
  end;
  for p in select * from providers where status = 'approved' loop
    if public.provider_matches_request(p, new) then
      perform public.notify(
        p.id, 'request', v_title,
        initcap(replace(new.provider_type::text, '_', ' ')) || ' needed in ' || new.district
          || ', ' || round((st_distance(new.location, p.location) / 1000)::numeric, 1) || ' km away',
        '/job/' || new.id
      );
    end if;
  end loop;
  return new;
end;
$$;

create trigger care_requests_alert
  after insert on public.care_requests
  for each row execute function public.after_request_insert();

create or replace function public.after_response_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seeker uuid;
begin
  select seeker_id into v_seeker from care_requests where id = new.request_id;
  perform public.notify(
    v_seeker, 'response', public.first_name(new.provider_id) || ' can help',
    coalesce(nullif(new.message, ''), 'Open your request to see their profile and choose.'),
    '/request/' || new.request_id
  );
  return new;
end;
$$;

create trigger request_responses_notify
  after insert on public.request_responses
  for each row execute function public.after_response_insert();

-- Updated choose_provider: also tells the chosen carer and the others.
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

  perform set_config('lotus.internal', 'on', true);
  for other in select provider_id from request_responses where request_id = r.id and status = 'interested' and id <> rr.id loop
    perform public.notify(other, 'filled', 'Request filled', 'The family chose another carer this time.', null);
  end loop;
  update request_responses set status = case when id = rr.id then 'chosen'::response_status else 'not_chosen'::response_status end
   where request_id = r.id and status = 'interested';
  update care_requests set status = 'filled' where id = r.id;
  insert into bookings (request_id, seeker_id, provider_id, agreed_rate, agreed_unit)
  values (r.id, r.seeker_id, rr.provider_id, coalesce(rr.proposed_rate, r.budget_amount), coalesce(r.budget_unit, 'day'))
  returning id into v_booking;
  perform public.notify(rr.provider_id, 'booked', 'You have a new booking',
    public.first_name(r.seeker_id) || ' chose you. Their number and address are now in the booking.', '/booking/' || v_booking);
  return v_booking;
end;
$$;

create or replace function public.after_booking_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = old.status then return new; end if;
  if new.status = 'in_progress' then
    perform public.notify(new.seeker_id, 'booking', public.first_name(new.provider_id) || ' has arrived', 'The visit has started.', '/booking/' || new.id);
  elsif new.status = 'completed' then
    perform public.notify(new.seeker_id, 'booking', 'Visit finished', 'Please rate ' || public.first_name(new.provider_id) || '.', '/booking/' || new.id);
  elsif new.status = 'cancelled' then
    perform public.notify(
      case when new.cancelled_by = new.seeker_id then new.provider_id else new.seeker_id end,
      'booking', 'Booking cancelled', coalesce(new.cancel_reason, ''), '/booking/' || new.id);
  end if;
  return new;
end;
$$;

create trigger bookings_notify
  after update on public.bookings
  for each row execute function public.after_booking_update();

create or replace function public.after_provider_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = old.status then return new; end if;
  if new.status = 'approved' then
    perform public.notify(new.id, 'application', 'You are approved', 'Switch to carer mode to see requests near you.', '/work');
  elsif new.status = 'changes_requested' then
    perform public.notify(new.id, 'application', 'Changes needed on your application', coalesce(new.review_note, ''), '/provider/apply');
  elsif new.status = 'rejected' then
    perform public.notify(new.id, 'application', 'Application not approved', coalesce(new.review_note, ''), '/work');
  elsif new.status = 'suspended' then
    perform public.notify(new.id, 'application', 'Your carer account is suspended', coalesce(new.review_note, ''), '/work');
  end if;
  return new;
end;
$$;

create trigger providers_notify
  after update of status on public.providers
  for each row execute function public.after_provider_status();

-- ---------------------------------------------------------------------------
-- Chat (one conversation per booking)
-- ---------------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index messages_booking_idx on public.messages (booking_id, created_at);
alter table public.messages enable row level security;

create or replace function public.is_booking_party(p_booking uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from bookings where id = p_booking and auth.uid() in (seeker_id, provider_id));
$$;

create policy "booking parties read messages" on public.messages for select to authenticated
  using (public.is_booking_party(booking_id) or public.is_admin());
create policy "booking parties send messages" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_booking_party(booking_id));

create or replace function public.after_message_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
begin
  select * into b from bookings where id = new.booking_id;
  perform public.notify(
    case when new.sender_id = b.seeker_id then b.provider_id else b.seeker_id end,
    'message', 'Message from ' || public.first_name(new.sender_id), left(new.body, 120), '/chat/' || new.booking_id);
  return new;
end;
$$;

create trigger messages_notify
  after insert on public.messages
  for each row execute function public.after_message_insert();

create or replace function public.mark_messages_read(p_booking uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update messages set read_at = now()
   where booking_id = p_booking and sender_id <> auth.uid() and read_at is null and public.is_booking_party(p_booking);
  update notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and link = '/chat/' || p_booking;
$$;

-- ---------------------------------------------------------------------------
-- Care log: what the carer did during a booking, visible to the family
-- ---------------------------------------------------------------------------
create table public.care_logs (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('note', 'medication', 'meal', 'vitals', 'activity', 'incident')),
  body text not null check (length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index care_logs_booking_idx on public.care_logs (booking_id, created_at desc);
alter table public.care_logs enable row level security;
create policy "booking parties read care log" on public.care_logs for select to authenticated
  using (public.is_booking_party(booking_id) or public.is_admin());
create policy "carer writes care log on active bookings" on public.care_logs for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (select 1 from public.bookings b where b.id = booking_id and b.provider_id = auth.uid() and b.status in ('confirmed', 'in_progress'))
  );

create or replace function public.after_care_log_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seeker uuid;
begin
  select seeker_id into v_seeker from bookings where id = new.booking_id;
  perform public.notify(v_seeker, 'care_log',
    case new.kind when 'incident' then 'Incident reported' else 'Care update' end,
    left(new.body, 120), '/booking/' || new.booking_id);
  return new;
end;
$$;

create trigger care_logs_notify
  after insert on public.care_logs
  for each row execute function public.after_care_log_insert();

-- ---------------------------------------------------------------------------
-- Saved carers
-- ---------------------------------------------------------------------------
create table public.favourites (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  provider_id uuid not null references public.providers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, provider_id)
);
alter table public.favourites enable row level security;
create policy "own saved carers" on public.favourites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Carer directory (public fields only)
-- ---------------------------------------------------------------------------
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
  is_saved boolean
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
         public.provider_badges(p.id), public.provider_level(p.id),
         case when p_lat is null or p_lng is null or p.location is null then null
              else round((st_distance(p.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography) / 1000)::numeric, 1) end,
         (select count(*)::int from bookings b where b.provider_id = p.id and b.status = 'completed'),
         exists (select 1 from favourites f where f.user_id = auth.uid() and f.provider_id = p.id)
  from providers p
  join profiles pr on pr.id = p.id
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
  order by p.available_now desc, cardinality(public.provider_badges(p.id)) desc, p.rating_avg desc, p.rating_count desc
  limit 100;
$$;

create or replace function public.provider_reviews(p_provider uuid)
returns table (stars int, comment text, author text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select r.stars, r.comment, public.first_name(r.author_id), r.created_at
  from reviews r
  join providers p on p.id = r.target_id and p.status = 'approved'
  where r.target_id = p_provider
  order by r.created_at desc
  limit 50;
$$;

-- Responders now include photo and level.
drop function public.request_responders(uuid);
create function public.request_responders(p_request uuid)
returns table (
  response_id uuid,
  provider_id uuid,
  full_name text,
  avatar_url text,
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
  level text,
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
         pr.avatar_url, p.gender, extract(year from age(p.date_of_birth))::int, p.district, p.town, p.languages,
         p.years_experience, p.bio, p.services, p.rate_hour, p.rate_day, p.rating_avg, p.rating_count,
         public.provider_badges(p.id), public.provider_level(p.id),
         round((st_distance(r.location, p.location) / 1000)::numeric, 1),
         rr.message, rr.proposed_rate, rr.status, rr.created_at
  from care_requests r
  join request_responses rr on rr.request_id = r.id and rr.status in ('interested', 'chosen')
  join providers p on p.id = rr.provider_id
  join profiles pr on pr.id = p.id
  where r.id = p_request and r.seeker_id = auth.uid()
  order by cardinality(public.provider_badges(p.id)) desc, p.rating_avg desc, 19 asc;
$$;

-- ---------------------------------------------------------------------------
-- Lists and dashboards
-- ---------------------------------------------------------------------------
create or replace function public.my_bookings()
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
  created_at timestamptz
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
         lm.body, lm.created_at, b.created_at
  from bookings b
  join care_requests r on r.id = b.request_id
  join profiles o on o.id = case when b.provider_id = auth.uid() then b.seeker_id else b.provider_id end
  left join lateral (select body, created_at from messages m where m.booking_id = b.id order by created_at desc limit 1) lm on true
  where auth.uid() in (b.seeker_id, b.provider_id)
  order by case b.status when 'in_progress' then 0 when 'confirmed' then 1 else 2 end, r.start_at desc;
$$;

create or replace function public.provider_dashboard()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with done as (
    select b.*, r.days, r.hours_per_day,
           coalesce(b.agreed_rate, 0) * case b.agreed_unit
             when 'hour' then coalesce(r.hours_per_day, 1) * r.days
             when 'day' then r.days
             else 1 end as earned
    from bookings b join care_requests r on r.id = b.request_id
    where b.provider_id = auth.uid() and b.status = 'completed'
  )
  select jsonb_build_object(
    'completed_jobs', (select count(*) from done),
    'earned_total', (select coalesce(sum(earned), 0) from done),
    'earned_month', (select coalesce(sum(earned), 0) from done where completed_at >= date_trunc('month', now())),
    'upcoming', (select count(*) from bookings where provider_id = auth.uid() and status in ('confirmed', 'in_progress')),
    'nearby', (select count(*) from public.nearby_requests()),
    'responses_open', (select count(*) from request_responses where provider_id = auth.uid() and status = 'interested')
  );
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
    'open_reports', (select count(*) from reports where not resolved)
  );
end;
$$;

-- Google Play requires in-app account deletion.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

-- Live updates for chat and the inbox badge.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.notifications, public.care_logs;
  end if;
end $$;

-- Public bucket for profile photos, one folder per user.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "users upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "users replace own avatar" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars are public" on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');
