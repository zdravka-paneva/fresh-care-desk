-- Fresh Care Desk: security_log, error_log, kb_documents (pgvector), private photo bucket, realtime

-- 1) security_log: detected jailbreak / prompt-injection attempts
create table public.security_log (
  id               bigint generated always as identity primary key,
  created_at       timestamptz not null default now(),
  ticket_id        uuid references public.tickets(id) on delete set null,
  delivery_number  text,
  customer_email   text,
  source_field     text not null check (source_field in ('message','photo','assistant_message')),
  original_text    text not null,
  detection_reason text not null,
  detector         text not null check (detector in ('regex','llm','vision','agent','fail_closed')),
  score            numeric(4,3) check (score between 0 and 1)
);
create index security_log_created_idx on public.security_log (created_at desc);

-- 2) error_log: errors from n8n (handled branches + Error Workflow)
create table public.error_log (
  id             bigint generated always as identity primary key,
  created_at     timestamptz not null default now(),
  workflow_name  text,
  node_name      text,
  error_code     text,
  error_message  text,
  execution_id   text,
  execution_url  text,
  payload        jsonb
);
create index error_log_created_idx on public.error_log (created_at desc);

alter table public.security_log enable row level security;
alter table public.error_log enable row level security;
revoke all on public.security_log from anon, authenticated;
revoke all on public.error_log from anon, authenticated;
grant select on public.security_log to authenticated;
grant select on public.error_log to authenticated;
create policy "staff read security_log" on public.security_log for select to authenticated using ((select public.is_staff()));
create policy "staff read error_log" on public.error_log for select to authenticated using ((select public.is_staff()));

-- 3) kb_documents: handbook chunks for RAG (format expected by the n8n Supabase Vector Store node)
--    3072 dimensions = models/gemini-embedding-001. Only ~20 rows, so no ANN index is needed (pgvector index limit is 2000 dims).
create extension if not exists vector with schema extensions;

create table public.kb_documents (
  id        bigint generated always as identity primary key,
  content   text not null,
  metadata  jsonb not null default '{}'::jsonb,
  embedding extensions.vector(3072)
);
create index kb_documents_source_idx on public.kb_documents ((metadata->>'source'));

create or replace function public.match_kb_documents(
  query_embedding extensions.vector(3072),
  match_count int default null,
  filter jsonb default '{}'::jsonb
) returns table (id bigint, content text, metadata jsonb, similarity float)
language plpgsql stable set search_path = '' as $$
begin
  return query
  select d.id, d.content, d.metadata,
         1 - (d.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.kb_documents d
  where d.metadata @> filter
  order by d.embedding operator(extensions.<=>) query_embedding
  limit match_count;
end;
$$;
revoke execute on function public.match_kb_documents(extensions.vector, int, jsonb) from public, anon, authenticated;
grant execute on function public.match_kb_documents(extensions.vector, int, jsonb) to service_role;

alter table public.kb_documents enable row level security;
revoke all on public.kb_documents from anon, authenticated;

-- 4) Private bucket for customer photos: anon/authenticated may only INSERT into incoming/, only staff may read
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ticket-photos', 'ticket-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "public upload ticket photos" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'ticket-photos'
    and (storage.foldername(name))[1] = 'incoming'
    and lower(storage.extension(name)) in ('jpg','png','webp')
  );

create policy "staff read ticket photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'ticket-photos' and (select public.is_staff()));

-- 5) Realtime for the live dashboard (RLS applies to realtime too)
alter publication supabase_realtime add table public.tickets;
