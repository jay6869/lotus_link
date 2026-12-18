-- Lotus Link Care v3: edit open requests, the family confirms a finished visit,
-- automatic pause after low ratings or a safety report, push notifications,
-- phone number sign-in and location sharing while a carer is on the way.
-- Run after 20261213000000_care_v2.sql.

-- ---------------------------------------------------------------------------
-- Editing an open request
-- ---------------------------------------------------------------------------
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
    -- Who it is from, who it goes to and the type of help stay as posted.
    if new.seeker_id <> old.seeker_id
       or new.provider_type <> old.provider_type
       or new.target_provider_id is distinct from old.target_provider_id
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

-- Carers who already offered hear that the details changed.
create or replace function public.after_request_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider uuid;
begin
  if new.status <> 'open' or old.status <> 'open' then return new; end if;
  for v_provider in select provider_id from request_responses where request_id = new.id and status = 'interested' loop
    perform public.notify(v_provider, 'request', 'Request updated',
      public.first_name(new.seeker_id) || ' changed the details. Check it still suits you.', '/job/' || new.id);
  end loop;
  return new;
end;
$$;

create trigger care_requests_updated
  after update on public.care_requests
  for each row execute function public.after_request_update();

-- ---------------------------------------------------------------------------
-- The family confirms the visit finished
-- ---------------------------------------------------------------------------
alter table public.bookings add column family_confirmed_at timestamptz;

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
  elsif p_action = 'confirm' and auth.uid() = b.seeker_id and b.status = 'completed' and b.family_confirmed_at is null then
    update bookings set family_confirmed_at = now() where id = b.id;
    perform public.notify(b.provider_id, 'booking', public.first_name(b.seeker_id) || ' confirmed the visit',
      'The visit is now complete. Thank you for your work.', '/booking/' || b.id);
  elsif p_action = 'cancel' and b.status in ('confirmed', 'in_progress') then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason.'; end if;
    update bookings set status = 'cancelled', cancelled_by = auth.uid(), cancel_reason = p_reason where id = b.id;
  else
    raise exception 'You cannot % this booking now.', p_action;
  end if;
  return (select status from bookings where id = b.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Location sharing while the carer is on the way or at the visit
-- ---------------------------------------------------------------------------
create table public.visit_locations (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m int check (accuracy_m >= 0),
  updated_at timestamptz not null default now()
);
alter table public.visit_locations enable row level security;
-- Only the two people on the booking. Written through share_visit_location().
create policy "booking parties read location" on public.visit_locations for select to authenticated
  using (public.is_booking_party(booking_id));

create or replace function public.share_visit_location(p_booking uuid, p_lat double precision, p_lng double precision, p_accuracy int default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_first boolean;
begin
  select * into b from bookings where id = p_booking;
  if b.id is null or b.provider_id <> auth.uid() then raise exception 'Booking not found.'; end if;
  if b.status not in ('confirmed', 'in_progress') then raise exception 'Location sharing ends when the visit ends.'; end if;
  v_first := not exists (select 1 from visit_locations where booking_id = b.id);
  insert into visit_locations (booking_id, lat, lng, accuracy_m, updated_at)
  values (b.id, p_lat, p_lng, p_accuracy, now())
  on conflict (booking_id) do update set lat = excluded.lat, lng = excluded.lng, accuracy_m = excluded.accuracy_m, updated_at = now();
  if v_first then
    perform public.notify(b.seeker_id, 'location', public.first_name(b.provider_id) || ' is sharing their location',
      'Open the booking to see how far away they are.', '/booking/' || b.id);
  end if;
end;
$$;

create or replace function public.stop_visit_location(p_booking uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from visit_locations
   where booking_id = p_booking
     and exists (select 1 from bookings where id = p_booking and provider_id = auth.uid());
$$;

-- Status alerts, now asking the family to confirm, and ending location sharing.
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
  end if;
  if new.status = 'in_progress' then
    perform public.notify(new.seeker_id, 'booking', public.first_name(new.provider_id) || ' has arrived', 'The visit has started.', '/booking/' || new.id);
  elsif new.status = 'completed' then
    perform public.notify(new.seeker_id, 'booking', 'Visit finished',
      'Please confirm the visit finished and rate ' || public.first_name(new.provider_id) || '.', '/booking/' || new.id);
  elsif new.status = 'cancelled' then
    perform public.notify(
      case when new.cancelled_by = new.seeker_id then new.provider_id else new.seeker_id end,
      'booking', 'Booking cancelled', coalesce(new.cancel_reason, ''), '/booking/' || new.id);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Automatic pause: 3 low ratings since approval, or any safety report
-- ---------------------------------------------------------------------------
create or replace function public.pause_provider(p_provider uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_was text := current_setting('lotus.internal', true);
begin
  if not exists (select 1 from providers where id = p_provider and status = 'approved') then return; end if;
  perform set_config('lotus.internal', 'on', true);
  update providers set status = 'under_review', review_note = p_note where id = p_provider;
  perform set_config('lotus.internal', coalesce(v_was, ''), true);
  for v_admin in select id from profiles where is_admin loop
    perform public.notify(v_admin, 'review', 'Carer paused for review', public.first_name(p_provider) || ': ' || p_note, '/admin/' || p_provider);
  end loop;
end;
$$;
revoke execute on function public.pause_provider(uuid, text) from public, anon, authenticated;

create or replace function public.after_review_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_since timestamptz;
  v_low int;
begin
  -- Only ratings a family gave the carer on that carer's own booking count.
  if not exists (select 1 from bookings where id = new.booking_id and provider_id = new.target_id) then return new; end if;
  select approved_at into v_since from providers where id = new.target_id and status = 'approved';
  if not found then return new; end if;
  select count(*) into v_low
    from reviews r join bookings b on b.id = r.booking_id and b.provider_id = r.target_id
   where r.target_id = new.target_id and r.stars <= 2 and r.created_at >= coalesce(v_since, '-infinity'::timestamptz);
  if v_low >= 3 then
    perform public.pause_provider(new.target_id, 'Paused after 3 low ratings. A reviewer will look at the recent visits and call you.');
  end if;
  return new;
end;
$$;

create trigger reviews_low_rating_check
  after insert on public.reviews
  for each row execute function public.after_review_check();

create or replace function public.after_report_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_is_carer boolean;
begin
  v_is_carer := case
    when new.booking_id is not null then exists (select 1 from bookings where id = new.booking_id and provider_id = new.reported_id)
    else exists (select 1 from providers where id = new.reported_id)
  end;
  if v_is_carer then
    perform public.pause_provider(new.reported_id, 'Paused while a safety report is checked. A reviewer will call you.');
  end if;
  for v_admin in select id from profiles where is_admin loop
    perform public.notify(v_admin, 'review', 'New safety report', left(new.reason, 120), '/admin');
  end loop;
  return new;
end;
$$;

create trigger reports_pause
  after insert on public.reports
  for each row execute function public.after_report_insert();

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
  elsif new.status = 'under_review' and old.status = 'approved' then
    perform public.notify(new.id, 'application', 'Your carer profile is paused', coalesce(new.review_note, ''), '/work');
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

-- ---------------------------------------------------------------------------
-- Push notifications (Expo push service)
-- ---------------------------------------------------------------------------
create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null default 'android' check (platform in ('android', 'ios')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
create policy "read own push tokens" on public.push_tokens for select to authenticated using (user_id = auth.uid());

-- One token per phone. Signing in on a shared phone moves the token to the new account.
create or replace function public.save_push_token(p_token text, p_platform text default 'android')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if p_token !~ '^Expo(nent)?PushToken\[[^]]+\]$' then raise exception 'That is not a push token.'; end if;
  insert into push_tokens (token, user_id, platform, updated_at)
  values (p_token, auth.uid(), coalesce(p_platform, 'android'), now())
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

create or replace function public.delete_push_token(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from push_tokens where token = p_token and user_id = auth.uid();
$$;

-- pg_net comes with Supabase. Elsewhere (local tests) push is simply skipped.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end;
$$;

-- Every in-app alert also goes to the person's phones through Expo.
create or replace function public.send_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_messages jsonb;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return new; end if;
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', new.title,
           -- Chat text, care notes and report reasons can hold health or address details.
           -- They stay in the app; the push (which shows on the lock screen) only says where to look.
           'body', case when new.kind in ('message', 'care_log', 'review') then 'Open Lotus Link to read it.' else new.body end,
           'sound', 'default',
           'channelId', 'default',
           'priority', case when new.title like 'Urgent%' or new.title = 'Incident reported' then 'high' else 'default' end,
           'data', jsonb_build_object('link', new.link, 'notification_id', new.id)))
    into v_messages
    from push_tokens t
   where t.user_id = new.user_id;
  if v_messages is null then return new; end if;
  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := v_messages,
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
  );
  return new;
end;
$$;

create trigger notifications_push
  after insert on public.notifications
  for each row execute function public.send_push();

-- ---------------------------------------------------------------------------
-- Phone number sign-in: keep the number on the profile
-- ---------------------------------------------------------------------------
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
    coalesce(
      nullif(new.raw_user_meta_data ->> 'phone', ''),
      case when coalesce(new.phone, '') <> '' then '+' || ltrim(new.phone, '+') end,
      ''
    )
  );
  return new;
end;
$$;
