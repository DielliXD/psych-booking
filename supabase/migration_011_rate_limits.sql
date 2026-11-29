-- Migration 011: rate limits that work on serverless hosting.
--
-- lib/rateLimit.ts used to count requests in the server's memory. On Vercel
-- every instance has its own memory, so a bot spread over a few instances was
-- barely slowed down — enough to book every open slot in the calendar and send
-- confirmation emails to strangers. Counting in the database is shared by all
-- instances.
--
-- Privacy: keys are HMAC hashes made on the server (an IP address or email is
-- never stored in plain text), and rows are deleted after one day.
--
-- Run in Supabase → SQL Editor.

create table if not exists rate_limit_hits (
  id bigint generated always as identity primary key,
  key_hash text not null,
  hit_at timestamptz not null default now()
);
create index if not exists rate_limit_hits_key_time on rate_limit_hits (key_hash, hit_at);
alter table rate_limit_hits enable row level security;
-- No policies: only the server (service role) uses it, through the function below.

-- Records a hit and says whether it is allowed: true = under the limit.
-- Refused hits are not recorded, so waiting out the window always works.
create or replace function public.rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  recent int;
begin
  -- One caller per key at a time, so parallel requests can't all slip through.
  perform pg_advisory_xact_lock(hashtext(p_key));

  select count(*) into recent
  from rate_limit_hits
  where key_hash = p_key and hit_at > now() - make_interval(secs => p_window_seconds);

  if recent >= p_limit then
    return false;
  end if;

  insert into rate_limit_hits (key_hash) values (p_key);

  -- Housekeeping, now and then: nothing is kept longer than a day.
  if random() < 0.02 then
    delete from rate_limit_hits where hit_at < now() - interval '1 day';
  end if;

  return true;
end;
$$;
revoke all on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;
