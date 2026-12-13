# Fresh Care Desk (PoC)

EAIA exam project (FreshBox customer care). Assignment: `docs/assignment.md`. Plan (reference for all work): `docs/implementation-plan.md`. Decisions: `docs/adr/`.

## Stack
Next.js (App Router, TS, Tailwind) on Vercel (fra1) · n8n backend · Supabase (Postgres + pgvector, Auth, Storage, Realtime) · Google Gemini · Gmail

## Hard rules
- Public pages call ONLY `/api/*`. The single direct Supabase call from public pages is the photo upload to the private bucket `ticket-photos` (anon: INSERT only, path `incoming/<uuid>.<ext>`).
- Staff dashboard uses supabase-js with the publishable key + the staff session. All reads go through RLS (`app_private.is_staff()` / `app_private.is_manager()`, schema not exposed to the API).
- n8n URL and `N8N_WEBHOOK_SECRET` are server-only env vars. Never `NEXT_PUBLIC_` for secrets. Never read `.env*` files.
- Supabase service role key lives ONLY in n8n Credentials.
- DB schema changes only via Supabase MCP `apply_migration`; mirror each migration in `supabase/migrations/`. No handwritten SQL.
- Policy (R1–R8) is decided by n8n Switch/Set/Code nodes from `deliveries` values, never by the LLM and never from customer text.
- Validate every input with zod on the server. Mobile-first UI. UI text in Bulgarian.
- Render AI/customer text as plain text (no dangerouslySetInnerHTML).
- Small commits after every working step.

## Env vars
Server-only: `N8N_BASE_URL`, `N8N_WEBHOOK_SECRET`
Public (not secrets): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## API contract
POST /api/tickets (application/json)
  {name: 2..100, email: email ≤254, delivery_number: /^FB-\d{5}$/i (uppercased), message: 5..2000,
   photo_path?: /^incoming\/[0-9a-f-]{36}\.(jpg|png|webp)$/}
  -> n8n POST {N8N_BASE_URL}/webhook/fcd-intake  header X-Webhook-Secret
  200 {ok:true, ticket_number:"FCD-100001", expected_response:"до 1 работен ден"|"до 4 работни часа"|"до няколко минути – отговорът идва на имейла ви"}
  4xx/5xx {ok:false, code, message}
  codes: VALIDATION(400), DELIVERY_NOT_FOUND(422), RATE_LIMITED(429), INTERNAL(500), TIMEOUT(504: n8n did not answer in 55 s – the ticket may still be saved)
  Browser-only code (no HTTP call possible): NETWORK

POST /api/track (application/json) {ticket_number: /^FCD-\d{6}$/, email}
  -> n8n POST /webhook/fcd-track
  200 {ok:true, ticket:{ticket_number, created_at, status, status_label, reply: string|null}}
  404 {ok:false, code:"NOT_FOUND"} (same for wrong email – no enumeration)

POST /api/staff/send (application/json, Authorization: Bearer <staff JWT>) {ticket_id: uuid, reply: 10..3000}
  -> n8n POST /webhook/fcd-send {ticket_id, reply, staff_user_id}
  200 {ok:true, status:"Approved & sent"}   codes: UNAUTHORIZED(401), FORBIDDEN(403), VALIDATION, CONFLICT(409), INTERNAL

POST /api/staff/assistant (Authorization: Bearer <manager JWT>) {session_id: uuid v4, message: 1..2000}
  -> n8n POST /webhook/fcd-assistant {session_id, message, staff_user_id}
  200 {ok:true, reply: string, blocked: boolean}   codes: UNAUTHORIZED, FORBIDDEN (not manager), VALIDATION, INTERNAL

## Enums (DB CHECK = prompts = n8n = lib/shared.ts)
status: New | Auto-answered | Waiting for approval | Approved & sent | Rejected | Manual review | Closed
department: Quality & missing items | Delivery | Subscription & account | Billing & payments | Other
sentiment: Positive | Neutral | Negative
urgency: Low | Medium | High
rule_applied: R2 | R3 | R4 | R5 | R6 | R7 | R8 | INJ | ERR
staff.role: agent | manager

## Repo layout
app/ (UI + app/api/*) · lib/ · supabase/migrations/ · n8n/ · prompts/ · docs/ (+ adr/) · scripts/ · test-data/
