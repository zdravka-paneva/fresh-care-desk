-- Fresh Care Desk: security advisor fixes
-- 1) is_staff()/is_manager() are SECURITY DEFINER -> move them to a schema that is NOT exposed via the Data API (no /rest/v1/rpc access).
-- 2) Index for security_log.ticket_id FK.
-- 3) Explicit deny policy on kb_documents (only service_role / n8n uses it).

create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;

create or replace function app_private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active);
$$;

create or replace function app_private.is_manager()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.role = 'manager');
$$;

revoke execute on function app_private.is_staff() from public, anon;
revoke execute on function app_private.is_manager() from public, anon;
grant execute on function app_private.is_staff() to authenticated;
grant execute on function app_private.is_manager() to authenticated;

-- re-point policies
alter policy "staff read deliveries" on public.deliveries using ((select app_private.is_staff()));
alter policy "staff read tickets" on public.tickets using ((select app_private.is_staff()));
alter policy "staff update ticket status" on public.tickets using ((select app_private.is_staff())) with check ((select app_private.is_staff()));
alter policy "staff read security_log" on public.security_log using ((select app_private.is_staff()));
alter policy "staff read error_log" on public.error_log using ((select app_private.is_staff()));
alter policy "staff read ticket photos" on storage.objects using (bucket_id = 'ticket-photos' and (select app_private.is_staff()));

drop function public.is_staff();
drop function public.is_manager();

create index if not exists security_log_ticket_idx on public.security_log (ticket_id);

create policy "no client access to kb_documents" on public.kb_documents
  as restrictive for all to anon, authenticated using (false) with check (false);
