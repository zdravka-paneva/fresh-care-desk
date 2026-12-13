-- Fresh Care Desk: tickets (customer inquiries) – written only by n8n (service role); staff read/update via RLS

create sequence public.ticket_number_seq start with 100001;

create table public.tickets (
  id                     uuid primary key default gen_random_uuid(),
  ticket_number          text not null unique default ('FCD-' || lpad(nextval('public.ticket_number_seq')::text, 6, '0')),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  delivery_number        text not null references public.deliveries(delivery_number) on delete restrict,
  customer_name          text not null check (char_length(customer_name) between 2 and 100),
  customer_email         text not null check (customer_email = lower(customer_email)),
  message                text not null check (char_length(message) between 1 and 2000),
  photo_path             text check (photo_path is null or photo_path ~ '^incoming/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  photo_description      text,
  language               text check (language is null or language ~ '^[a-z]{2}$'),
  department             text check (department in ('Quality & missing items','Delivery','Subscription & account','Billing & payments','Other')),
  sentiment              text check (sentiment in ('Positive','Neutral','Negative')),
  sentiment_strength     numeric(4,3) check (sentiment_strength between 0 and 1),
  sentiment_confidence   numeric(4,3) check (sentiment_confidence between 0 and 1),
  urgency                text not null default 'Low' check (urgency in ('Low','Medium','High')),
  ai_summary             text,
  ai_draft_reply         text,
  final_reply            text,
  compensation_requested boolean not null default false,
  affected_recipes       smallint check (affected_recipes between 1 and 10),
  compensation_eur       numeric(10,2) check (compensation_eur >= 0),
  answer_found_in_kb     boolean,
  injection_detected     boolean not null default false,
  days_since_delivery    integer,
  box_amount_eur         numeric(10,2),
  rule_applied           text check (rule_applied in ('R2','R3','R4','R5','R6','R7','R8','INJ','ERR')),
  status                 text not null default 'New' check (status in ('New','Auto-answered','Waiting for approval','Approved & sent','Rejected','Manual review','Closed')),
  status_reason          text not null default 'Ново запитване.',
  handled_by             text,
  approval_comment       text,
  reply_sent_at          timestamptz,
  ai_raw                 jsonb,
  policy_version         text
);
alter sequence public.ticket_number_seq owned by public.tickets.ticket_number;

comment on column public.tickets.photo_path is 'Path in private bucket ticket-photos (photo URL is produced as a signed URL).';
comment on column public.tickets.status_reason is 'Which rule was applied and why (with the numbers from deliveries).';
comment on column public.tickets.handled_by is 'Who processed it: n8n (automatic), approver email, or staff email.';

create index tickets_status_created_idx on public.tickets (status, created_at desc);
create index tickets_created_idx on public.tickets (created_at desc);
create index tickets_delivery_idx on public.tickets (delivery_number);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

create trigger tickets_set_updated_at before update on public.tickets
  for each row execute function public.set_updated_at();

-- Staff may change only status / handled_by, and never to statuses that mean "an email was sent" (those go through n8n).
create or replace function public.guard_staff_ticket_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.role()) = 'authenticated' then
    if new.status is distinct from old.status and new.status in ('Auto-answered','Approved & sent') then
      raise exception 'Status % can only be set by the system', new.status using errcode = '42501';
    end if;
    new.handled_by := (select s.email from public.staff s where s.user_id = (select auth.uid()));
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_staff_ticket_update() from public, anon, authenticated;

create trigger tickets_guard_staff_update before update on public.tickets
  for each row execute function public.guard_staff_ticket_update();

alter table public.tickets enable row level security;
revoke all on public.tickets from anon, authenticated;
grant select on public.tickets to authenticated;
grant update (status, handled_by) on public.tickets to authenticated;

create policy "staff read tickets" on public.tickets
  for select to authenticated using ((select public.is_staff()));

create policy "staff update ticket status" on public.tickets
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));
