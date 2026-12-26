-- All-or-nothing: mark paid, credit escrow and log, exactly once
create or replace function public.confirm_payment(p_order_id uuid, p_fee bigint)
returns boolean language plpgsql security definer set search_path = public
as $$
declare v_order record; v_host uuid;
begin
  update orders set status = 'paid'
   where id = p_order_id and status = 'pending'
  returning event_id, amount_paid, paystack_reference into v_order;
  if not found then return false; end if;

  select host_id into strict v_host from events where id = v_order.event_id;

  update hosts set pending_earnings = coalesce(pending_earnings, 0) + v_order.amount_paid - p_fee
   where id = v_host;

  insert into transactions (order_id, host_id, type, amount, paystack_reference, status) values
    (p_order_id, v_host, 'payment_in', v_order.amount_paid, v_order.paystack_reference, 'success'),
    (p_order_id, v_host, 'fee', p_fee, 'FEE-' || v_order.paystack_reference, 'success');
  return true;
end $$;

revoke all on function public.confirm_payment(uuid, bigint) from public, anon, authenticated;
grant execute on function public.confirm_payment(uuid, bigint) to service_role;

drop policy if exists payment_attempts_insert on public.payment_attempts;