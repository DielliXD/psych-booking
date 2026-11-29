-- Migration 010: no public reads with the anon key.
--
-- The anon key is public (it ships to every browser), and these policies let
-- anyone read through Supabase's REST API:
--   psychologists           → her recurring Zoom/Meet link (anyone could join
--                             sessions) and her notification email
--   availability_exceptions → the private "reason" for days off
--   availability_rules      → her full weekly schedule
-- The website never needed them: prices, the cancellation policy and open
-- times are all read on the server with the service role key
-- (lib/prices.ts, lib/availability.ts). The admin panel keeps full access
-- through the is_admin() policies from migration 009.
--
-- Run in Supabase → SQL Editor.

drop policy if exists "public can read psychologist profile" on psychologists;
drop policy if exists "public can read availability rules" on availability_rules;
drop policy if exists "public can read availability exceptions" on availability_exceptions;

-- Check: every policy left on these tables should use is_admin().
select tablename, policyname, roles, qual
from pg_policies
where schemaname = 'public'
  and tablename in ('psychologists', 'availability_rules', 'availability_exceptions')
order by tablename;
