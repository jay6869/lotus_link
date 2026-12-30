-- Lotus Link v12: medicines, by asking the pharmacies nearby.
--   * A family lists what it needs. Up to 15 checked pharmacies nearby get it, without a name, a number or an address.
--   * Each pharmacy says what it has, what it costs and how long it keeps it. Only that family sees the answer.
--   * The family chooses one. From then on that pharmacy, and no other, sees a first name, the phone number and the
--     photo of the prescription. The two can chat, the pharmacy puts the medicines aside, the family collects and pays there.
--   * A pharmacy is on Lotus Link once a reviewer has looked up its licence, and off again on the day the licence runs out.
-- Nothing is sold here, and there is no list of medicines, prices or stock that anybody could look through: section 55 of
-- the NMRA Act allows no advertising of medicines without approval.
-- Run after 20261230000000_safety_v11.sql. Running it twice does no harm.
--
-- As with the doctors, the app reads and writes none of these tables itself. Every change and every answer goes through
-- a function below. Only the chat is read directly, because new messages arrive live.
-- Until this has run, the app hides everything about pharmacies.
-- The sample data in src/lib/demo-pharmacy.ts follows the same rules. Change both together.

do $$ begin
  if to_regclass('public.blocked_people') is null then
    raise exception 'Run 20261230000000_safety_v11.sql first, then this file again.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 3 and 100),
  licence_no text not null check (char_length(licence_no) between 3 and 40),
  licence_until date not null,
  licence_photo text not null check (char_length(licence_photo) <= 300),
  pharmacist_name text not null check (char_length(pharmacist_name) between 3 and 80),
  pharmacist_no text not null check (char_length(pharmacist_no) between 2 and 20),
  phone text not null check (char_length(phone) between 9 and 24),
  address text not null check (char_length(address) between 5 and 300),
  district text not null check (char_length(district) between 3 and 40),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  -- {"week": [480, 1260], "sat": [480, 1200], "sun": null}: minutes after midnight, null means closed.
  hours jsonb not null,
  -- The pharmacy takes a break: it stays on the list and gets no new requests.
  paused boolean not null default false,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'changes_requested', 'rejected', 'suspended')),
  review_note text check (char_length(review_note) <= 600),
  -- New details, or a renewed licence, of a pharmacy that was checked before. The old ones count until a reviewer looked.
  changes jsonb,
  checked_by uuid references public.profiles (id) on delete set null,
  checked_at timestamptz,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.pharmacies add column if not exists location extensions.geography(point, 4326)
  generated always as (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) stored;

create table if not exists public.medicine_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  -- [{"name": "Metformin", "strength": "500 mg", "form": "tablet", "count": 60}]
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 10),
  need text not null check (need in ('today', 'tomorrow', 'days3')),
  has_rx boolean not null,
  -- A file in the family's own folder. Only the chosen pharmacy can open it, and only until the medicines are collected.
  rx_photo text check (char_length(rx_photo) <= 300),
  note text not null default '' check (char_length(note) <= 300),
  district text not null check (char_length(district) between 3 and 40),
  -- About a kilometre, never the house.
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  -- Sent to one pharmacy the family picked from the list.
  only_one boolean not null default false,
  consent_health_data boolean not null check (consent_health_data),
  status text not null default 'open' check (status in ('open', 'reserved', 'ready', 'collected', 'cancelled')),
  closes_at timestamptz not null default now() + interval '24 hours',
  pharmacy_id uuid references public.pharmacies (id) on delete set null,
  -- What was agreed, kept with the request: the pharmacy can change or leave.
  pharmacy_name text,
  lines jsonb,
  total int check (total between 0 and 10000000),
  hold_hours int,
  chosen_at timestamptz,
  hold_until timestamptz,
  ready_at timestamptz,
  ended_at timestamptz,
  cancelled_by text check (cancelled_by in ('family', 'pharmacy')),
  created_at timestamptz not null default now()
);

create table if not exists public.medicine_answers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.medicine_requests (id) on delete cascade,
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  km numeric not null,
  state text not null default 'asked' check (state in ('asked', 'cant', 'answered', 'chosen', 'not_chosen')),
  -- One for each medicine, in the same order: {"have": true, "price": 450, "brand": "Glucophage"}
  lines jsonb,
  total int check (total between 0 and 10000000),
  note text not null default '' check (char_length(note) <= 300),
  hold_hours int check (hold_hours in (2, 6, 24, 48)),
  seen_at timestamptz,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, pharmacy_id)
);

create table if not exists public.medicine_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.medicine_requests (id) on delete cascade,
  -- The pharmacy that was chosen when it was written. If the family has to choose another one, that one reads none of it.
  pharmacy_id uuid references public.pharmacies (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- Two accounts can't both be the same pharmacy, however the number is typed.
create unique index if not exists pharmacies_licence_key on public.pharmacies ((regexp_replace(upper(licence_no), '[^0-9A-Z]', '', 'g'))) where status = 'approved';
create index if not exists pharmacies_place_idx on public.pharmacies using gist (location);
create index if not exists pharmacies_district_idx on public.pharmacies (district) where status = 'approved';
create index if not exists pharmacies_checked_by_idx on public.pharmacies (checked_by);
create index if not exists medicine_requests_owner_idx on public.medicine_requests (owner_id, created_at desc);
create index if not exists medicine_requests_pharmacy_idx on public.medicine_requests (pharmacy_id, status);
create index if not exists medicine_requests_photo_idx on public.medicine_requests (rx_photo) where rx_photo is not null;
create index if not exists medicine_answers_pharmacy_idx on public.medicine_answers (pharmacy_id, created_at desc);
create index if not exists medicine_messages_request_idx on public.medicine_messages (request_id, created_at);
create index if not exists medicine_messages_pharmacy_idx on public.medicine_messages (pharmacy_id);
create index if not exists medicine_messages_sender_idx on public.medicine_messages (sender_id, created_at desc);
create index if not exists medicine_messages_unread_idx on public.medicine_messages (request_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- 2. Who may touch the tables
-- ---------------------------------------------------------------------------
alter table public.pharmacies enable row level security;
alter table public.medicine_requests enable row level security;
alter table public.medicine_answers enable row level security;
alter table public.medicine_messages enable row level security;

-- Older Supabase projects hand every new table to everyone; take that back first.
revoke all on public.pharmacies, public.medicine_requests, public.medicine_answers, public.medicine_messages from public, anon, authenticated;
grant select, insert, update, delete on public.pharmacies, public.medicine_requests, public.medicine_answers, public.medicine_messages to service_role;

-- The app asks for the ids of its own requests, only to find out that this file has run.
grant select (id) on public.medicine_requests to authenticated;
drop policy if exists "read own medicine requests" on public.medicine_requests;
create policy "read own medicine requests" on public.medicine_requests for select to authenticated using (owner_id = (select auth.uid()));

insert into public.app_limits (what, per_minute, per_hour, per_day, at_once, note) values
  ('medicine_requests', null, 6, 15, null, 'Medicine requests from one family.'),
  ('medicine_messages', 30, 400, 2000, null, 'Chat messages about medicines from one person.')
on conflict (what) do nothing;
drop trigger if exists medicine_requests_limit on public.medicine_requests;
create trigger medicine_requests_limit before insert on public.medicine_requests
  for each row execute function public.enforce_limit('medicine_requests', 'owner_id');
drop trigger if exists medicine_messages_limit on public.medicine_messages;
create trigger medicine_messages_limit before insert on public.medicine_messages
  for each row execute function public.enforce_limit('medicine_messages', 'sender_id');

drop trigger if exists pharmacies_words on public.pharmacies;
create trigger pharmacies_words before insert or update on public.pharmacies
  for each row execute function public.refuse_words('name', 'address', 'pharmacist_name');
drop trigger if exists medicine_requests_words on public.medicine_requests;
create trigger medicine_requests_words before insert on public.medicine_requests
  for each row execute function public.refuse_words('note', 'items');
drop trigger if exists medicine_answers_words on public.medicine_answers;
create trigger medicine_answers_words before update on public.medicine_answers
  for each row execute function public.refuse_words('note', 'lines');
drop trigger if exists medicine_messages_words on public.medicine_messages;
create trigger medicine_messages_words before insert on public.medicine_messages
  for each row execute function public.refuse_words('body');

-- ---------------------------------------------------------------------------
-- 3. Helpers. Only the functions below call them
-- ---------------------------------------------------------------------------
-- Checked, and the licence still runs today.
create or replace function public.pharmacy_is_checked(p public.pharmacies)
returns boolean
language sql
stable
set search_path = public
as $$
  select p.status = 'approved' and p.licence_until >= (now() at time zone 'Asia/Colombo')::date;
$$;

-- What everybody who is signed in may see of a checked pharmacy.
create or replace function public.pharmacy_json(p public.pharmacies)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address, 'district', p.district, 'lat', p.lat, 'lng', p.lng,
                            'phone', p.phone, 'hours', p.hours, 'paused', p.paused, 'licence_no', p.licence_no, 'checked_at', p.checked_at);
$$;

-- Opening hours as the app sends them.
create or replace function public.hours_ok(p_hours jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(jsonb_typeof(p_hours) = 'object' and p_hours ?& '{week,sat,sun}' and p_hours - '{week,sat,sun}'::text[] = '{}'::jsonb
    and exists (select 1 from jsonb_each(p_hours) d where jsonb_typeof(d.value) = 'array')
    and not exists (
      select 1 from jsonb_each(p_hours) d
       where case when jsonb_typeof(d.value) = 'null' then false
                  when jsonb_typeof(d.value) <> 'array' then true
                  when jsonb_array_length(d.value) <> 2 then true
                  when (d.value -> 0)::text !~ '^[0-9]{1,4}$' or (d.value -> 1)::text !~ '^[0-9]{1,4}$' then true
                  else (d.value ->> 0)::int >= (d.value ->> 1)::int or (d.value ->> 1)::int > 1440 end), false);
$$;

-- The checked pharmacies a request would go to: the 15 nearest within 10 km, or in the same district within 50 km.
-- Never the person's own pharmacy, and never one where somebody blocked the other.
create or replace function public.pharmacies_for(p_lat double precision, p_lng double precision, p_district text, p_only uuid)
returns table (pharmacy_id uuid, owner_id uuid, km numeric)
language sql
stable
security definer
set search_path = public, extensions
as $$
  with here as (
    select st_setsrid(st_makepoint(round(p_lng::numeric, 2)::double precision, round(p_lat::numeric, 2)::double precision), 4326)::geography as spot
  )
  select p.id, p.owner_id, public.rough_km(p.location, here.spot)
    from here, pharmacies p
   where public.pharmacy_is_checked(p) and not p.paused and p.owner_id is distinct from auth.uid()
     and case when p_only is not null then p.id = p_only
              else st_dwithin(p.location, here.spot, 10000) or (p.district = p_district and st_dwithin(p.location, here.spot, 50000)) end
     and not public.are_blocked(auth.uid(), p.owner_id)
   order by st_distance(p.location, here.spot), p.id
   limit 15;
$$;

-- The list as it is kept: trimmed, and nothing in it that the form doesn't have.
create or replace function public.clean_medicines(p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  x jsonb;
  v_name text; v_strength text; v_form text;
  v_out jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one medicine.'; end if;
  if jsonb_array_length(p_items) > 10 then raise exception 'You can ask for up to 10 medicines at a time.'; end if;
  for x in select * from jsonb_array_elements(p_items) loop
    v_name := regexp_replace(trim(coalesce(x ->> 'name', '')), '\s+', ' ', 'g');
    v_strength := regexp_replace(trim(coalesce(x ->> 'strength', '')), '\s+', ' ', 'g');
    v_form := coalesce(x ->> 'form', 'other');
    if char_length(v_name) < 2 then raise exception 'Add the name of each medicine.'; end if;
    if char_length(v_name) > 80 or char_length(v_strength) > 40 or v_form not in ('tablet', 'capsule', 'syrup', 'drops', 'cream', 'inhaler', 'injection', 'other') then
      raise exception 'Some of these details can''t be saved. Check what you typed and try again.';
    end if;
    if coalesce(x ->> 'count', '') !~ '^[0-9]{1,3}$' or (x ->> 'count')::int not between 1 and 500 then
      raise exception 'Check how many you need of each medicine.';
    end if;
    if public.has_contact_details(v_name) or public.has_contact_details(v_strength) then
      raise exception 'Please leave out phone numbers, emails and chat apps. The pharmacy you choose gets your number.';
    end if;
    if public.has_refused_words(v_name || ' ' || v_strength, 'medicine') then
      raise exception 'One of these medicines is strictly controlled, so it can''t be asked for here. Take the prescription to a hospital or a pharmacy yourself.';
    end if;
    v_out := v_out || jsonb_build_object('name', v_name, 'strength', v_strength, 'form', v_form, 'count', (x ->> 'count')::int);
  end loop;
  return v_out;
end;
$$;

-- Which side of a chat the signed-in person is on: 'family', 'pharmacy', or nothing.
create or replace function public.medicine_side(p_request uuid, p_pharmacy uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when exists (select 1 from medicine_requests r where r.id = p_request and r.owner_id = auth.uid()) then 'family'
              when exists (select 1 from pharmacies p where p.id = p_pharmacy and p.owner_id = auth.uid()) then 'pharmacy' end;
$$;

-- The two can write to each other from the choice until a week after the medicines were collected.
create or replace function public.medicine_chat_open(r public.medicine_requests)
returns boolean
language sql
stable
set search_path = public
as $$
  select r.pharmacy_id is not null and (r.status in ('reserved', 'ready') or (r.status = 'collected' and r.ended_at > now() - interval '7 days'));
$$;

-- As in update 8, and an alert for somebody who is being deleted in the same moment is no error: there is nobody left to
-- read it. Without this, deleting a family and its pharmacy together (cleaning up after a test) stopped half way.
create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into notifications (user_id, kind, title, body, link)
  select p_user, p_kind, left(p_title, 200), left(coalesce(p_body, ''), 600),
         case when p_link ~ '^/([^/\\]|$)' then p_link end
  where exists (select 1 from profiles where id = p_user);
$$;

-- Tells the family. It names neither the medicines nor the pharmacy: it shows on a lock screen.
create or replace function public.tell_family(p_request uuid, p_title text, p_body text)
returns void
language sql
security definer
set search_path = public
as $$
  select public.notify(r.owner_id, 'medicine', p_title, p_body, '/medicine/' || r.id) from medicine_requests r where r.id = p_request;
$$;
create or replace function public.tell_pharmacy(p_pharmacy uuid, p_request uuid, p_title text, p_body text)
returns void
language sql
security definer
set search_path = public
as $$
  select public.notify(p.owner_id, 'pharmacy', p_title, p_body, '/counter/' || p_request) from pharmacies p where p.id = p_pharmacy;
$$;

-- The chosen pharmacy is out. The family can choose one of the others, for six more hours at least.
create or replace function public.reopen_medicines(p_request uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update medicine_answers set state = 'cant' where request_id = p_request and state = 'chosen';
  update medicine_answers set state = 'answered' where request_id = p_request and state = 'not_chosen' and lines is not null;
  update medicine_answers set state = 'asked' where request_id = p_request and state = 'not_chosen';
  update medicine_requests
     set status = 'open', pharmacy_id = null, pharmacy_name = null, lines = null, total = null, hold_hours = null, chosen_at = null, hold_until = null, ready_at = null,
         closes_at = greatest(closes_at, now() + interval '6 hours')
   where id = p_request;
  perform public.tell_family(p_request, 'The pharmacy can''t keep your medicines', 'Nothing was charged. Open your request to choose another one.');
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. For families
-- ---------------------------------------------------------------------------
-- Checked pharmacies, the nearest first. No medicines, no prices, no ratings and no paid places.
create or replace function public.search_pharmacies(p_query text default null, p_district text default null, p_lat double precision default null, p_lng double precision default null, p_id uuid default null, p_limit int default 100)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select coalesce(jsonb_agg(x.j order by x.away nulls last, x.name), '[]'::jsonb) from (
    select p.name, d.away,
           public.pharmacy_json(p) || jsonb_build_object('km', case when d.away is not null then greatest(1, round(d.away / 1000)) end, 'mine', p.owner_id = auth.uid()) as j
      from pharmacies p
      cross join lateral (select case when p_lat is not null and p_lng is not null then
          st_distance(p.location, st_setsrid(st_makepoint(round(p_lng::numeric, 2)::double precision, round(p_lat::numeric, 2)::double precision), 4326)::geography) end as away) d
     where (select auth.uid()) is not null and public.pharmacy_is_checked(p)
       and (p_id is null or p.id = p_id)
       and (p_district is null or p.district = p_district)
       and (coalesce(trim(p_query), '') = '' or position(lower(trim(p_query)) in lower(p.name || ' ' || p.address || ' ' || p.district)) > 0)
       and not public.are_blocked((select auth.uid()), p.owner_id)
     order by d.away nulls last, p.name
     limit greatest(1, least(coalesce(p_limit, 100), 100))
  ) x;
$$;

-- How many would get a request from here, for the form.
create or replace function public.pharmacies_in_reach(p_lat double precision, p_lng double precision, p_district text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null then 0 else (select count(*)::int from public.pharmacies_for(p_lat, p_lng, p_district, null)) end;
$$;

create or replace function public.ask_pharmacies(p_items jsonb, p_need text, p_has_rx boolean, p_rx_photo text, p_note text,
  p_district text, p_lat double precision, p_lng double precision, p_only uuid, p_consent boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_items jsonb;
  v_note text := coalesce(trim(p_note), '');
  v_id uuid;
  v_asked int;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if not coalesce(p_consent, false) then raise exception 'Tick the box to share this list with pharmacies near you.'; end if;
  v_items := public.clean_medicines(p_items);
  if public.has_contact_details(v_note) then
    raise exception 'Please leave out phone numbers, emails and chat apps. The pharmacy you choose gets your number.';
  end if;
  if p_lat is null or p_lng is null or coalesce(trim(p_district), '') = '' then raise exception 'Choose where you are first.'; end if;
  if coalesce(p_need, '') not in ('today', 'tomorrow', 'days3') or char_length(v_note) > 300 or char_length(trim(p_district)) not between 3 and 40
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Some of these details can''t be saved. Check what you typed and try again.';
  end if;
  -- One after the other, so two taps at the same moment don't both count as the fifth.
  perform 1 from profiles where id = auth.uid() for update;
  if (select count(*) from medicine_requests where owner_id = auth.uid() and (status in ('reserved', 'ready') or (status = 'open' and closes_at > now()))) >= 5 then
    raise exception 'You already have 5 medicine requests going on. Finish or cancel one first.';
  end if;
  if p_rx_photo is not null and (not coalesce(p_has_rx, false) or split_part(p_rx_photo, '/', 1) <> auth.uid()::text
       or not exists (select 1 from storage.objects o where o.bucket_id = 'prescriptions' and o.name = p_rx_photo)) then
    raise exception 'The photo of the prescription didn''t arrive. Add it again.';
  end if;
  insert into medicine_requests (owner_id, items, need, has_rx, rx_photo, note, district, lat, lng, only_one, consent_health_data)
  values (auth.uid(), v_items, p_need, coalesce(p_has_rx, false), p_rx_photo, v_note, trim(p_district),
          round(p_lat::numeric, 2)::double precision, round(p_lng::numeric, 2)::double precision, p_only is not null, true)
  returning id into v_id;
  insert into medicine_answers (request_id, pharmacy_id, km)
  select v_id, f.pharmacy_id, f.km from public.pharmacies_for(p_lat, p_lng, trim(p_district), p_only) f;
  get diagnostics v_asked = row_count;
  if v_asked = 0 then
    raise exception '%', case when p_only is not null then 'This pharmacy takes no requests right now. Choose another one.'
                              else 'No checked pharmacy near this place takes requests right now. Try another place.' end;
  end if;
  perform public.tell_pharmacy(a.pharmacy_id, v_id, 'New medicine request', 'Somebody nearby needs medicines. Say what you have.')
     from medicine_answers a where a.request_id = v_id;
  return v_id;
end;
$$;

-- My requests, the newest first, or one of them with every answer.
create or replace function public.my_medicines(p_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb) from (
    select r.created_at, jsonb_build_object(
        'id', r.id, 'items', r.items, 'need', r.need, 'has_rx', r.has_rx, 'rx_photo', r.rx_photo, 'note', r.note, 'district', r.district,
        'lat', r.lat, 'lng', r.lng, 'only_one', r.only_one, 'status', r.status, 'closes_at', r.closes_at, 'created_at', r.created_at,
        'asked', n.asked, 'seen', n.seen, 'cant', n.cant, 'answered', n.answered,
        'pharmacy', case when p.id is not null then public.pharmacy_json(p) || jsonb_build_object('km', a.km) end, 'pharmacy_name', coalesce(p.name, r.pharmacy_name),
        'lines', r.lines, 'total', r.total, 'answer_note', coalesce(a.note, ''), 'chosen_at', r.chosen_at, 'hold_until', r.hold_until, 'ready_at', r.ready_at, 'ended_at', r.ended_at, 'cancelled_by', r.cancelled_by,
        'chat', public.medicine_chat_open(r),
        'unread', (select count(*) from medicine_messages m where m.request_id = r.id and m.pharmacy_id = r.pharmacy_id and m.sender_id <> r.owner_id and m.read_at is null),
        'last_message', l.body, 'last_message_at', l.created_at,
        'answers', case when p_id is null then '[]'::jsonb else (
            select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'state', w.state, 'km', w.km, 'lines', w.lines, 'total', w.total, 'note', w.note,
                                                         'hold_hours', w.hold_hours, 'answered_at', w.answered_at, 'pharmacy', public.pharmacy_json(wp),
                                                         'takes_orders', public.pharmacy_is_checked(wp)) order by w.answered_at), '[]'::jsonb)
              from medicine_answers w join pharmacies wp on wp.id = w.pharmacy_id
             where w.request_id = r.id and w.state in ('answered', 'chosen', 'not_chosen') and w.lines is not null
               and not public.are_blocked(r.owner_id, wp.owner_id)) end) as j
      from medicine_requests r
      left join pharmacies p on p.id = r.pharmacy_id
      left join medicine_answers a on a.request_id = r.id and a.pharmacy_id = r.pharmacy_id
      cross join lateral (select count(*) as asked, count(*) filter (where s.seen_at is not null or s.state in ('answered', 'chosen', 'not_chosen', 'cant')) as seen,
                                 count(*) filter (where s.state = 'cant') as cant, count(*) filter (where s.state in ('answered', 'chosen', 'not_chosen') and s.lines is not null) as answered
                            from medicine_answers s where s.request_id = r.id) n
      left join lateral (select m.body, m.created_at from medicine_messages m where m.request_id = r.id and m.pharmacy_id = r.pharmacy_id order by m.created_at desc limit 1) l on true
     where auth.uid() is not null and r.owner_id = auth.uid() and (p_id is null or r.id = p_id)
     order by r.created_at desc
     limit 100
  ) x;
$$;

create or replace function public.choose_pharmacy(p_answer uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  a medicine_answers;
  r medicine_requests;
  p pharmacies;
  o record;
begin
  select w.* into a from medicine_answers w join medicine_requests q on q.id = w.request_id where w.id = p_answer and q.owner_id = auth.uid();
  if a.id is null then raise exception 'Request not found.'; end if;
  -- The request first, then its answers: the same order everywhere.
  select * into r from medicine_requests where id = a.request_id for update;
  select * into a from medicine_answers where id = p_answer for update;
  if r.status in ('reserved', 'ready') then raise exception 'You already chose a pharmacy for this.'; end if;
  if r.status <> 'open' or r.closes_at < now() then raise exception 'This request has closed. Ask again to get new answers.'; end if;
  select * into p from pharmacies where id = a.pharmacy_id;
  if a.state <> 'answered' or not public.pharmacy_is_checked(p) or public.are_blocked(r.owner_id, p.owner_id) then
    raise exception 'This pharmacy can''t keep medicines right now. Please choose another one.';
  end if;
  update medicine_requests
     set status = 'reserved', pharmacy_id = p.id, pharmacy_name = p.name, lines = a.lines, total = a.total, hold_hours = a.hold_hours,
         chosen_at = now(), hold_until = now() + make_interval(hours => a.hold_hours)
   where id = r.id;
  update medicine_answers set state = 'chosen' where id = a.id;
  for o in update medicine_answers set state = 'not_chosen' where request_id = r.id and id <> a.id and state in ('asked', 'answered') returning pharmacy_id, lines loop
    -- Only who took the trouble to answer hears about it.
    if o.lines is not null then perform public.tell_pharmacy(o.pharmacy_id, r.id, 'Another pharmacy was chosen', 'Thank you for answering.'); end if;
  end loop;
  perform public.tell_pharmacy(p.id, r.id, 'You were chosen', 'Put the medicines aside, then tap "Ready to collect".');
end;
$$;

create or replace function public.update_medicine(p_request uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r medicine_requests;
  o record;
begin
  select * into r from medicine_requests where id = p_request and owner_id = auth.uid() for update;
  if r.id is null then raise exception 'Request not found.'; end if;

  if p_action = 'cancel' and r.status in ('open', 'reserved', 'ready') then
    update medicine_requests set status = 'cancelled', cancelled_by = 'family', ended_at = now() where id = r.id;
    if r.status = 'open' then
      for o in select pharmacy_id from medicine_answers where request_id = r.id and state = 'answered' and r.closes_at > now() loop
        perform public.tell_pharmacy(o.pharmacy_id, r.id, 'Medicine request cancelled', 'The family doesn''t need them any more.');
      end loop;
    else
      perform public.tell_pharmacy(r.pharmacy_id, r.id, 'Medicine request cancelled', 'Nobody will collect these medicines. You can put them back.');
    end if;
  elsif p_action = 'collected' and r.status in ('reserved', 'ready') then
    update medicine_requests set status = 'collected', ended_at = now() where id = r.id;
    perform public.tell_pharmacy(r.pharmacy_id, r.id, 'Medicines collected', 'The family says it has them.');
  elsif p_action = 'photo_gone' and r.status not in ('reserved', 'ready') then
    -- The app took the photo of the prescription away.
    update medicine_requests set rx_photo = null where id = r.id;
  elsif p_action = 'remove' and (r.status in ('collected', 'cancelled') or (r.status = 'open' and r.closes_at < now())) then
    -- For good, with the chat. Not while our team looks into it.
    if exists (select 1 from reports where about = 'medicine' and subject_id = r.id and not resolved) then
      raise exception 'Our team is looking into this request, so it can''t be removed yet.';
    end if;
    delete from medicine_requests where id = r.id;
  else
    raise exception 'That can''t be changed now.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. For pharmacies
-- ---------------------------------------------------------------------------
-- The first time, or again after the reviewer asked for something. A pharmacy that was checked before keeps its old
-- details until the new ones are looked at: a new address, another pharmacist, the licence for the next year.
create or replace function public.apply_as_pharmacy(p_details jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  p pharmacies;
  d jsonb;
  k text;
  v_id uuid;
  v_until date;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  select * into p from pharmacies where owner_id = auth.uid() for update;
  if p.status in ('suspended', 'rejected') then raise exception 'Your details were already checked. Write to us from Help to change them.'; end if;
  -- Only what the form has, and trimmed.
  d := '{}'::jsonb;
  foreach k in array '{name,licence_no,licence_until,licence_photo,pharmacist_name,pharmacist_no,phone,address,district}'::text[] loop
    if coalesce(trim(p_details ->> k), '') = '' then raise exception 'Fill in every field of the form.'; end if;
    d := d || jsonb_build_object(k, trim(p_details ->> k));
  end loop;
  if jsonb_typeof(p_details -> 'lat') is distinct from 'number' or jsonb_typeof(p_details -> 'lng') is distinct from 'number' then
    raise exception 'Show where the pharmacy is on the map.';
  end if;
  if not public.hours_ok(p_details -> 'hours') then raise exception 'Check the opening hours.'; end if;
  d := d || jsonb_build_object('lat', p_details -> 'lat', 'lng', p_details -> 'lng', 'hours', p_details -> 'hours');
  if d ->> 'licence_until' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Check the date on the licence.'; end if;
  v_until := (d ->> 'licence_until')::date;
  if v_until < (now() at time zone 'Asia/Colombo')::date then raise exception 'This licence has run out. Send the new one.'; end if;
  if v_until > now() + interval '10 years' then raise exception 'Check the date on the licence.'; end if;
  if split_part(d ->> 'licence_photo', '/', 1) <> auth.uid()::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'pharmacy-docs' and o.name = d ->> 'licence_photo') then
    raise exception 'The photo of the licence didn''t arrive. Add it again.';
  end if;

  if char_length(d ->> 'name') not between 3 and 100 or char_length(d ->> 'licence_no') not between 3 and 40 or char_length(d ->> 'pharmacist_name') not between 3 and 80
     or char_length(d ->> 'pharmacist_no') not between 2 and 20 or char_length(d ->> 'phone') not between 9 and 24 or char_length(d ->> 'address') not between 5 and 300
     or char_length(d ->> 'district') not between 3 and 40 or (d ->> 'lat')::double precision not between -90 and 90 or (d ->> 'lng')::double precision not between -180 and 180 then
    raise exception 'Some of these details can''t be saved. Check what you typed and try again.';
  end if;
  if public.has_refused_words(concat_ws(' ', d ->> 'name', d ->> 'address', d ->> 'pharmacist_name')) then
    raise exception 'Some words in this text can''t be used here. Please write it another way.';
  end if;

  if p.status = 'approved' then
    update pharmacies set changes = d, sent_at = now(), review_note = null where id = p.id returning id into v_id;
    if p.changes is null then
      perform public.notify(a.id, 'review', 'A pharmacy sent new details', 'Look up the licence before you approve.', '/admin/pharmacy/' || v_id)
         from profiles a where a.is_admin and a.id <> auth.uid();
    end if;
    return v_id;
  end if;

  insert into pharmacies (owner_id, name, licence_no, licence_until, licence_photo, pharmacist_name, pharmacist_no, phone, address, district, lat, lng, hours)
  values (auth.uid(), d ->> 'name', d ->> 'licence_no', v_until, d ->> 'licence_photo', d ->> 'pharmacist_name', d ->> 'pharmacist_no', d ->> 'phone', d ->> 'address',
          d ->> 'district', (d ->> 'lat')::double precision, (d ->> 'lng')::double precision, d -> 'hours')
  on conflict (owner_id) do update
    set name = excluded.name, licence_no = excluded.licence_no, licence_until = excluded.licence_until, licence_photo = excluded.licence_photo,
        pharmacist_name = excluded.pharmacist_name, pharmacist_no = excluded.pharmacist_no, phone = excluded.phone, address = excluded.address,
        district = excluded.district, lat = excluded.lat, lng = excluded.lng, hours = excluded.hours,
        status = 'submitted', review_note = null, sent_at = case when pharmacies.status = 'submitted' then pharmacies.sent_at else now() end
  returning id into v_id;
  -- Once for each time it is sent in, not for every correction while it waits.
  if p.id is null or p.status <> 'submitted' then
    perform public.notify(a.id, 'review', 'New pharmacy to check', 'Look up the licence before you approve.', '/admin/pharmacy/' || v_id)
       from profiles a where a.is_admin and a.id <> auth.uid();
  end if;
  return v_id;
end;
$$;

-- What a pharmacy changes by itself, at once: phone, hours, a break.
create or replace function public.update_my_pharmacy(p_phone text, p_hours jsonb, p_paused boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_phone text := trim(coalesce(p_phone, ''));
begin
  if char_length(v_phone) not between 9 and 24 then raise exception 'Check the phone number.'; end if;
  if not public.hours_ok(p_hours) then raise exception 'Check the opening hours.'; end if;
  update pharmacies set phone = v_phone, hours = p_hours, paused = coalesce(p_paused, false)
   where owner_id = auth.uid() and status <> 'rejected';
  if not found then raise exception 'Pharmacy not found.'; end if;
end;
$$;

create or replace function public.my_pharmacy()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
      'id', p.id, 'name', p.name, 'licence_no', p.licence_no, 'licence_until', p.licence_until, 'licence_photo', p.licence_photo,
      'pharmacist_name', p.pharmacist_name, 'pharmacist_no', p.pharmacist_no, 'phone', p.phone, 'address', p.address, 'district', p.district,
      'lat', p.lat, 'lng', p.lng, 'hours', p.hours, 'paused', p.paused, 'status', p.status, 'review_note', p.review_note, 'changes', p.changes,
      'open_for_requests', public.pharmacy_is_checked(p),
      'to_answer', (select count(*) from medicine_answers a join medicine_requests r on r.id = a.request_id
                     where a.pharmacy_id = p.id and a.state = 'asked' and r.status = 'open' and r.closes_at > now()),
      'to_prepare', (select count(*) from medicine_requests r where r.pharmacy_id = p.id and r.status = 'reserved'),
      'to_collect', (select count(*) from medicine_requests r where r.pharmacy_id = p.id and r.status = 'ready'))
    from pharmacies p where p.owner_id = auth.uid();
$$;

-- The work of one pharmacy: what waits for an answer, what was chosen, and what ended in the last 30 days.
-- The person is only known to the chosen pharmacy, and the medicines to the ones that could still be chosen.
create or replace function public.counter(p_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb) from (
    select r.created_at, jsonb_build_object(
        'id', r.id, 'state', s.state, 'created_at', r.created_at, 'closes_at', r.closes_at, 'km', a.km, 'need', r.need, 'only_one', r.only_one,
        'count', jsonb_array_length(r.items),
        'items', case when s.mine or s.state in ('new', 'answered', 'cant') then r.items end,
        'has_rx', r.has_rx, 'note', case when s.state in ('new', 'answered', 'cant', 'reserved', 'ready') then r.note else '' end,
        'lines', case when s.mine then r.lines else a.lines end, 'total', case when s.mine then r.total else a.total end,
        'answer_note', a.note, 'hold_hours', a.hold_hours, 'answered_at', a.answered_at,
        'family', case when s.state in ('reserved', 'ready', 'collected') then public.first_name(r.owner_id) end,
        'phone', case when s.state in ('reserved', 'ready') then nullif(o.phone, '') end,
        'rx_photo', case when s.state in ('reserved', 'ready') then r.rx_photo end,
        'chosen_at', case when s.mine then r.chosen_at end, 'hold_until', case when s.mine then r.hold_until end, 'ready_at', case when s.mine then r.ready_at end,
        'ended_at', r.ended_at, 'cancelled_by', case when s.mine then r.cancelled_by end,
        'chat', s.mine and public.medicine_chat_open(r),
        'unread', case when s.mine then (select count(*) from medicine_messages m where m.request_id = r.id and m.pharmacy_id = p.id and m.sender_id = r.owner_id and m.read_at is null) else 0 end,
        'last_message', l.body, 'last_message_at', l.created_at) as j
      from pharmacies p
      join medicine_answers a on a.pharmacy_id = p.id
      join medicine_requests r on r.id = a.request_id
      join profiles o on o.id = r.owner_id
      cross join lateral (select r.pharmacy_id is not distinct from p.id as mine,
          case when r.pharmacy_id = p.id then r.status
               when r.status = 'open' and r.closes_at > now() then case a.state when 'asked' then 'new' when 'answered' then 'answered' else 'cant' end
               when r.status = 'open' then 'closed'
               when r.status = 'cancelled' then 'cancelled'
               else 'lost' end as state) s
      left join lateral (select m.body, m.created_at from medicine_messages m where s.mine and m.request_id = r.id and m.pharmacy_id = p.id order by m.created_at desc limit 1) l on true
     where auth.uid() is not null and p.owner_id = auth.uid() and p.status = 'approved' and (p_id is null or r.id = p_id)
       and (r.status in ('open', 'reserved', 'ready') or r.ended_at > now() - interval '30 days')
       and r.created_at > now() - interval '60 days'
       -- What a pharmacy never answered and can't answer any more is no work of theirs.
       and (p_id is not null or a.state <> 'asked' or (r.status = 'open' and r.closes_at > now()))
     order by r.created_at desc
     limit 200
  ) x;
$$;

create or replace function public.answer_medicine(p_request uuid, p_lines jsonb, p_note text, p_hold int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p pharmacies;
  r medicine_requests;
  a medicine_answers;
  x jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_note text := coalesce(trim(p_note), '');
  v_total int := 0;
  v_have int := 0;
  v_priced boolean := true;
begin
  select * into p from pharmacies where owner_id = auth.uid();
  if p.id is null or p.status <> 'approved' then raise exception 'You can answer once your pharmacy is checked.'; end if;
  if not public.pharmacy_is_checked(p) then raise exception 'Your licence has run out. Send the new one first.'; end if;
  select * into r from medicine_requests where id = p_request for update;
  select * into a from medicine_answers where request_id = p_request and pharmacy_id = p.id for update;
  if a.id is null then raise exception 'Request not found.'; end if;
  if r.status <> 'open' or r.closes_at < now() or a.state = 'not_chosen' or public.are_blocked(r.owner_id, p.owner_id) then
    raise exception 'This request has closed. The family can''t see new answers any more.';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) <> jsonb_array_length(r.items) then
    raise exception 'Say for each medicine if you have it.';
  end if;
  for x in select * from jsonb_array_elements(p_lines) loop
    if coalesce((x ->> 'have') = 'true', false) then
      v_have := v_have + 1;
      if x ->> 'price' is null then v_priced := false;
      elsif x ->> 'price' !~ '^[0-9]{1,6}$' then raise exception 'Check the prices. Use whole rupees.';
      else v_total := v_total + (x ->> 'price')::int; end if;
      if char_length(coalesce(trim(x ->> 'brand'), '')) > 60 then raise exception 'Some of these details can''t be saved. Check what you typed and try again.'; end if;
      v_lines := v_lines || jsonb_build_object('have', true, 'price', (x ->> 'price')::int, 'brand', coalesce(trim(x ->> 'brand'), ''));
    else
      v_lines := v_lines || jsonb_build_object('have', false, 'price', null, 'brand', '');
    end if;
  end loop;
  if v_have = 0 then raise exception 'If you have none of these, say that you don''t have it.'; end if;
  if coalesce(p_hold, 0) not in (2, 6, 24, 48) then raise exception 'Choose how long you can keep the medicines.'; end if;
  if char_length(v_note) > 300 then raise exception 'Some of these details can''t be saved. Check what you typed and try again.'; end if;
  update medicine_answers
     set state = 'answered', lines = v_lines, total = case when v_priced then v_total end, note = v_note, hold_hours = p_hold, answered_at = now(), seen_at = coalesce(seen_at, now())
   where id = a.id;
  -- Correcting an answer is no news.
  if a.state <> 'answered' then
    perform public.notify_once(r.owner_id, 'medicine', 'A pharmacy answered', 'Open your request to see what they have.', '/medicine/' || r.id, interval '3 minutes');
  end if;
end;
$$;

create or replace function public.counter_action(p_request uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p pharmacies;
  r medicine_requests;
  a medicine_answers;
begin
  select * into p from pharmacies where owner_id = auth.uid();
  select * into r from medicine_requests where id = p_request for update;
  select * into a from medicine_answers where request_id = p_request and pharmacy_id = p.id for update;
  if a.id is null or p.status <> 'approved' then raise exception 'Request not found.'; end if;

  if p_action = 'seen' then
    update medicine_answers set seen_at = now() where id = a.id and seen_at is null;
  elsif p_action = 'cant' and r.status = 'open' and r.closes_at > now() and a.state in ('asked', 'answered') then
    update medicine_answers set state = 'cant', lines = null, total = null, note = '', hold_hours = null, answered_at = now(), seen_at = coalesce(seen_at, now()) where id = a.id;
    if not exists (select 1 from medicine_answers where request_id = r.id and state <> 'cant') then
      perform public.tell_family(r.id, 'No pharmacy has it', 'Everyone we asked said no. Try a wider area or a hospital pharmacy.');
    end if;
  elsif p_action = 'ready' and r.pharmacy_id = p.id and r.status = 'reserved' then
    -- Whoever hears late still gets two hours.
    update medicine_requests set status = 'ready', ready_at = now(), hold_until = greatest(hold_until, now() + interval '2 hours') where id = r.id;
    perform public.tell_family(r.id, 'Ready to collect', case when r.has_rx then 'Take the prescription with you. Open it to see until when they keep it.' else 'Open it to see until when they keep it.' end);
  elsif p_action = 'collected' and r.pharmacy_id = p.id and r.status in ('reserved', 'ready') then
    update medicine_requests set status = 'collected', ended_at = now() where id = r.id;
    perform public.tell_family(r.id, 'Medicines collected', 'Compare them with the prescription before you use them.');
  elsif p_action = 'withdraw' and r.pharmacy_id = p.id and r.status in ('reserved', 'ready') then
    perform public.reopen_medicines(r.id);
  elsif p_action = 'not_collected' and r.pharmacy_id = p.id and r.status in ('reserved', 'ready') and r.hold_until < now() then
    update medicine_requests set status = 'cancelled', cancelled_by = 'pharmacy', ended_at = now() where id = r.id;
    perform public.tell_family(r.id, 'The medicines went back', 'The time to collect them has passed. You can ask again.');
  else
    raise exception 'That can''t be changed now.';
  end if;
end;
$$;

-- Nobody asks this pharmacy any more. What families reserved there comes first.
create or replace function public.close_my_pharmacy()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare p pharmacies;
begin
  select * into p from pharmacies where owner_id = auth.uid() for update;
  if p.id is null then return; end if;
  if p.status in ('suspended', 'rejected') then
    raise exception 'Our team is checking this account, so it cannot be deleted from the app right now. Write to support and we will help you.';
  end if;
  if exists (select 1 from medicine_requests where pharmacy_id = p.id and status in ('reserved', 'ready')) then
    raise exception 'Families still have medicines reserved at your pharmacy. Finish or give back those first, so they are told.';
  end if;
  delete from pharmacies where id = p.id;
end;
$$;

-- The pharmacy goes, from the app or from the dashboard. Whoever counted on it can choose another one.
create or replace function public.before_pharmacy_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  for r in select m.id from medicine_requests m join profiles f on f.id = m.owner_id where m.pharmacy_id = old.id and m.status in ('reserved', 'ready') loop
    perform public.reopen_medicines(r.id);
  end loop;
  return old;
end;
$$;
drop trigger if exists pharmacies_before_delete on public.pharmacies;
create trigger pharmacies_before_delete before delete on public.pharmacies for each row execute function public.before_pharmacy_delete();

-- ---------------------------------------------------------------------------
-- 6. Chat between the family and the chosen pharmacy
-- ---------------------------------------------------------------------------
grant select, insert on public.medicine_messages to authenticated;
drop policy if exists "both sides read medicine messages" on public.medicine_messages;
create policy "both sides read medicine messages" on public.medicine_messages for select to authenticated
  using (public.medicine_side(request_id, pharmacy_id) is not null
         or ((select public.is_admin()) and exists (select 1 from public.reports x where x.about = 'medicine' and x.subject_id = medicine_messages.request_id)));
drop policy if exists "both sides write medicine messages" on public.medicine_messages;
create policy "both sides write medicine messages" on public.medicine_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.medicine_side(request_id, pharmacy_id) is not null);

create or replace function public.before_medicine_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r medicine_requests; v_owner uuid;
begin
  select * into r from medicine_requests where id = new.request_id;
  -- The message belongs to the pharmacy that is chosen now, whatever the app sent.
  new.pharmacy_id := r.pharmacy_id;
  new.read_at := null;
  new.created_at := now();
  if r.id is null or not public.medicine_chat_open(r) then raise exception 'This chat is closed.'; end if;
  select owner_id into v_owner from pharmacies where id = r.pharmacy_id;
  if new.sender_id not in (r.owner_id, v_owner) then raise exception 'Request not found.'; end if;
  if public.are_blocked(r.owner_id, v_owner) then raise exception 'You can''t write to this person.'; end if;
  return new;
end;
$$;
drop trigger if exists medicine_messages_check on public.medicine_messages;
create trigger medicine_messages_check before insert on public.medicine_messages
  for each row execute function public.before_medicine_message();

create or replace function public.after_medicine_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_family uuid; v_owner uuid;
begin
  select r.owner_id into v_family from medicine_requests r where r.id = new.request_id;
  select p.owner_id into v_owner from pharmacies p where p.id = new.pharmacy_id;
  if new.sender_id = v_family then
    perform public.notify(v_owner, 'message', 'Message about a medicine request', left(new.body, 120), '/medicine/chat/' || new.request_id);
  else
    perform public.notify(v_family, 'message', 'Message from your pharmacy', left(new.body, 120), '/medicine/chat/' || new.request_id);
  end if;
  return new;
end;
$$;
drop trigger if exists medicine_messages_notify on public.medicine_messages;
create trigger medicine_messages_notify after insert on public.medicine_messages
  for each row execute function public.after_medicine_message();

create or replace function public.mark_medicine_read(p_request uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update medicine_messages m set read_at = now()
   where m.request_id = p_request and m.sender_id <> auth.uid() and m.read_at is null and public.medicine_side(m.request_id, m.pharmacy_id) is not null;
  update notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and link = '/medicine/chat/' || p_request;
$$;

-- What the chat page shows on top, for either side.
create or replace function public.medicine_chat(p_request uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', r.id, 'side', s.side, 'pharmacy_id', r.pharmacy_id, 'status', r.status, 'open', public.medicine_chat_open(r),
           'name', case s.side when 'family' then p.name else public.first_name(r.owner_id) end,
           'phone', case when not public.medicine_chat_open(r) or public.are_blocked(r.owner_id, p.owner_id) then null
                         when s.side = 'family' then p.phone when r.status in ('reserved', 'ready') then nullif(o.phone, '') end,
           'count', jsonb_array_length(r.items),
           'blocked', exists (select 1 from blocked_people b where b.blocker_id = auth.uid() and b.blocked_id = case s.side when 'family' then p.owner_id else r.owner_id end))
    from medicine_requests r
    join pharmacies p on p.id = r.pharmacy_id
    join profiles o on o.id = r.owner_id
    cross join lateral (select public.medicine_side(r.id, r.pharmacy_id) as side) s
   where r.id = p_request and s.side is not null;
$$;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'medicine_messages') then
    alter publication supabase_realtime add table public.medicine_messages;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Safety: reporting and blocking
-- ---------------------------------------------------------------------------
-- What two people had together at a pharmacy ends when one blocks the other. block_now() calls it.
create or replace function public.end_medicines_between(p_me uuid, p_person uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  -- I am the family: the pharmacy puts the medicines back.
  for r in update medicine_requests q set status = 'cancelled', cancelled_by = 'family', ended_at = now()
             from pharmacies p where p.id = q.pharmacy_id and p.owner_id = p_person and q.owner_id = p_me and q.status in ('reserved', 'ready')
           returning q.id, q.pharmacy_id loop
    perform public.tell_pharmacy(r.pharmacy_id, r.id, 'Medicine request cancelled', 'Nobody will collect these medicines. You can put them back.');
  end loop;
  -- I am the pharmacy: the family chooses another one.
  for r in select q.id from medicine_requests q join pharmacies p on p.id = q.pharmacy_id
            where p.owner_id = p_me and q.owner_id = p_person and q.status in ('reserved', 'ready') loop
    perform public.reopen_medicines(r.id);
  end loop;
  update medicine_answers a set state = 'cant' from medicine_requests q, pharmacies p
   where q.id = a.request_id and p.id = a.pharmacy_id and q.status = 'open' and a.state in ('asked', 'answered')
     and ((q.owner_id = p_me and p.owner_id = p_person) or (q.owner_id = p_person and p.owner_id = p_me));
end;
$$;

create or replace function public.block_medicine(p_request uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r medicine_requests; p pharmacies; v_side text;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  select * into r from medicine_requests where id = p_request;
  select * into p from pharmacies where id = r.pharmacy_id;
  v_side := public.medicine_side(r.id, p.id);
  if p.id is null or v_side is null or r.owner_id = p.owner_id then raise exception 'Person not found.'; end if;
  if v_side = 'family' then perform public.block_now(p.owner_id, p.name);
  else perform public.block_now(r.owner_id, public.first_name(r.owner_id)); end if;
end;
$$;

-- The family reports the pharmacy it chose, or a pharmacy reports a request it was asked.
create or replace function public.report_medicine(p_request uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_person uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please say what is wrong.'; end if;
  select case when r.owner_id = auth.uid() then p.owner_id
              when exists (select 1 from medicine_answers a join pharmacies m on m.id = a.pharmacy_id where a.request_id = r.id and m.owner_id = auth.uid()) then r.owner_id end
    into v_person
    from medicine_requests r left join pharmacies p on p.id = r.pharmacy_id
   where r.id = p_request;
  if v_person is null or v_person = auth.uid() then raise exception 'Not found.'; end if;
  insert into reports (reporter_id, reported_id, about, subject_id, reason) values (auth.uid(), v_person, 'medicine', p_request, left(trim(p_reason), 1500));
end;
$$;

-- As in update 11, and pharmacies too.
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
  elsif p_about = 'pharmacy' then select owner_id into v_person from pharmacies where id = p_id and status = 'approved';
  end if;
  if v_person is null then raise exception 'Not found.'; end if;
  if v_person = auth.uid() then raise exception 'You can''t report yourself.'; end if;
  insert into reports (reporter_id, reported_id, about, subject_id, reason)
  values (auth.uid(), v_person, p_about, case when p_about <> 'carer' then p_id end, left(trim(p_reason), 1500));
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Photos: licences for the reviewers, prescriptions for the chosen pharmacy
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('pharmacy-docs', 'pharmacy-docs', false), ('prescriptions', 'prescriptions', false) on conflict (id) do nothing;
update storage.buckets set public = false, file_size_limit = 15728640,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'] where id = 'pharmacy-docs';
update storage.buckets set public = false, file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] where id = 'prescriptions';

-- The pharmacy that was chosen, while the medicines wait there. Before, and afterwards, nobody but the family.
create or replace function public.may_open_prescription(p_file text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from medicine_requests r join pharmacies p on p.id = r.pharmacy_id
     where r.rx_photo = p_file and r.status in ('reserved', 'ready') and p.owner_id = auth.uid() and p.status = 'approved'
       and not public.are_blocked(r.owner_id, p.owner_id));
$$;

-- The licence photo behind a pharmacy that was checked, or that waits to be, stays where it is.
create or replace function public.licence_in_use(p_file text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from pharmacies p where p.status <> 'changes_requested' and (p.licence_photo = p_file or p.changes ->> 'licence_photo' = p_file));
$$;

drop policy if exists "pharmacies add licence photos" on storage.objects;
create policy "pharmacies add licence photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'pharmacy-docs' and (storage.foldername(name))[1] = (select auth.uid())::text
              and exists (select 1 from public.profiles p where p.id = (select auth.uid())) and public.my_file_count('pharmacy-docs') < 20);
drop policy if exists "pharmacies and reviewers see licence photos" on storage.objects;
create policy "pharmacies and reviewers see licence photos" on storage.objects for select to authenticated
  using (bucket_id = 'pharmacy-docs' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
drop policy if exists "pharmacies remove unused licence photos" on storage.objects;
create policy "pharmacies remove unused licence photos" on storage.objects for delete to authenticated
  using (bucket_id = 'pharmacy-docs' and (storage.foldername(name))[1] = (select auth.uid())::text and not public.licence_in_use(name));

drop policy if exists "families add prescriptions" on storage.objects;
create policy "families add prescriptions" on storage.objects for insert to authenticated
  with check (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = (select auth.uid())::text
              and exists (select 1 from public.profiles p where p.id = (select auth.uid())) and public.my_file_count('prescriptions') < 40);
drop policy if exists "families and the chosen pharmacy see prescriptions" on storage.objects;
create policy "families and the chosen pharmacy see prescriptions" on storage.objects for select to authenticated
  using (bucket_id = 'prescriptions' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.may_open_prescription(name)));
drop policy if exists "families remove prescriptions" on storage.objects;
create policy "families remove prescriptions" on storage.objects for delete to authenticated
  using (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- 9. Leaving Lotus Link, and the numbers on the tab bar
-- ---------------------------------------------------------------------------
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
  if exists (select 1 from medicine_requests r join pharmacies p on p.id = r.pharmacy_id where p.owner_id = auth.uid() and r.status in ('reserved', 'ready')) then
    raise exception 'Families still have medicines reserved at your pharmacy. Finish or give back those first, so they are told.';
  end if;
  if exists (select 1 from medicine_requests where owner_id = auth.uid() and status in ('reserved', 'ready')) then
    raise exception 'A pharmacy still keeps medicines for you. Collect them or cancel first, so the pharmacy is told.';
  end if;
  -- A report about a profile doesn't hold anybody: people who never met them can send one.
  if exists (select 1 from providers where id = auth.uid() and (status = 'suspended' or (status = 'under_review' and approved_at is not null)))
     or exists (select 1 from doctors where owner_id = auth.uid() and status = 'suspended')
     or exists (select 1 from pharmacies where owner_id = auth.uid() and status = 'suspended')
     or exists (select 1 from reports where reported_id = auth.uid() and not resolved and about in ('visit', 'medicine')) then
    raise exception 'Our team is checking this account, so it cannot be deleted from the app right now. Write to support and we will help you.';
  end if;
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
              where o.bucket_id in ('provider-docs', 'avatars', 'pharmacy-docs', 'prescriptions') and (storage.foldername(o.name))[1] = auth.uid()::text) then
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
           where (select auth.uid()) in (b.seeker_id, b.provider_id) and m.read_at is null and m.sender_id <> (select auth.uid()))
         + (select count(*)::int from medicine_requests r join medicine_messages m on m.request_id = r.id and m.pharmacy_id = r.pharmacy_id
             where r.owner_id = (select auth.uid()) and m.read_at is null and m.sender_id <> r.owner_id)
         + (select count(*)::int from pharmacies p join medicine_requests r on r.pharmacy_id = p.id join medicine_messages m on m.request_id = r.id and m.pharmacy_id = p.id
             where p.owner_id = (select auth.uid()) and m.read_at is null and m.sender_id = r.owner_id);
$$;

-- ---------------------------------------------------------------------------
-- 10. For reviewers
-- ---------------------------------------------------------------------------
create or replace function public.admin_pharmacies(p_id uuid default null, p_all boolean default false)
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
             'id', p.id, 'name', p.name, 'licence_no', p.licence_no, 'licence_until', p.licence_until, 'licence_photo', p.licence_photo,
             'pharmacist_name', p.pharmacist_name, 'pharmacist_no', p.pharmacist_no, 'phone', p.phone, 'address', p.address, 'district', p.district,
             'lat', p.lat, 'lng', p.lng, 'hours', p.hours, 'paused', p.paused, 'status', p.status, 'review_note', p.review_note, 'changes', p.changes,
             'checked_at', p.checked_at, 'sent_at', p.sent_at, 'account_name', a.full_name, 'account_phone', a.phone
           ) order by (p.status = 'submitted' or p.changes is not null) desc, p.sent_at), '[]'::jsonb)
      from pharmacies p join profiles a on a.id = p.owner_id
     where case when p_id is not null then p.id = p_id else coalesce(p_all, false) or p.status = 'submitted' or p.changes is not null end);
end;
$$;

create or replace function public.admin_review_pharmacy(p_pharmacy uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare p pharmacies; r record; v_note text := left(nullif(trim(p_note), ''), 600); v_no text;
begin
  if not public.is_admin() then raise exception 'Only reviewers can do this.'; end if;
  if p_decision not in ('approved', 'changes_requested', 'rejected', 'suspended') then raise exception 'Not a review decision: %', p_decision; end if;
  select * into p from pharmacies where id = p_pharmacy for update;
  if p.id is null then raise exception 'Not found.'; end if;
  if p.owner_id = auth.uid() then raise exception 'You cannot review your own application. Ask another reviewer.'; end if;
  if p_decision <> 'approved' and v_note is null then raise exception 'Please add a note for the applicant.'; end if;

  if p_decision = 'approved' then
    if p.status = 'approved' and p.changes is null then return; end if;
    v_no := coalesce(p.changes ->> 'licence_no', p.licence_no);
    if exists (select 1 from pharmacies x where x.id <> p.id and x.status = 'approved'
                and regexp_replace(upper(x.licence_no), '[^0-9A-Z]', '', 'g') = regexp_replace(upper(v_no), '[^0-9A-Z]', '', 'g')) then
      raise exception 'Another approved pharmacy already uses this licence number.';
    end if;
    if coalesce(p.changes ->> 'licence_until', p.licence_until::text)::date < (now() at time zone 'Asia/Colombo')::date then
      raise exception 'This licence has run out. Ask for the new one.';
    end if;
    if p.changes is not null then
      update pharmacies
         set name = changes ->> 'name', licence_no = changes ->> 'licence_no', licence_until = (changes ->> 'licence_until')::date, licence_photo = changes ->> 'licence_photo',
             pharmacist_name = changes ->> 'pharmacist_name', pharmacist_no = changes ->> 'pharmacist_no', phone = changes ->> 'phone', address = changes ->> 'address',
             district = changes ->> 'district', lat = (changes ->> 'lat')::double precision, lng = (changes ->> 'lng')::double precision, hours = changes -> 'hours', changes = null
       where id = p.id;
    end if;
    update pharmacies set status = 'approved', review_note = null, checked_by = auth.uid(), checked_at = now() where id = p.id;
    if p.status = 'approved' then
      perform public.notify(p.owner_id, 'pharmacy', 'Your new details are in', 'We checked them. Nothing else changes for you.', '/counter');
    else
      perform public.notify(p.owner_id, 'pharmacy', 'Your pharmacy is on Lotus Link', 'The licence is checked. Requests from nearby come in from now on.', '/counter');
    end if;
    return;
  end if;

  if p_decision = 'changes_requested' and p.status = 'approved' then
    -- The new details are not good yet; the old ones still count.
    if p.changes is null then raise exception 'That can''t be changed now.'; end if;
    update pharmacies set changes = null, review_note = v_note, checked_by = auth.uid() where id = p.id;
  else
    update pharmacies set status = p_decision, changes = null, review_note = v_note, checked_by = auth.uid() where id = p.id;
    -- Nobody should go to a pharmacy that is off the list.
    for r in select id from medicine_requests where pharmacy_id = p.id and status in ('reserved', 'ready') loop
      perform public.reopen_medicines(r.id);
    end loop;
    update medicine_answers a set state = 'cant' from medicine_requests q
     where q.id = a.request_id and a.pharmacy_id = p.id and q.status = 'open' and a.state in ('asked', 'answered');
  end if;
  perform public.notify(p.owner_id, 'pharmacy', 'About your pharmacy', v_note, '/counter');
end;
$$;

-- What a report about medicines is about. Only once somebody reported it, and never the prescription.
create or replace function public.admin_medicine(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only reviewers can do this.'; end if;
  if not exists (select 1 from reports where about = 'medicine' and subject_id = p_id) then raise exception 'Not found.'; end if;
  return (
    select jsonb_build_object(
        'id', r.id, 'items', r.items, 'note', r.note, 'has_rx', r.has_rx, 'need', r.need, 'district', r.district, 'status', r.status, 'created_at', r.created_at,
        'chosen_at', r.chosen_at, 'ready_at', r.ready_at, 'ended_at', r.ended_at, 'cancelled_by', r.cancelled_by, 'lines', r.lines, 'total', r.total,
        'family', jsonb_build_object('id', f.id, 'name', f.full_name, 'phone', f.phone),
        'pharmacy', case when p.id is not null then jsonb_build_object('id', p.id, 'owner_id', p.owner_id, 'name', p.name, 'phone', p.phone) end,
        'reports', (select jsonb_agg(jsonb_build_object('id', x.id, 'reason', x.reason, 'created_at', x.created_at, 'resolved', x.resolved,
                                                         'by', case when x.reporter_id = r.owner_id then 'family' else 'pharmacy' end,
                                                         'by_name', case when x.reporter_id = r.owner_id then f.full_name else (select y.name from pharmacies y where y.owner_id = x.reporter_id) end) order by x.created_at desc)
                      from reports x where x.about = 'medicine' and x.subject_id = r.id),
        'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body, 'created_at', m.created_at, 'by', case when m.sender_id = r.owner_id then 'family' else 'pharmacy' end) order by m.created_at), '[]'::jsonb)
                       from medicine_messages m where m.request_id = r.id))
      from medicine_requests r join profiles f on f.id = r.owner_id left join pharmacies p on p.id = r.pharmacy_id
     where r.id = p_id);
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
    'doctors_to_review', (select count(*) from doctors where status = 'submitted'),
    'pharmacies_to_review', (select count(*) from pharmacies where status = 'submitted' or changes is not null)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. What has been over for two years goes, as the privacy page promises
-- ---------------------------------------------------------------------------
-- The Review tab calls this when a reviewer opens it. Some hundred at a time, so nobody waits for it.
create or replace function public.tidy_old_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_was text := current_setting('lotus.internal', true);
  v_end timestamptz := now() - interval '2 years';
begin
  if not public.is_admin() then raise exception 'Only reviewers can do this.'; end if;
  perform set_config('lotus.internal', 'on', true);

  -- A care request takes its visit, messages, notes and ratings with it. Weekly visits and an open report keep it.
  delete from care_requests where id in (
    select r.id from care_requests r
     where r.created_at < v_end and r.start_at + make_interval(days => greatest(coalesce(r.days, 1), 1)) < v_end
       and not exists (select 1 from care_plans c where c.request_id = r.id and (c.status = 'active' or coalesce(c.ended_at, now()) > v_end))
       and not exists (select 1 from bookings b where b.request_id = r.id
                        and (b.status in ('confirmed', 'in_progress') or exists (select 1 from reports x where x.booking_id = b.id and not x.resolved)))
     order by r.created_at limit 500);
  update providers p set rating_avg = s.stars, rating_count = s.n
    from (select x.id, coalesce(avg(v.stars), 0)::numeric(3, 2) as stars, count(v.id)::int as n
            from providers x left join reviews v on v.target_id = x.id where x.rating_count > 0 group by x.id) s
   where p.id = s.id and p.rating_count <> s.n;

  delete from doctor_visits where id in (
    select v.id from doctor_visits v left join doctor_sessions s on s.id = v.session_id
     where v.created_at < v_end and coalesce(s.starts_at, v.out_starts_at, v.created_at) < v_end
     order by v.created_at limit 500);

  delete from medicine_requests where id in (
    select r.id from medicine_requests r
     where r.created_at < v_end and r.status not in ('reserved', 'ready')
       and not exists (select 1 from reports x where x.about = 'medicine' and x.subject_id = r.id and not x.resolved)
     order by r.created_at limit 500);

  delete from reports where id in (select x.id from reports x where x.resolved and x.created_at < v_end order by x.created_at limit 500);
  delete from notifications where id in (select n.id from notifications n where n.created_at < v_end order by n.created_at limit 2000);
  perform set_config('lotus.internal', coalesce(v_was, ''), true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 12. Who may call what
-- ---------------------------------------------------------------------------
-- Signed-in people call the app's functions, nobody else does, and the helpers stay inside the database.
revoke execute on function
  public.search_pharmacies(text, text, double precision, double precision, uuid, int), public.pharmacies_in_reach(double precision, double precision, text),
  public.ask_pharmacies(jsonb, text, boolean, text, text, text, double precision, double precision, uuid, boolean), public.my_medicines(uuid), public.choose_pharmacy(uuid),
  public.update_medicine(uuid, text), public.apply_as_pharmacy(jsonb), public.update_my_pharmacy(text, jsonb, boolean), public.my_pharmacy(), public.counter(uuid),
  public.answer_medicine(uuid, jsonb, text, int), public.counter_action(uuid, text), public.close_my_pharmacy(), public.mark_medicine_read(uuid), public.medicine_chat(uuid),
  public.block_medicine(uuid), public.report_medicine(uuid, text), public.report_listing(text, uuid, text), public.admin_pharmacies(uuid, boolean),
  public.admin_review_pharmacy(uuid, text, text), public.admin_medicine(uuid), public.admin_stats(), public.tidy_old_data(), public.my_unread(), public.delete_my_account(),
  public.medicine_side(uuid, uuid), public.may_open_prescription(text), public.licence_in_use(text)
  from public, anon;
grant execute on function
  public.search_pharmacies(text, text, double precision, double precision, uuid, int), public.pharmacies_in_reach(double precision, double precision, text),
  public.ask_pharmacies(jsonb, text, boolean, text, text, text, double precision, double precision, uuid, boolean), public.my_medicines(uuid), public.choose_pharmacy(uuid),
  public.update_medicine(uuid, text), public.apply_as_pharmacy(jsonb), public.update_my_pharmacy(text, jsonb, boolean), public.my_pharmacy(), public.counter(uuid),
  public.answer_medicine(uuid, jsonb, text, int), public.counter_action(uuid, text), public.close_my_pharmacy(), public.mark_medicine_read(uuid), public.medicine_chat(uuid),
  public.block_medicine(uuid), public.report_medicine(uuid, text), public.report_listing(text, uuid, text), public.admin_pharmacies(uuid, boolean),
  public.admin_review_pharmacy(uuid, text, text), public.admin_medicine(uuid), public.admin_stats(), public.tidy_old_data(), public.my_unread(), public.delete_my_account(),
  -- The access rules above ask these three.
  public.medicine_side(uuid, uuid), public.may_open_prescription(text), public.licence_in_use(text)
  to authenticated, service_role;
revoke execute on function
  public.pharmacy_is_checked(public.pharmacies), public.pharmacy_json(public.pharmacies), public.hours_ok(jsonb),
  public.pharmacies_for(double precision, double precision, text, uuid), public.clean_medicines(jsonb), public.medicine_chat_open(public.medicine_requests),
  public.tell_family(uuid, text, text), public.tell_pharmacy(uuid, uuid, text, text), public.reopen_medicines(uuid), public.before_pharmacy_delete(),
  public.before_medicine_message(), public.after_medicine_message(), public.end_medicines_between(uuid, uuid), public.check_leaving()
  from public, anon, authenticated;
grant execute on function
  public.pharmacy_is_checked(public.pharmacies), public.pharmacy_json(public.pharmacies), public.hours_ok(jsonb),
  public.pharmacies_for(double precision, double precision, text, uuid), public.clean_medicines(jsonb), public.medicine_chat_open(public.medicine_requests),
  public.tell_family(uuid, text, text), public.tell_pharmacy(uuid, uuid, text, text), public.reopen_medicines(uuid), public.before_pharmacy_delete(),
  public.before_medicine_message(), public.after_medicine_message(), public.end_medicines_between(uuid, uuid), public.check_leaving()
  to service_role;
