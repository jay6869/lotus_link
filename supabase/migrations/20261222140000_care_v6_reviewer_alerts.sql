-- Lotus Link Care v6: tell the reviewers when a carer sends an application.
-- Until now it only showed up if a reviewer happened to open the dashboard.
-- Run after 20261222000000_care_v5_repeat_care.sql. Safe to run more than once.

create or replace function public.after_provider_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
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
  elsif new.status = 'submitted' then
    -- Sent for the first time, sent again after changes, or an approved carer who changed their type of work.
    for v_admin in select id from profiles where is_admin and id <> new.id loop
      perform public.notify(v_admin, 'review',
        case old.status
          when 'draft' then 'New carer application'
          when 'changes_requested' then 'Application sent again'
          when 'approved' then 'Carer changed their type of work'
          else 'Application to review'
        end,
        public.first_name(new.id) || case when new.district <> '' then ', ' || new.district else '' end || ' is waiting for review.',
        '/admin/' || new.id);
    end loop;
  end if;
  return new;
end;
$$;

-- An approved carer who changes their type of work goes back to review through a
-- trigger, not through "set status", so look at the row itself.
drop trigger if exists providers_notify on public.providers;
create trigger providers_notify
  after update on public.providers
  for each row when (old.status is distinct from new.status)
  execute function public.after_provider_status();
