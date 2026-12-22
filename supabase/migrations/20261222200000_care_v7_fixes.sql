-- Lotus Link Care v7: faults found while using every feature as a family, a carer and a reviewer.
--   * A request for a later day stays open until its start. It used to close after 48 hours,
--     so a request for next week ended days before anyone was needed.
--   * Moving a request to another day moves its end too.
--   * Carers who offered are told when the family cancels the request or picks someone else.
--   * The family is told when a carer takes an offer back, and when that carer offers again.
--   * A profile photo can be removed, so it doesn't stay behind when an account is deleted.
--   * Photo storage takes photos and PDFs up to 15 MB, and nothing else.
-- Run after 20261222140000_care_v6_reviewer_alerts.sql. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- When an open request ends
-- ---------------------------------------------------------------------------
create or replace function public.request_ends(p_urgency text, p_start timestamptz)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select case when p_urgency in ('asap', 'today') then now() + interval '6 hours' else p_start end;
$$;

create or replace function public.care_request_defaults()
returns trigger
language plpgsql
as $$
begin
  -- Rows written by the functions in these files arrive complete, except for the end of the
  -- request: replace_carer() and open_request_to_all() still fill in the old 48 hours.
  if current_setting('lotus.internal', true) = 'on' then
    if new.status = 'open' and new.urgency = 'scheduled' and (tg_op = 'INSERT' or new.expires_at is distinct from old.expires_at) then
      new.expires_at := public.request_ends(new.urgency, new.start_at);
    end if;
    return new;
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

-- Requests that are open now get the longer time as well. No alerts go out for this.
do $$
begin
  perform set_config('lotus.internal', 'on', true);
  update public.care_requests set expires_at = start_at
   where status = 'open' and urgency = 'scheduled' and expires_at > now() and start_at > expires_at;
  perform set_config('lotus.internal', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Alerts that were missing
-- ---------------------------------------------------------------------------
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
      perform public.notify(v_provider, 'request', 'Request updated',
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
begin
  if old.status = 'interested' and new.status = 'not_chosen' then
    perform public.notify(new.provider_id, 'request', 'Another carer was chosen',
      'Thank you for offering. New requests near you are under Jobs.', '/work');
    return new;
  end if;
  -- decline_request() and a booking on the carer's yes send their own alert.
  if current_setting('lotus.internal', true) = 'on' or current_setting('lotus.quiet', true) = 'on' then return new; end if;
  select * into r from care_requests where id = new.request_id;
  if r.status <> 'open' or r.expires_at < now() then return new; end if;
  if old.status = 'interested' and new.status = 'withdrawn' then
    perform public.notify(r.seeker_id, 'response', public.first_name(new.provider_id) || ' took their offer back',
      'Open your request to see who else can help.', '/request/' || r.id);
  elsif old.status = 'withdrawn' and new.status = 'interested' then
    perform public.notify(r.seeker_id, 'response', public.first_name(new.provider_id) || ' can help',
      coalesce(nullif(new.message, ''), 'Open your request to see their profile and choose.'), '/request/' || r.id);
  end if;
  return new;
end;
$$;

drop trigger if exists request_responses_changed on public.request_responses;
create trigger request_responses_changed
  after update on public.request_responses
  for each row when (old.status is distinct from new.status)
  execute function public.after_response_update();

-- ---------------------------------------------------------------------------
-- Photos
-- ---------------------------------------------------------------------------
drop policy if exists "users delete own avatar" on storage.objects;
create policy "users delete own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

update storage.buckets set file_size_limit = 15728640, allowed_mime_types = array['image/*'] where id = 'avatars';
update storage.buckets set file_size_limit = 15728640, allowed_mime_types = array['image/*', 'application/pdf'] where id = 'provider-docs';

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
-- The check on a new request runs as the family that posts it, so they need request_ends().
revoke execute on function public.request_ends(text, timestamptz), public.after_response_update() from public, anon;
revoke execute on function public.after_response_update() from authenticated;
grant execute on function public.request_ends(text, timestamptz) to authenticated, service_role;
grant execute on function public.after_response_update() to service_role;
