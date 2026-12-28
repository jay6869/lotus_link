-- Lotus Link Care v9: a carer can always delete the account.
--
-- When a carer or a visit is deleted, the database empties the links that requests keep to it (foreign keys
-- "on delete set null"). The rules that stop a family from changing who a request goes to stopped the database from
-- doing that too. So "Delete my account" failed, with "That part of a request cannot be changed", for every carer whom a
-- family had asked directly, or whose cancelled visit had been given to somebody else. The same happened to anyone
-- deleting such a user in the Supabase dashboard.
--
-- Now: the links go empty. A request that was meant for that carer alone ends, so it is not suddenly shown to every
-- carer nearby. The family is told and can post it again.
-- Run after 20261226000000_care_v8_security.sql.

create or replace function public.care_request_defaults()
returns trigger
language plpgsql
as $$
begin
  -- A link goes empty because the carer or the visit it points to is gone. The database does that itself: over the API
  -- the role is always one of these two, so nobody signed in gets here.
  if tg_op = 'UPDATE' and current_user not in ('authenticated', 'anon')
     and ((new.target_provider_id is null and old.target_provider_id is not null
             and not exists (select 1 from public.providers where id = old.target_provider_id))
       or (new.declined_by is null and old.declined_by is not null
             and not exists (select 1 from public.providers where id = old.declined_by))
       or (new.replaces_booking_id is null and old.replaces_booking_id is not null
             and not exists (select 1 from public.bookings where id = old.replaces_booking_id))) then
    -- It was meant for that carer alone, so it ends instead of going to everyone.
    if new.target_provider_id is null and old.target_provider_id is not null and new.status = 'open' and new.expires_at > now() then
      new.expires_at := now();
    end if;
    return new;
  end if;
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

create or replace function public.after_request_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider uuid;
  v_links constant text[] := '{target_provider_id,declined_by,replaces_booking_id,expires_at}';
begin
  if old.status <> 'open' or new.status not in ('open', 'cancelled') or current_setting('lotus.internal', true) = 'on' then return new; end if;
  -- Clearing away a request that had ended already is no news.
  if new.status = 'cancelled' and old.expires_at < now() then return new; end if;
  -- Nor is a link that went empty because a carer or a visit was deleted: the details are the same.
  if to_jsonb(new) - v_links = to_jsonb(old) - v_links then return new; end if;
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
  -- Families who still wait for this carer's answer hear it now, while the name is known. Their request ends below.
  perform public.notify(r.seeker_id, 'booking', public.first_name(auth.uid()) || ' can''t come this time',
      'Open your request to ask other carers nearby.', '/request/' || r.id)
     from care_requests r
    where r.target_provider_id = auth.uid() and r.seeker_id <> auth.uid() and r.status = 'open' and r.declined_by is null and r.expires_at > now();
  delete from auth.users where id = auth.uid();
end;
$$;
