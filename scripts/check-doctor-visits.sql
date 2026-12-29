-- Plays a whole evening at a clinic, and tries what nobody may do. Run it with scripts/check-doctor-visits.sh, or on a
-- private copy of the backend. Everything happens inside one transaction that is taken back at the end.
\set QUIET on
\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned
begin;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAILED: %', what; end if; perform set_config('t.n', (coalesce(nullif(current_setting('t.n', true), ''), '0')::int + 1)::text, false); end $$;
create or replace function pg_temp.refused(q text, part text, what text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then perform pg_temp.check(sqlerrm like '%' || part || '%', what || ' (said: ' || sqlerrm || ')'); return; end;
  raise exception 'FAILED, it was allowed: %', what;
end $$;
-- Signs in as person n, or out with 0.
create or replace function pg_temp.me(u int) returns void language sql as $$
  select set_config('request.jwt.claims', case when u = 0 then '' else json_build_object('sub', '00000000-0000-0000-0000-00000000000' || u, 'role', 'authenticated')::text end, false),
         set_config('request.jwt.claim.sub', case when u = 0 then '' else '00000000-0000-0000-0000-00000000000' || u end, false) $$;

-- 1 a family, 2 another family, 3 a carer, 4 a doctor, 5 a reviewer, 6 a second doctor, 7 a third family, 8 a third doctor
insert into auth.users (id, email, raw_user_meta_data) select ('00000000-0000-0000-0000-00000000000' || i)::uuid, 'visits' || i || '@example.com', jsonb_build_object('full_name', 'Person' || i || ' Test') from generate_series(1, 8) i;
insert into public.profiles (id, full_name, phone) select id, raw_user_meta_data ->> 'full_name', '' from auth.users where email like 'visits_@example.com' on conflict (id) do nothing;
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-000000000005';
create temp table ids (k text primary key, v uuid); grant all on ids to authenticated;
create or replace function pg_temp.id(x text) returns uuid language sql as $$ select v from ids where k = x $$;
-- One visit as the person who is signed in sees it, and the alerts of that person.
create or replace function pg_temp.visit(x text) returns jsonb language sql as $$ select public.my_doctor_visits(pg_temp.id(x)) -> 0 $$;
create or replace function pg_temp.told(what text) returns int language sql as $$ select count(*)::int from public.notifications where user_id = auth.uid() and title = what $$;
create or replace function pg_temp.person(n int) returns jsonb language sql as $$ select x from jsonb_array_elements(public.desk_queue(pg_temp.id('session')) -> 'people') x where (x ->> 'number')::int = n $$;
create or replace function pg_temp.next(x text) returns void language sql as $$ select public.desk_action(pg_temp.id('session'), 'next', pg_temp.id(x)) $$;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;

-- A doctor applies, and can do nothing until a reviewer has looked.
select pg_temp.me(4);
select pg_temp.refused($$select public.save_doctor_place(null, 'Test Clinic', '1 Test Road', 'Colombo', 6.9, 79.9, 1500)$$, 'doctor details first', 'no clinic without a doctor');
insert into ids values ('doctor', public.apply_as_doctor('Dr. Test One', 'T-1', 'general', '{sinhala,english}'));
select public.apply_as_doctor('Dr. Test One', 'T-1', 'general', '{sinhala,english}') is null;
insert into ids values ('place', public.save_doctor_place(null, 'Test Clinic', '1 Test Road', 'Colombo', 6.9, 79.9, 1500));
select pg_temp.refused($$select public.save_doctor_place(null, 'X', '1 Test Road', 'Colombo', 6.9, 79.9, 1500)$$, 'Add the name', 'a clinic needs a name');
select pg_temp.refused($$select public.add_doctor_sessions(pg_temp.id('place'), now() + interval '1 hour', 8, 5)$$, 'once your details are checked', 'no sessions before approval');
select pg_temp.refused($$update public.doctors set status = 'approved'$$, 'permission denied', 'a doctor cannot approve themselves');
select pg_temp.refused($$select public.admin_review_doctor(pg_temp.id('doctor'), 'approved')$$, 'Only reviewers', 'only reviewers approve');
select pg_temp.refused($$select public.admin_doctors()$$, 'Only reviewers', 'only reviewers see who applied');
select pg_temp.me(1);
select pg_temp.check(public.search_doctors() = '[]', 'an unchecked doctor is not listed');
select pg_temp.check(public.open_doctor_sessions(pg_temp.id('doctor')) = '[]', 'and has no sessions to take a number for');
select pg_temp.me(5);
select pg_temp.check(pg_temp.told('New doctor to check') = 1, 'the reviewer hears about an application once, however often it is sent');
select pg_temp.check(jsonb_array_length(public.admin_doctors()) = 1 and (public.admin_stats() ->> 'doctors_to_review')::int = 1, 'the reviewer sees the application, and the number on the badge');
select pg_temp.refused($$select public.admin_review_doctor(pg_temp.id('doctor'), 'rejected')$$, 'add a note', 'a no needs a reason');
select public.admin_review_doctor(pg_temp.id('doctor'), 'approved');
select pg_temp.check(public.admin_doctors() = '[]' and jsonb_array_length(public.admin_doctors(null, true)) = 1, 'checked doctors leave the waiting list and stay in the full one');
-- The same SLMC number can't be used twice, however it is typed.
select pg_temp.me(6);
insert into ids values ('copy', public.apply_as_doctor('Dr. Copy', ' t 1', 'heart', '{}'));
select pg_temp.refused($$select public.save_doctor_place(pg_temp.id('place'), 'Taken over', '1 Test Road', 'Colombo', 6.9, 79.9, 1)$$, 'not found', 'nobody changes the clinic of another doctor');
select pg_temp.refused($$select public.remove_doctor_place(pg_temp.id('place'))$$, 'not found', 'or removes it');
select pg_temp.refused($$select public.add_doctor_sessions(pg_temp.id('place'), now() + interval '1 hour', 8, 5)$$, 'once your details are checked', 'or adds sessions there');
select pg_temp.me(5);
select pg_temp.refused($$select public.admin_review_doctor(pg_temp.id('copy'), 'approved')$$, 'already uses this SLMC', 'one SLMC number, one doctor');
select public.admin_review_doctor(pg_temp.id('copy'), 'changes_requested', 'Check your number');
select pg_temp.me(6);
select pg_temp.check(public.my_desk() -> 'doctor' ->> 'review_note' = 'Check your number' and pg_temp.told('About your doctor details') = 1, 'the doctor reads what to change');
select public.apply_as_doctor('Dr. Test Six', 'T-6', 'heart', '{}') is null;

select pg_temp.me(4);
select pg_temp.check(pg_temp.told('Your clinic can open') = 1, 'the doctor hears that the clinic can open');
select pg_temp.refused($$select public.apply_as_doctor('Dr. Other Name', 'T-1', 'general', '{}')$$, 'already checked', 'the name stays as it was checked');
select pg_temp.check(public.add_doctor_sessions(pg_temp.id('place'), date_trunc('minute', now()) + interval '10 minutes', 8, 5, 4) = 4, 'four weeks of sessions');
insert into ids values ('place2', public.save_doctor_place(null, 'Second Clinic', '2 Test Road', 'Galle', null, null, null));
select pg_temp.refused($$select public.add_doctor_sessions(pg_temp.id('place2'), date_trunc('minute', now()) + interval '10 minutes', 8, 5)$$, 'already have a session', 'nobody is at two clinics at the same time');
select pg_temp.refused($$select public.add_doctor_sessions(pg_temp.id('place'), now() - interval '1 hour', 8, 5)$$, 'has passed', 'no session in the past');
select pg_temp.refused($$select public.add_doctor_sessions(pg_temp.id('place'), now() + interval '3 years', 8, 5)$$, 'Check the date', 'or years away');
select pg_temp.refused($$select public.remove_doctor_place(pg_temp.id('place'))$$, 'Cancel the sessions', 'a clinic with sessions stays');
insert into ids select 'session', (public.my_desk() -> 'sessions' -> 0 ->> 'id')::uuid;

-- Families take numbers.
select pg_temp.me(1);
select pg_temp.check(public.search_doctors('test clinic') -> 0 ->> 'full_name' = 'Dr. Test One', 'found by the name of the clinic');
select pg_temp.check(public.search_doctors(null, 'heart') = '[]', 'not found under another kind');
select pg_temp.check(jsonb_array_length(public.search_doctors(null, null, 'Galle')) = 1 and public.search_doctors(null, null, 'Kandy') = '[]', 'found in the districts of the clinics');
select pg_temp.check(public.open_doctor_sessions(pg_temp.id('doctor')) -> 0 ->> 'number' = '1', 'the next number is shown before booking');
select pg_temp.refused($$select public.book_doctor(pg_temp.id('session'), 'Amma', 70, '', 30, false)$$, 'Tick the box', 'no booking without consent');
select pg_temp.refused($$select public.book_doctor(pg_temp.id('session'), '  ', 70, '', 30, true)$$, 'who is seeing', 'or without a name');
insert into ids values ('v1', public.book_doctor(pg_temp.id('session'), 'Amma', 70, 'Cough', 30, true));
insert into ids values ('v2', public.book_doctor(pg_temp.id('session'), 'Thaththa', 72, '', 30, true));
insert into ids values ('v3', public.book_doctor(pg_temp.id('session'), 'Nangi', 20, '', 30, true));
select pg_temp.refused($$select public.book_doctor(pg_temp.id('session'), 'Malli', 20, '', 30, true)$$, 'already have 3', 'nobody collects numbers');
select pg_temp.me(2);
insert into ids values ('w4', public.book_doctor(pg_temp.id('session'), 'Siya', 81, 'Private reason', 45, true));
select pg_temp.check(public.my_doctor_visits(pg_temp.id('v1')) = '[]', 'another family cannot open the visit');
select pg_temp.check((select count(id) from public.doctor_visits) = 1, 'and finds only its own in the table');
select pg_temp.refused($$select patient_label from public.doctor_visits$$, 'permission denied', 'and no names there, not even its own');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('v1'), 'cancel')$$, 'not found', 'or cancel it');
select pg_temp.refused($$select public.save_doctor_note(pg_temp.id('v1'), 'x', '', '', null, true)$$, 'not found', 'or write a note');
select pg_temp.refused($$select public.desk_queue(pg_temp.id('session'))$$, 'not found', 'or open the counter');
select pg_temp.refused($$select public.desk_action(pg_temp.id('session'), 'arrived')$$, 'not found', 'or run it');
select pg_temp.refused($$insert into public.doctor_visits (owner_id, session_id, number, patient_label) values (auth.uid(), pg_temp.id('session'), 1, 'x')$$, 'permission denied', 'or write to the table');
select pg_temp.refused($$select public.doctor_queue(pg_temp.id('session'), 1)$$, 'permission denied', 'helpers stay inside');
select pg_temp.refused($$select public.doctor_notify(pg_temp.id('v1'), 'x', 'x')$$, 'permission denied', 'nobody sends alerts to others');
select pg_temp.refused($$select public.doctor_session_off(pg_temp.id('session'))$$, 'permission denied', 'or cancels a session of others');
select pg_temp.refused($$select * from public.doctor_notes$$, 'permission denied', 'notes are not readable');
select pg_temp.refused($$select * from public.doctors$$, 'permission denied', 'nor the doctors');
select pg_temp.refused($$select * from public.doctor_sessions$$, 'permission denied', 'nor the sessions');
insert into ids values ('w5', public.book_doctor(pg_temp.id('session'), 'Aachchi', 80, '', 45, true));
select pg_temp.refused($$select public.book_doctor(pg_temp.id('session'), 'Late', 20, '', 30, true)$$, 'are taken', 'a full session is full');
select pg_temp.check((pg_temp.visit('w4') -> 'queue' ->> 'ahead')::int = 3, 'three people ahead of number 4');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('w4'), 'seen')$$, 'changed now', 'the clinic says who was seen, not the family');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('w4'), 'serving', '3')$$, 'changed now', 'and which number is inside');

-- The evening starts.
select pg_temp.me(4);
select pg_temp.check(pg_temp.person(4) ->> 'reason' = 'Private reason', 'the clinic sees what a visit is about');
select pg_temp.refused($$select pg_temp.next('v1')$$, 'first', 'nobody goes in before the doctor is here');
select pg_temp.refused($$select public.desk_action(pg_temp.id('session'), 'late', null, '999')$$, 'Check the number', 'late has a limit');
select public.desk_action(pg_temp.id('session'), 'late', null, '30');
select public.desk_action(pg_temp.id('session'), 'late', null, '30');
select public.desk_action(pg_temp.id('session'), 'arrived');
select public.desk_action(pg_temp.id('session'), 'arrived');
select pg_temp.refused($$select pg_temp.next('v2')$$, 'moved on', 'nobody is skipped');
select pg_temp.refused($$select public.desk_action(pg_temp.id('session'), 'next')$$, 'moved on', 'a tap without a person moves nothing');
select pg_temp.next('v1');
select pg_temp.refused($$select pg_temp.next('v1')$$, 'moved on', 'a second tap for the same person moves nothing');
select pg_temp.check(pg_temp.person(1) ->> 'status' = 'inside' and pg_temp.person(2) ->> 'status' = 'booked', 'number 1 is inside');
select pg_temp.me(2);
select pg_temp.check((select array_agg(title order by title) from public.notifications where link = '/visit/' || pg_temp.id('w4')) = array['Nearly your turn', 'The doctor is here', 'The doctor is running late'], 'number 4 heard about the delay, the arrival and that it is close, each once');
select pg_temp.check((select count(*) from public.notifications where link = '/visit/' || pg_temp.id('w5')) = 2, 'number 5 is not close yet');
select pg_temp.check((select bool_and(title || body !~ 'Siya|Test One|Private') from public.notifications where user_id = auth.uid()), 'alerts name neither the patient nor the doctor');
select pg_temp.me(1);
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('v1'), 'cancel')$$, 'changed now', 'whoever is inside cannot give the number back');
select pg_temp.me(4);
select pg_temp.next('v2');
select public.desk_action(pg_temp.id('session'), 'missed', pg_temp.id('v3'));
select pg_temp.me(2);
select pg_temp.check((pg_temp.visit('w4') -> 'queue' ->> 'ahead')::int = 1, 'somebody who is not there no longer counts');
select pg_temp.check((pg_temp.visit('w4') -> 'queue' ->> 'seen')::int = 1, 'one person was seen');
select pg_temp.check(pg_temp.told('Nearly your turn') = 2, 'number 5 hears it too when the line gets shorter, and nobody hears it twice');
select pg_temp.me(1);
select pg_temp.check(pg_temp.told('Your number was called') = 1, 'number 3 hears that the number was called');
select pg_temp.me(4);
select public.desk_action(pg_temp.id('session'), 'back', pg_temp.id('v3'));
select pg_temp.next('v3');
select pg_temp.check(pg_temp.person(3) ->> 'status' = 'inside', 'back in line goes next');
select public.desk_action(pg_temp.id('session'), 'walk_in', null, 'Mr. Walk');
select public.desk_action(pg_temp.id('session'), 'walk_in');
select pg_temp.check(pg_temp.person(6) ->> 'patient_label' = 'Mr. Walk' and pg_temp.person(7) ->> 'patient_label' = '' and (pg_temp.person(7) ->> 'walk_in')::boolean, 'walk-ins get the next numbers, with or without a name');
select pg_temp.refused($$select public.desk_action(pg_temp.id('session'), 'cancel')$$, 'changed now', 'an evening that started ends, it is not cancelled');
select pg_temp.refused('select public.delete_my_account()', 'still have a number at your clinic', 'a doctor does not leave people in line');

-- A carer goes along with Siya.
reset role;
insert into public.providers (id, types, nic, district, town, lat, lng, services, status) values ('00000000-0000-0000-0000-000000000003', '{attendant}', '199012345678', 'Colombo', 'X', 6.9, 79.9, '{clinic_escort}', 'approved');
select set_config('lotus.internal', 'on', false);
insert into public.care_requests (id, seeker_id, provider_type, district, lat, lng, start_at, consent_health_data, status)
  select ('10000000-0000-0000-0000-00000000000' || i)::uuid, '00000000-0000-0000-0000-000000000002', 'attendant', 'Colombo', 6.9, 79.9, now() + interval '1 hour', true, (case i when 1 then 'filled' else 'open' end)::public.request_status from generate_series(1, 2) i;
insert into public.bookings (id, request_id, seeker_id, provider_id, status) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'confirmed');
select set_config('lotus.internal', '', false);
set role authenticated;
select pg_temp.me(3);
select pg_temp.check(public.my_doctor_visits(pg_temp.id('w4')) = '[]', 'the carer sees nothing before the visit is linked');
select pg_temp.me(1);
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('v2'), 'link', '10000000-0000-0000-0000-000000000001')$$, 'Request not found', 'nobody links the request of another family');
select pg_temp.me(2);
select public.update_doctor_visit(pg_temp.id('w4'), 'link', '10000000-0000-0000-0000-000000000001');
select public.update_doctor_visit(pg_temp.id('w4'), 'questions', 'Can the dose be lower?');
select pg_temp.me(3);
select pg_temp.check(public.visit_of_request('10000000-0000-0000-0000-000000000001') = pg_temp.id('w4'), 'the booking leads the carer to the visit');
select pg_temp.check(public.my_doctor_visits() = '[]', 'it is not one of the carer''s own visits');
select pg_temp.check(pg_temp.visit('w4') ->> 'role' = 'carer' and pg_temp.visit('w4') ->> 'questions' = 'Can the dose be lower?', 'the carer sees what to ask');
select pg_temp.check(pg_temp.visit('w4') ->> 'reason' = '', 'but not what the visit is about');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('w4'), 'cancel')$$, 'changed now', 'the carer cannot cancel');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('w4'), 'questions', '')$$, 'changed now', 'or change the questions');
select pg_temp.refused($$select public.save_doctor_note(pg_temp.id('w4'), 'x', '', '', null, true)$$, 'once the visit has started', 'no notes before the visit');
select public.update_doctor_visit(pg_temp.id('w4'), 'here');
select pg_temp.me(4);
select pg_temp.check(pg_temp.person(4) ->> 'status' = 'here', 'the clinic sees who is there');
select pg_temp.next('w4');
select pg_temp.me(3);
select pg_temp.check(pg_temp.told('It is your turn') = 1, 'the carer hears that it is the turn');
select pg_temp.refused($$select public.save_doctor_note(pg_temp.id('w4'), 'Rest', '', '', null, false)$$, 'Ask the patient', 'no notes without the patient''s yes');
select pg_temp.refused($$select public.save_doctor_note(pg_temp.id('w4'), ' ', '', '', null, true)$$, 'Write something', 'or empty ones');
select public.save_doctor_note(pg_temp.id('w4'), 'Rest for a week', 'Same as before', '', current_date + 14, true);
select public.save_doctor_note(pg_temp.id('w4'), 'Rest for two weeks', 'Same as before', '', current_date + 14, true);
select pg_temp.me(2);
select pg_temp.check(pg_temp.visit('w4') -> 'note' ->> 'by' = 'Person3' and pg_temp.visit('w4') -> 'note' ->> 'said' = 'Rest for two weeks', 'the family reads the carer''s notes');
select pg_temp.check(pg_temp.told('What the doctor said') = 1, 'and is told about them once');
select pg_temp.me(4);
select pg_temp.check(public.desk_queue(pg_temp.id('session'))::text !~ 'Rest for|dose be lower', 'the clinic sees neither the notes nor the questions');
reset role;
update public.bookings set status = 'completed', completed_at = now() - interval '2 days' where id = '20000000-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.me(3);
select pg_temp.check(public.my_doctor_visits(pg_temp.id('w4')) = '[]', 'two days later the carer sees nothing any more');
select pg_temp.refused($$select public.save_doctor_note(pg_temp.id('w4'), 'x', '', '', null, true)$$, 'not found', 'and writes nothing');

-- A number from a hospital that is not on Lotus Link.
select pg_temp.me(1);
insert into ids values ('out', public.add_doctor_number('Dr. Elsewhere', 'Test Hospital', 'Kandy', now() + interval '2 hours', 22, 'Amma', 70, 60, true));
select pg_temp.refused($$select public.add_doctor_number('Dr. Elsewhere', 'Test Hospital', 'Kandy', now() + interval '2 hours', 0, 'Amma', 70, 60, true)$$, 'Check the number', 'number 0 does not exist');
select pg_temp.refused($$select public.add_doctor_number('Dr. Elsewhere', 'Test Hospital', 'Kandy', now() - interval '2 days', 5, 'Amma', 70, 60, true)$$, 'has passed', 'nor a visit of last week');
select pg_temp.check((pg_temp.visit('out') -> 'queue' ->> 'ahead')::int = 21, 'number 22 has 21 people before it');
select public.update_doctor_visit(pg_temp.id('out'), 'serving', '18');
select pg_temp.check((pg_temp.visit('out') -> 'queue' ->> 'ahead')::int = 4, 'and 4 once number 18 is inside');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('out'), 'serving', 'abc')$$, 'Check the number', 'words are no number');
select public.update_doctor_visit(pg_temp.id('out'), 'seen');
select pg_temp.check(pg_temp.visit('out') ->> 'status' = 'seen', 'it ends when the family says so');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('out'), 'cancel')$$, 'already over', 'over is over');
select pg_temp.check(jsonb_array_length(public.my_doctor_visits()) = 4, 'all my visits are listed');

-- The evening ends with somebody still in line.
select pg_temp.me(4);
select public.desk_action(pg_temp.id('session'), 'end');
select pg_temp.refused($$select public.desk_action(pg_temp.id('session'), 'walk_in')$$, 'over', 'after the end nothing moves');
select pg_temp.me(2);
select pg_temp.check(pg_temp.told('The clinic has finished') = 1 and pg_temp.visit('w5') ->> 'status' = 'missed', 'whoever was not seen is told');
select pg_temp.check(pg_temp.visit('w4') ->> 'status' = 'seen', 'whoever was inside was seen');
select public.update_doctor_visit(pg_temp.id('w5'), 'seen');
select pg_temp.check(pg_temp.visit('w5') ->> 'status' = 'seen', 'afterwards the family can say that they were seen');

-- The doctor cancels next week. Nobody is needed to go along any more.
select pg_temp.me(2);
insert into ids select 'next', (public.open_doctor_sessions(pg_temp.id('doctor')) -> 0 ->> 'id')::uuid;
insert into ids values ('n1', public.book_doctor(pg_temp.id('next'), 'Siya', 81, '', 30, true));
select public.update_doctor_visit(pg_temp.id('n1'), 'link', '10000000-0000-0000-0000-000000000002');
select pg_temp.me(4);
select public.desk_action(pg_temp.id('next'), 'cancel');
select pg_temp.refused($$select public.desk_action(pg_temp.id('next'), 'arrived')$$, 'over', 'a cancelled session stays cancelled');
select pg_temp.me(2);
select pg_temp.check(pg_temp.visit('n1') ->> 'status' = 'cancelled' and pg_temp.visit('n1') ->> 'session_status' = 'cancelled', 'the number is cancelled with it');
select pg_temp.check(pg_temp.told('The doctor can''t come') = 1, 'and the family is told');
select pg_temp.check((select status from public.care_requests where id = '10000000-0000-0000-0000-000000000002') = 'cancelled', 'the open request for somebody to go along ends with it');
select pg_temp.me(4);
select pg_temp.check(public.add_doctor_sessions(pg_temp.id('place'), date_trunc('minute', now()) + interval '7 days 10 minutes', 8, 5) = 1, 'the time of a cancelled session is free again');

-- A family gives a number back while the carer is booked.
reset role;
select set_config('lotus.internal', 'on', false);
insert into public.care_requests (id, seeker_id, provider_type, district, lat, lng, start_at, consent_health_data, status) values ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'attendant', 'Colombo', 6.9, 79.9, now() + interval '14 days', true, 'filled');
insert into public.bookings (id, request_id, seeker_id, provider_id, status) values ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'confirmed');
select set_config('lotus.internal', '', false);
set role authenticated;
select pg_temp.me(2);
insert into ids select 'later', (public.open_doctor_sessions(pg_temp.id('doctor')) -> 1 ->> 'id')::uuid;
insert into ids values ('n2', public.book_doctor(pg_temp.id('later'), 'Siya', 81, '', 30, true));
select public.update_doctor_visit(pg_temp.id('n2'), 'link', '10000000-0000-0000-0000-000000000003');
select public.update_doctor_visit(pg_temp.id('n2'), 'cancel');
select pg_temp.check((select status from public.bookings where id = '20000000-0000-0000-0000-000000000003') = 'confirmed', 'the booking of the carer stays for the family to decide');
select pg_temp.me(3);
select pg_temp.check(pg_temp.told('The doctor visit is cancelled') = 1, 'and the carer is told');
reset role;
update public.bookings set status = 'cancelled' where id = '20000000-0000-0000-0000-000000000003';
set role authenticated;

-- Two days later nobody at the clinic can read the names of that evening any more.
reset role;
update public.doctor_sessions set starts_at = now() - interval '3 days' where id = pg_temp.id('session');
set role authenticated;
select pg_temp.me(4);
select pg_temp.refused($$select public.desk_queue(pg_temp.id('session'))$$, 'not found', 'the clinic no longer sees the names of days ago');
select public.desk_action(pg_temp.id('later'), 'end');
reset role;
select pg_temp.check((select count(*) from public.doctor_visits where session_id = pg_temp.id('session') and owner_id is null and patient_label <> '') = 0, 'the names of walk-ins are gone');
set role authenticated;

-- Taken off the list.
select pg_temp.me(1);
insert into ids select 'last', (public.open_doctor_sessions(pg_temp.id('doctor')) -> 0 ->> 'id')::uuid;
insert into ids values ('n3', public.book_doctor(pg_temp.id('last'), 'Amma', 70, '', 30, true));
select pg_temp.me(5);
select public.admin_review_doctor(pg_temp.id('doctor'), 'suspended', 'Checking');
select pg_temp.me(1);
select pg_temp.check(pg_temp.visit('n3') ->> 'status' = 'cancelled', 'nobody travels to a suspended doctor');
select pg_temp.check(pg_temp.told('The doctor can''t come') = 1, 'and only those still in line are told');
select pg_temp.check(public.search_doctors() = '[]', 'a suspended doctor is not listed');
select pg_temp.me(4);
select pg_temp.refused($$select public.desk_queue(pg_temp.id('last'))$$, 'not found', 'a suspended doctor loses the counter');
select pg_temp.refused('select public.delete_my_account()', 'checking this account', 'and cannot delete the account to start again');
select pg_temp.me(5);
insert into ids values ('mine', public.apply_as_doctor('Dr. Reviewer', 'T-5', 'general', '{english}'));
select pg_temp.refused($$select public.admin_review_doctor(pg_temp.id('mine'), 'approved')$$, 'your own application', 'no reviewer approves themselves');
select pg_temp.check(pg_temp.told('New doctor to check') = 3, 'or is alerted about themselves');

-- A doctor leaves for good. The families keep their visits and what was said.
select public.admin_review_doctor(pg_temp.id('copy'), 'approved');
select pg_temp.me(6);
insert into ids values ('p6', public.save_doctor_place(null, 'Sixth Clinic', '6 Test Road', 'Kandy', null, null, 900));
select public.add_doctor_sessions(pg_temp.id('p6'), now() + interval '1 hour', 8, 9) is null;
insert into ids select 's6', (public.my_desk() -> 'sessions' -> 0 ->> 'id')::uuid;
select public.book_doctor(pg_temp.id('s6'), 'Myself', 50, '', 10, true) is null;
select pg_temp.me(7);
insert into ids values ('x1', public.book_doctor(pg_temp.id('s6'), 'Akka', 40, '', 10, true)), ('x2', public.book_doctor(pg_temp.id('s6'), 'Aiya', 44, '', 10, true));
select pg_temp.me(6);
select public.desk_action(pg_temp.id('s6'), 'arrived');
select public.desk_action(pg_temp.id('s6'), 'walk_in', null, 'Walker');
select public.desk_action(pg_temp.id('s6'), 'missed', (public.desk_queue(pg_temp.id('s6')) -> 'people' -> 0 ->> 'id')::uuid);
select public.desk_action(pg_temp.id('s6'), 'next', pg_temp.id('x1'));
select pg_temp.me(7);
select public.save_doctor_note(pg_temp.id('x1'), 'Walk every day', '', '', null, true);
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000000006';
set role authenticated;
select pg_temp.check(pg_temp.visit('x1') ->> 'doctor_name' = 'Dr. Test Six' and pg_temp.visit('x1') -> 'place' ->> 'name' = 'Sixth Clinic' and pg_temp.visit('x1') ->> 'status' = 'seen' and pg_temp.visit('x1') -> 'note' ->> 'said' = 'Walk every day', 'a visit and its note outlive the doctor''s account');
select pg_temp.check(pg_temp.visit('x2') ->> 'status' = 'cancelled' and pg_temp.told('The doctor can''t come') = 1, 'whoever was still in line is told');
reset role;
select pg_temp.check((select count(*) from public.doctor_visits where session_id = pg_temp.id('s6') or patient_label in ('Walker', 'Myself')) = 0, 'nothing else of that clinic is left');
set role authenticated;

-- Limits and leaving.
select pg_temp.me(8);
select pg_temp.check((select count(public.add_doctor_number('Dr. Far', 'Far Hospital', 'Galle', now() + interval '2 days', n, 'Amma', 70, 30, true)) = 10 from generate_series(1, 10) n), 'ten numbers in an hour are fine');
select pg_temp.refused($$select public.add_doctor_number('Dr. Far', 'Far Hospital', 'Galle', now() + interval '2 days', 11, 'Amma', 70, 30, true)$$, 'added a lot', 'one account cannot fill the lists');
select pg_temp.me(1);
select public.delete_my_account();
select pg_temp.me(0);
select pg_temp.check(public.my_doctor_visits() = '[]' and public.search_doctors() = '[]' and public.open_doctor_sessions(pg_temp.id('doctor')) = '[]', 'signed out: nothing');
select pg_temp.refused($$select public.book_doctor(pg_temp.id('last'), 'Amma', 70, '', 30, true)$$, 'Not signed in', 'signed out: no number');
reset role;
select pg_temp.check((select bool_and(link is null or link ~ '^/(visit|desk)') from public.notifications where kind = 'doctor'), 'alerts open pages of the app');
select pg_temp.check(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ 'doctor|desk|visit_carer|session_is|place_json|visit_of' and has_function_privilege('anon', p.oid, 'execute')), 'signed-out visitors can call none of it');
select pg_temp.check((select count(*) from public.doctor_visits where owner_id = '00000000-0000-0000-0000-000000000001') = 0, 'a deleted account leaves no visits');
select current_setting('t.n') || ' checks, all fine.';
rollback;
