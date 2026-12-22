-- Checks has_contact_details() against scripts/contact-cases.json (see check-contact-filter.mjs).
-- Lists only what is wrong, then the number of examples checked.
select 'let through' as problem, t from jsonb_array_elements_text((:'cases')::jsonb -> 'blocked') t where not public.has_contact_details(t)
union all
select 'blocked by mistake', t from jsonb_array_elements_text((:'cases')::jsonb -> 'allowed') t where public.has_contact_details(t);
select jsonb_array_length((:'cases')::jsonb -> 'blocked') + jsonb_array_length((:'cases')::jsonb -> 'allowed') as examples_checked;
