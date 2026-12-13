-- Fresh Care Desk: deliveries (seed from Appendix B) and staff (approved customer-care employees)

create table public.deliveries (
  delivery_number text primary key check (delivery_number ~ '^FB-[0-9]{5}$'),
  customer_name   text not null check (char_length(customer_name) between 2 and 100),
  customer_email  text not null check (customer_email = lower(btrim(customer_email)) and customer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  box_type        text not null check (box_type in ('Classic','Family','Veggie','Fit')),
  recipes_count   smallint not null check (recipes_count between 1 and 10),
  portions        smallint not null check (portions between 1 and 10),
  box_label       text generated always as (box_type || ' – ' || recipes_count::text || ' рецепти × ' || portions::text || ' порции') stored,
  delivery_date   date not null,
  amount_eur      numeric(10,2) not null check (amount_eur >= 0),
  delivery_status text not null check (delivery_status in ('Доставена','В доставка','Планирана','Неуспешна')),
  created_at      timestamptz not null default now()
);
comment on table public.deliveries is 'Deliveries (PoC: filled manually from Appendix B). Source of truth for dates and amounts in rules R1-R8.';
create index deliveries_email_idx on public.deliveries (customer_email);

create table public.staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null unique check (email = lower(email)),
  full_name  text not null,
  role       text not null default 'agent' check (role in ('agent','manager')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
comment on table public.staff is 'Approved customer-care employees. Only users listed here (active) can read tickets (RLS).';

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active);
$$;

create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.role = 'manager');
$$;

revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_manager() from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_manager() to authenticated;

alter table public.deliveries enable row level security;
alter table public.staff enable row level security;

revoke all on public.deliveries from anon, authenticated;
revoke all on public.staff from anon, authenticated;
grant select on public.deliveries to authenticated;
grant select on public.staff to authenticated;

create policy "staff read deliveries" on public.deliveries
  for select to authenticated using ((select public.is_staff()));

create policy "user reads own staff row" on public.staff
  for select to authenticated using (user_id = (select auth.uid()));
