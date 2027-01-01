alter table public.orders
  add column if not exists previous_references text[] not null default '{}',
  add column if not exists checkout_url text;

update public.orders set guest_email = lower(guest_email) where guest_email is not null;

-- Merge duplicate unpaid orders into the newest one, keeping every reference
with ranked as (
  select id, paystack_reference,
         first_value(id) over (partition by event_id, guest_email order by created_at desc) as keep_id
  from public.orders
  where status = 'pending' and guest_email is not null
), extra as (
  select keep_id, array_agg(paystack_reference) as refs from ranked where id <> keep_id group by keep_id
), saved as (
  update public.orders o set previous_references = o.previous_references || extra.refs
  from extra where o.id = extra.keep_id
)
delete from public.orders where id in (select id from ranked where id <> keep_id);

-- The database now refuses a second unpaid order for the same email and event
create unique index if not exists orders_one_pending_per_email
  on public.orders (event_id, guest_email) where status = 'pending';
