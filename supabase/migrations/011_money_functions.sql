-- Release one order's escrow (minus the fee actually charged), once only
create or replace function public.release_order(p_order_id uuid, p_from text[])
returns boolean language plpgsql security definer set search_path = public
as $$
declare v_amount bigint; v_event uuid; v_fee bigint;
begin
  update orders set status = 'delivered', received_at = now()
   where id = p_order_id and status::text = any(p_from)
  returning amount_paid, event_id into v_amount, v_event;
  if not found then return false; end if;
  select amount into v_fee from transactions where order_id = p_order_id and type = 'fee' limit 1;
  if v_fee is null then raise exception 'No fee record for order %', p_order_id; end if;
  update hosts set pending_earnings = greatest(0, pending_earnings - (v_amount - v_fee)),
                   total_earnings = total_earnings + (v_amount - v_fee)
   where id = (select host_id from events where id = v_event);
  return true;
end $$;

-- Claim a disputed order for refund and remove it from escrow
create or replace function public.start_refund(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public
as $$
declare v record; v_fee bigint; v_host uuid;
begin
  update orders set status = 'refunded' where id = p_order_id and status = 'disputed'
  returning amount_paid, event_id, paystack_reference into v;
  if not found then return false; end if;
  select amount into v_fee from transactions where order_id = p_order_id and type = 'fee' limit 1;
  if v_fee is null then raise exception 'No fee record for order %', p_order_id; end if;
  select host_id into strict v_host from events where id = v.event_id;
  update hosts set pending_earnings = greatest(0, pending_earnings - (v.amount_paid - v_fee)) where id = v_host;
  insert into transactions (order_id, host_id, type, amount, paystack_reference, status)
  values (p_order_id, v_host, 'refund', v.amount_paid, 'REFUND-' || v.paystack_reference, 'pending');
  return true;
end $$;

-- Undo a refund that Paystack rejected
create or replace function public.cancel_refund(p_order_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare v_amount bigint; v_host uuid; v_fee bigint;
begin
  update transactions set status = 'failed'
   where order_id = p_order_id and type = 'refund' and status = 'pending'
  returning amount, host_id into v_amount, v_host;
  if not found then return; end if;
  select amount into v_fee from transactions where order_id = p_order_id and type = 'fee' limit 1;
  update orders set status = 'disputed' where id = p_order_id;
  update hosts set pending_earnings = pending_earnings + (v_amount - v_fee) where id = v_host;
end $$;

-- Take the whole balance for one payout. The row lock stops double payouts
create or replace function public.start_payout(p_host uuid, p_reference text)
returns bigint language plpgsql security definer set search_path = public
as $$
declare v_amount bigint;
begin
  select total_earnings into v_amount from hosts
   where id = p_host and verification_status = 'verified' and paystack_recipient_code is not null
   for update;
  if v_amount is null or v_amount < 500000 then return 0; end if;
  update hosts set total_earnings = 0 where id = p_host;
  insert into transactions (host_id, type, amount, paystack_reference, status)
  values (p_host, 'payout_out', v_amount, p_reference, 'pending');
  return v_amount;
end $$;

-- Return the money if a transfer fails or is reversed, once only
create or replace function public.fail_payout(p_reference text)
returns void language plpgsql security definer set search_path = public
as $$
declare v_amount bigint; v_host uuid;
begin
  update transactions set status = 'failed'
   where paystack_reference = p_reference and type = 'payout_out' and status <> 'failed'
  returning amount, host_id into v_amount, v_host;
  if found then update hosts set total_earnings = total_earnings + v_amount where id = v_host; end if;
end $$;

do $$
declare f record;
begin
  for f in select oid::regprocedure as sig from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in ('release_order','start_refund','cancel_refund','start_payout','fail_payout')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;