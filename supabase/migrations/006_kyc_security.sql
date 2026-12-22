-- Run in Supabase Dashboard > SQL Editor BEFORE deploying the new code.

-- 1. One BVN can belong to only one host, even if two requests arrive together
create unique index if not exists hosts_bvn_hash_unique
  on public.hosts (bvn_hash)
  where bvn_hash is not null;

-- 2. Record of verification attempts (used for rate limiting)
create table if not exists public.kyc_attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
-- RLS on with no policies = browsers cannot read or write this table
alter table public.kyc_attempts enable row level security;

-- 3. Allow at most 5 attempts per user per hour
create or replace function public.record_kyc_attempt(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Lock per user so parallel requests cannot slip past the count
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  if (select count(*) from public.kyc_attempts
      where user_id = p_user_id
        and created_at > now() - interval '1 hour') >= 5 then
    return false;
  end if;

  insert into public.kyc_attempts (user_id) values (p_user_id);
  return true;
end;
$$;

-- Only your server (service role key) may call it
revoke all on function public.record_kyc_attempt(uuid) from public, anon, authenticated;
grant execute on function public.record_kyc_attempt(uuid) to service_role;