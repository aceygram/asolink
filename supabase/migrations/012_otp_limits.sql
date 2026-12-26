alter table public.otps add column if not exists attempts int not null default 0;

-- Counts one guess. Returns false after 5 guesses on the same code
create or replace function public.use_otp_attempt(p_id uuid)
returns boolean language plpgsql security definer set search_path = public
as $$
begin
  update otps set attempts = attempts + 1
   where id = p_id and used = false and attempts < 5;
  return found;
end $$;

revoke all on function public.use_otp_attempt(uuid) from public, anon, authenticated;
grant execute on function public.use_otp_attempt(uuid) to service_role;