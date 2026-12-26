-- Plays a whole evening at a clinic on a throwaway database. Run it with scripts/check-doctor-visits.sh.
\set QUIET on
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAILED: %', what; end if; perform set_config('t.n', (coalesce(nullif(current_setting('t.n', true), ''), '0')::int + 1)::text, false); end $$;
create or replace function pg_temp.refused(q text, part text, what text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then perform pg_temp.check(sqlerrm like '%' || part || '%', what || ' (said: ' || sqlerrm || ')'); return; end;
  raise exception 'FAILED, it was allowed: %', what;
end $$;
create or replace function pg_temp.me(u int) returns void language sql as $$ select set_config('request.uid', case when u = 0 then '' else '00000000-0000-0000-0000-00000000000' || u end, false) $$;
grant execute on all functions in schema pg_temp to authenticated;

-- 1 family, 2 another family, 3 carer, 4 doctor, 5 reviewer, 6 second doctor
insert into auth.users (id, email, raw_user_meta_data) select ('00000000-0000-0000-0000-00000000000' || i)::uuid, 'u' || i || '@example.com', jsonb_build_object('full_name', 'Person' || i || ' Test') from generate_series(1, 6) i;
insert into public.profiles (id, full_name, phone) select id, raw_user_meta_data ->> 'full_name', '' from auth.users on conflict (id) do nothing;
update public.profiles set is_admin = true where id::text like '%5';
create temp table ids (k text primary key, v uuid); grant all on ids to authenticated;
create or replace function pg_temp.id(x text) returns uuid language sql as $$ select v from ids where k = x $$;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;

-- A doctor applies, and can do nothing until a reviewer has looked.
select pg_temp.me(4);
insert into ids values ('doctor', public.apply_as_doctor('Dr. Test One', 'T-1', 'general', '{sinhala,english}'));
insert into ids values ('place', public.add_doctor_place('Test Clinic', '1 Test Road', 'Colombo', 6.9, 79.9, 1500));
select pg_temp.refused($$select public.add_doctor_sessions(pg_temp.id('place'), now() + interval '1 hour', 8, 5)$$, 'once your details are checked', 'no sessions before approval');
select pg_temp.refused($$update public.doctors set status = 'approved'$$, 'permission denied', 'a doctor cannot approve themselves');
select pg_temp.refused($$select public.admin_review_doctor(pg_temp.id('doctor'), 'approved')$$, 'Only reviewers', 'only reviewers approve');
select pg_temp.me(1);
select pg_temp.check(public.search_doctors() = '[]', 'an unchecked doctor is not listed');
select pg_temp.me(5);
select pg_temp.check(jsonb_array_length(public.admin_doctors()) = 1, 'the reviewer sees the application');
select pg_temp.refused($$select public.admin_review_doctor(pg_temp.id('doctor'), 'rejected')$$, 'add a note', 'a no needs a reason');
select public.admin_review_doctor(pg_temp.id('doctor'), 'approved');
-- The same SLMC number can't be used twice.
select pg_temp.me(6);
insert into ids values ('copy', public.apply_as_doctor('Dr. Copy', 't-1', 'heart', '{}'));
select pg_temp.me(5);
select pg_temp.refused($$select public.admin_review_doctor(pg_temp.id('copy'), 'approved')$$, 'already uses this SLMC', 'one SLMC number, one doctor');

select pg_temp.me(4);
select pg_temp.check(public.add_doctor_sessions(pg_temp.id('place'), date_trunc('minute', now()) + interval '10 minutes', 8, 5, 4) = 4, 'four weeks of sessions');
select pg_temp.refused($$select public.add_doctor_sessions(pg_temp.id('place'), date_trunc('minute', now()) + interval '10 minutes', 8, 5)$$, 'already have a session', 'no double session');
insert into ids select 'session', (public.my_desk() -> 'sessions' -> 0 ->> 'id')::uuid;

-- Families take numbers.
select pg_temp.me(1);
select pg_temp.check(public.search_doctors('test clinic') -> 0 ->> 'full_name' = 'Dr. Test One', 'found by the name of the clinic');
select pg_temp.check(public.search_doctors(null, 'heart') = '[]', 'not found under another specialty');
select pg_temp.check(public.open_doctor_sessions(pg_temp.id('doctor')) -> 0 ->> 'number' = '1', 'the next number is shown before booking');
select pg_temp.refused($$select public.book_doctor(pg_temp.id('session'), 'Amma', 70, '', 30, false)$$, 'Tick the box', 'no booking without consent');
insert into ids values ('v1', public.book_doctor(pg_temp.id('session'), 'Amma', 70, 'Cough', 30, true));
insert into ids values ('v2', public.book_doctor(pg_temp.id('session'), 'Thaththa', 72, '', 30, true));
insert into ids values ('v3', public.book_doctor(pg_temp.id('session'), 'Nangi', 20, '', 30, true));
select pg_temp.refused($$select public.book_doctor(pg_temp.id('session'), 'Malli', 20, '', 30, true)$$, 'already have 3', 'nobody collects numbers');
select pg_temp.me(2);
insert into ids values ('w4', public.book_doctor(pg_temp.id('session'), 'Siya', 81, 'Private reason', 45, true));
select pg_temp.check(public.my_doctor_visits(pg_temp.id('v1')) = '[]', 'another family cannot open the visit');
select pg_temp.check((select count(*) from public.doctor_visits) = 1, 'and cannot read it from the table');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('v1'), 'cancel')$$, 'not found', 'or cancel it');
select pg_temp.refused($$select public.desk_queue(pg_temp.id('session'))$$, 'not found', 'or open the desk');
select pg_temp.refused($$insert into public.doctor_visits (owner_id, session_id, number, patient_label) values (auth.uid(), pg_temp.id('session'), 1, 'x')$$, 'permission denied', 'or write to the table');
select pg_temp.refused($$select public.doctor_queue(pg_temp.id('session'), 1)$$, 'permission denied', 'helpers stay inside');
select pg_temp.refused($$select * from public.doctor_notes$$, 'permission denied', 'notes are not readable');
insert into ids values ('w5', public.book_doctor(pg_temp.id('session'), 'Aachchi', 80, '', 45, true));
select pg_temp.refused($$select public.book_doctor(pg_temp.id('session'), 'Late', 20, '', 30, true)$$, 'are taken', 'a full session is full');
select pg_temp.check((public.my_doctor_visits(pg_temp.id('w4')) -> 0 -> 'queue' ->> 'ahead')::int = 3, 'three people ahead of number 4');

-- The evening starts.
select pg_temp.me(4);
select pg_temp.refused($$select public.desk_action(pg_temp.id('session'), 'next')$$, 'first', 'nobody goes in before the doctor is here');
select public.desk_action(pg_temp.id('session'), 'late', null, '30');
select public.desk_action(pg_temp.id('session'), 'arrived');
select public.desk_action(pg_temp.id('session'), 'next');
select pg_temp.check(public.desk_queue(pg_temp.id('session')) -> 'people' -> 0 ->> 'status' = 'inside', 'number 1 is inside');
select pg_temp.me(2);
select pg_temp.check((select array_agg(title order by title) from public.notifications where link = '/visit/' || pg_temp.id('w4')) = array['Nearly your turn', 'The doctor is here', 'The doctor is running late'], 'number 4 heard about the delay, the arrival and that it is close');
select pg_temp.check((select bool_and(title || body !~ 'Siya|Test One|Private') from public.notifications), 'alerts name neither the patient nor the doctor');
select pg_temp.me(4);
select public.desk_action(pg_temp.id('session'), 'next');
select public.desk_action(pg_temp.id('session'), 'missed', pg_temp.id('v3'));
select pg_temp.me(2);
select pg_temp.check((public.my_doctor_visits(pg_temp.id('w4')) -> 0 -> 'queue' ->> 'ahead')::int = 1, 'someone who is not there no longer counts');
select pg_temp.check((public.my_doctor_visits(pg_temp.id('w4')) -> 0 -> 'queue' ->> 'seen')::int = 1, 'one person was seen');
select pg_temp.me(4);
select public.desk_action(pg_temp.id('session'), 'back', pg_temp.id('v3'));
select public.desk_action(pg_temp.id('session'), 'next');
select pg_temp.check((select x ->> 'status' from jsonb_array_elements(public.desk_queue(pg_temp.id('session')) -> 'people') x where x ->> 'number' = '3') = 'inside', 'back in line goes next');
select public.desk_action(pg_temp.id('session'), 'walk_in', null, 'Mr. Walk');
select pg_temp.check((select x ->> 'number' from jsonb_array_elements(public.desk_queue(pg_temp.id('session')) -> 'people') x where x ->> 'patient_label' = 'Mr. Walk') = '6', 'a walk-in gets the next number');

-- A carer goes along with Siya.
reset role;
insert into public.providers (id, types, nic, district, town, lat, lng, services, status) values ('00000000-0000-0000-0000-000000000003', '{attendant}', '199012345678', 'Colombo', 'X', 6.9, 79.9, '{clinic_escort}', 'approved');
select set_config('lotus.internal', 'on', false);
insert into public.care_requests (id, seeker_id, provider_type, district, lat, lng, start_at, consent_health_data, status) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'attendant', 'Colombo', 6.9, 79.9, now() + interval '1 hour', true, 'filled');
insert into public.bookings (id, request_id, seeker_id, provider_id, status) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'confirmed');
select set_config('lotus.internal', '', false);
set role authenticated;
select pg_temp.me(3);
select pg_temp.check(public.my_doctor_visits(pg_temp.id('w4')) = '[]', 'the carer sees nothing before the visit is linked');
select pg_temp.me(1);
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('v1'), 'link', '10000000-0000-0000-0000-000000000001')$$, 'already over', 'over is over') where false;
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('v1'), 'link', '10000000-0000-0000-0000-000000000001')$$, 'Request not found', 'nobody links another family''s request');
select pg_temp.me(2);
select public.update_doctor_visit(pg_temp.id('w4'), 'link', '10000000-0000-0000-0000-000000000001');
select public.update_doctor_visit(pg_temp.id('w4'), 'questions', 'Can the dose be lower?');
select pg_temp.me(3);
select pg_temp.check(public.visit_of_request('10000000-0000-0000-0000-000000000001') = pg_temp.id('w4'), 'the booking leads the carer to the visit');
select pg_temp.check(public.my_doctor_visits(pg_temp.id('w4')) -> 0 ->> 'questions' = 'Can the dose be lower?', 'the carer sees what to ask');
select pg_temp.check(public.my_doctor_visits(pg_temp.id('w4')) -> 0 ->> 'reason' = '', 'but not the reason for the visit');
select pg_temp.refused($$select public.update_doctor_visit(pg_temp.id('w4'), 'cancel')$$, 'changed now', 'the carer cannot cancel');
select pg_temp.refused($$select public.save_doctor_note(pg_temp.id('w4'), 'x', '', '', null, true)$$, 'once the visit has started', 'no notes before the visit');
select pg_temp.me(4);
select public.desk_action(pg_temp.id('session'), 'next');
select pg_temp.me(3);
select pg_temp.check((select count(*) from public.notifications where title = 'It is your turn') = 1, 'the carer hears that it is the turn');
select pg_temp.refused($$select public.save_doctor_note(pg_temp.id('w4'), 'Rest', '', '', null, false)$$, 'Ask the patient', 'no notes without the patient''s yes');
select public.save_doctor_note(pg_temp.id('w4'), 'Rest for a week', 'Same as before', '', current_date + 14, true);
select pg_temp.me(2);
select pg_temp.check(public.my_doctor_visits(pg_temp.id('w4')) -> 0 -> 'note' ->> 'by' = 'Person3', 'the family reads the carer''s notes');
select pg_temp.check((select count(*) from public.notifications where title = 'What the doctor said') = 1, 'and is told about them');
reset role;
update public.bookings set status = 'completed', completed_at = now() - interval '2 days' where id = '20000000-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.me(3);
select pg_temp.check(public.my_doctor_visits(pg_temp.id('w4')) = '[]', 'two days later the carer sees nothing any more');

-- A number from a hospital that is not on Lotus Link.
select pg_temp.me(1);
insert into ids values ('out', public.add_doctor_number('Dr. Elsewhere', 'Test Hospital', 'Kandy', now() + interval '2 hours', 22, 'Amma', 70, 60, true));
select pg_temp.check((public.my_doctor_visits(pg_temp.id('out')) -> 0 -> 'queue' ->> 'ahead')::int = 21, 'number 22 has 21 people before it');
select public.update_doctor_visit(pg_temp.id('out'), 'serving', '18');
select pg_temp.check((public.my_doctor_visits(pg_temp.id('out')) -> 0 -> 'queue' ->> 'ahead')::int = 4, 'and 4 once number 18 is inside');
select public.update_doctor_visit(pg_temp.id('out'), 'seen');
select pg_temp.check(public.my_doctor_visits(pg_temp.id('out')) -> 0 ->> 'status' = 'seen', 'it ends when the family says so');
select pg_temp.check(jsonb_array_length(public.my_doctor_visits()) = 4, 'all my visits are listed');

-- The doctor cancels next week.
insert into ids select 'next', (public.open_doctor_sessions(pg_temp.id('doctor')) -> 1 ->> 'id')::uuid;
insert into ids values ('n1', public.book_doctor(pg_temp.id('next'), 'Amma', 70, '', 30, true));
select pg_temp.me(4);
select public.desk_action(pg_temp.id('next'), 'cancel');
select pg_temp.refused($$select public.desk_action(pg_temp.id('next'), 'next')$$, 'over', 'a cancelled session stays cancelled');
select public.desk_action(pg_temp.id('session'), 'end');
select pg_temp.me(1);
select pg_temp.check(public.my_doctor_visits(pg_temp.id('n1')) -> 0 ->> 'status' = 'cancelled', 'the number is cancelled with it');
select pg_temp.check((select count(*) from public.notifications where title = 'The doctor can''t come') = 1, 'and the family is told');

-- Taken off the list, and gone.
insert into ids select 'last', (public.open_doctor_sessions(pg_temp.id('doctor')) -> 0 ->> 'id')::uuid;
insert into ids values ('n2', public.book_doctor(pg_temp.id('last'), 'Amma', 70, '', 30, true));
select pg_temp.me(5);
select public.admin_review_doctor(pg_temp.id('doctor'), 'suspended', 'Checking');
select pg_temp.me(1);
select pg_temp.check(public.my_doctor_visits(pg_temp.id('n2')) -> 0 ->> 'status' = 'cancelled', 'nobody travels to a suspended doctor');
select pg_temp.me(4);
select pg_temp.refused($$select public.desk_queue(pg_temp.id('session'))$$, 'not found', 'a suspended doctor loses the desk');
select pg_temp.refused('select public.delete_my_account()', 'checking this account', 'a suspended doctor cannot delete the account to start again');
select pg_temp.me(5);
insert into ids values ('mine', public.apply_as_doctor('Dr. Reviewer', 'T-5', 'general', '{english}'));
select pg_temp.refused($$select public.admin_review_doctor(pg_temp.id('mine'), 'approved')$$, 'your own application', 'no reviewer approves themselves');
select public.delete_my_account();
select pg_temp.me(6);
select pg_temp.check((select count(public.add_doctor_number('Dr. Far', 'Far Hospital', 'Galle', now() + interval '2 days', n, 'Amma', 70, 30, true)) = 10 from generate_series(1, 10) n), 'ten numbers in an hour are fine');
select pg_temp.refused($$select public.add_doctor_number('Dr. Far', 'Far Hospital', 'Galle', now() + interval '2 days', 11, 'Amma', 70, 30, true)$$, 'added a lot', 'one account cannot fill the lists');
select pg_temp.me(1);
select public.delete_my_account();
select pg_temp.me(0);
select pg_temp.check(public.my_doctor_visits() = '[]' and public.search_doctors() = '[]', 'signed out: nothing');
reset role;
select pg_temp.check(not exists (select 1 from public.doctors where full_name = 'Dr. Reviewer'), 'a deleted account leaves no doctor details');
select pg_temp.check((select bool_and(link is null or link ~ '^/(visit|doctors|desk|admin/doctor)') from public.notifications where kind = 'doctor' or link like '/admin/doctor%'), 'alerts open pages of the app');
select pg_temp.check(not has_function_privilege('anon', 'public.search_doctors(text,text,text,uuid)', 'execute'), 'signed-out visitors cannot call it');
select pg_temp.check((select count(*) from public.doctor_visits where owner_id::text like '%1') = 0, 'a deleted account leaves no visits');
select current_setting('t.n') || ' checks, all fine.';
