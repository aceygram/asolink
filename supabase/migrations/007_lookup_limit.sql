-- Run AFTER kyc-security.sql (Supabase > SQL Editor).
-- Gives account lookups and KYC submissions separate limits.

alter table public.kyc_attempts
  add column if not exists action text not null default 'submit';

create or replace function public.record_kyc_attempt(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  if (select count(*) from public.kyc_attempts
      where user_id = p_user_id and action = 'submit'
        and created_at > now() - interval '1 hour') >= 5 then
    return false;
  end if;
  insert into public.kyc_attempts (user_id, action) values (p_user_id, 'submit');
  return true;
end;
$$;

create or replace function public.record_lookup_attempt(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 1));
  if (select count(*) from public.kyc_attempts
      where user_id = p_user_id and action = 'lookup'
        and created_at > now() - interval '1 hour') >= 10 then
    return false;
  end if;
  insert into public.kyc_attempts (user_id, action) values (p_user_id, 'lookup');
  return true;
end;
$$;

revoke all on function public.record_lookup_attempt(uuid) from public, anon, authenticated;
grant execute on function public.record_lookup_attempt(uuid) to service_role;