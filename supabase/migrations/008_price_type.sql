alter table public.events
  add column if not exists price_type text not null default 'fixed'
  check (price_type in ('fixed', 'flexible'));