-- Only your server (service role) may run these functions
do $$
declare f record;
begin
  for f in
    select oid::regprocedure as sig from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in (
        'add_to_pending_earnings', 'increment_host_earnings',
        'release_pending_to_earnings', 'auto_release_orders',
        'cleanup_expired_otps', 'cleanup_payment_attempts',
        'get_event_with_host'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;