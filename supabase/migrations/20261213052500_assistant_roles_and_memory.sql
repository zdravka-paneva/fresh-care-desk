-- Fresh Care Desk: manager assistant (n8n AI Agent)
-- fcd_readonly: SQL tool of the agent. Read-only, 5 s timeout, SELECT only on non-personal columns (no names, emails, messages, replies).
-- fcd_memory:   Postgres Chat Memory, own schema agent_memory (not exposed through the Data API).
-- Passwords are NOT set here: set them once in the SQL editor and store them only in n8n credentials (see README).

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'fcd_readonly') then
    create role fcd_readonly login noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'fcd_memory') then
    create role fcd_memory login noinherit;
  end if;
end
$$;

alter role fcd_readonly set default_transaction_read_only = on;
alter role fcd_readonly set statement_timeout = '5s';
alter role fcd_readonly set search_path = public;

grant usage on schema public to fcd_readonly;
grant select (id, ticket_number, created_at, updated_at, delivery_number, language, department, sentiment,
              sentiment_strength, urgency, compensation_requested, affected_recipes, compensation_eur,
              answer_found_in_kb, injection_detected, days_since_delivery, box_amount_eur, rule_applied,
              status, status_reason, handled_by, reply_sent_at, ai_summary)
  on public.tickets to fcd_readonly;
grant select (delivery_number, box_type, recipes_count, portions, box_label, delivery_date, amount_eur, delivery_status)
  on public.deliveries to fcd_readonly;

create policy "assistant reads tickets" on public.tickets for select to fcd_readonly using (true);
create policy "assistant reads deliveries" on public.deliveries for select to fcd_readonly using (true);

create schema if not exists agent_memory;
revoke all on schema agent_memory from public;
grant usage, create on schema agent_memory to fcd_memory;

create table if not exists agent_memory.n8n_chat_histories (
  id         serial primary key,
  session_id varchar(255) not null,
  message    jsonb not null
);
create index if not exists n8n_chat_histories_session_idx on agent_memory.n8n_chat_histories (session_id);
grant select, insert, delete on agent_memory.n8n_chat_histories to fcd_memory;
grant usage, select on sequence agent_memory.n8n_chat_histories_id_seq to fcd_memory;
alter role fcd_memory set search_path = agent_memory;
alter role fcd_memory set statement_timeout = '5s';
