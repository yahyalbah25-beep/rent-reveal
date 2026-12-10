-- Rent Reveal: removes ONLY the Rent Reveal tables and functions, so that
-- schema.sql can be run again. Deletes every rent report. Nothing else is touched.

drop function if exists public.submit_report(uuid, text, text, integer);
drop function if exists public.get_summary(text, text, integer);
drop function if exists public.get_count();
drop function if exists public.touch_group(text, text);
drop table if exists public.published;
drop table if exists public.reports;
