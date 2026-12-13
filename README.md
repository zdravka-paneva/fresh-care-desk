# Fresh Care Desk – обслужване на клиенти за FreshBox (PoC)

Клиентът на FreshBox пише от телефона си (име, имейл, номер на доставка, съобщение, по желание снимка) и веднага получава номер на запитване. n8n проверява доставката, разпознава отдела, настроението и спешността с AI, прилага детерминистично правилата R1–R8 от данните в базата и съставя отговор само от наръчника (RAG). Простите случаи се отговарят автоматично по имейл, останалите чакат одобрение от човек (Gmail), а екипът ги вижда на живо в табло.

- **Live:** https://fresh-care-desk.vercel.app · вход за служители: `/staff` (тестови акаунти – в имейла за предаване, не в репото)
- **Условие:** [`docs/assignment.md`](docs/assignment.md) · **План:** [`docs/implementation-plan.md`](docs/implementation-plan.md) · **Решения:** [`docs/adr/`](docs/adr) · **n8n настройка:** [`docs/n8n-setup.md`](docs/n8n-setup.md) · **Тестове:** [`docs/test-results.md`](docs/test-results.md) (17/17 на живо)

## Архитектура

```
Браузър (Next.js, Vercel fra1)
  ├─ /            форма ──► POST /api/tickets ──┐   (zod, rate limit, X-Webhook-Secret само на сървъра)
  │   └─ снимка ──► Supabase Storage ticket-photos/incoming/<uuid> (anon: само INSERT)
  ├─ /track       ──► POST /api/track ──────────┤
  └─ /staff       табло: Supabase Auth + Realtime + RLS (publishable key)
        ├─ смяна на статус ──► Supabase (RLS + guard trigger)
        ├─ „Редактирай и изпрати“ ──► POST /api/staff/send ──┤
        └─ „Асистент“ (manager) ──► POST /api/staff/assistant ┤
                                                              ▼
n8n (Webhook + Header Auth) ── Supabase (service role само в n8n Credentials)
  WF-2: валидация → R1 → injection guard → снимка (vision) → Sentiment Analysis → Text Classifier
        → правила R6 → R2–R5 (Switch/Set) → AI Agent + Vector Store tool (RAG, Structured Output)
        → R7/R8 → запис → Respond (номер) → WF-3 (одобрение / имейл)
  Gemini (LLM, vision, embeddings 3072) · Gmail (отговори, Send and Wait одобрение, отчет, аларми)
Supabase: deliveries, staff, tickets, security_log, error_log, kb_documents (pgvector), bucket ticket-photos
```

Правилата никога не ги решава LLM-ът: дните и сумата идват от `deliveries`, а R1–R8 са Switch/Set нодове с `rule_applied` и `status_reason` на всеки запис (`policy_version` = `v1.0-2026-12-13`). Подробно: ADR 0001–0006.

## n8n workflow-и (`n8n/`)

| Workflow | Тригер | Какво прави |
|---|---|---|
| WF-1 Knowledge Base Ingest | Manual | Изтрива старите chunk-ове на наръчника и зарежда 7-те секции (Gemini embeddings → Supabase Vector Store). Повторно пускане = без дубликати. |
| WF-2 Ticket Intake & Triage | Webhook `POST /fcd-intake` (Header Auth) | Валидация → R1 (доставка + имейл) → regex + LLM injection guard → анализ на снимката → Sentiment Analysis → Text Classifier → R6 → R2–R5 → AI Agent с RAG tool → R7/R8 → запис в `tickets` → отговор с номер → `security_log` → WF-3. AI грешка → `error_log` + Manual review; DB грешка → `error_log` + 500. |
| WF-3 Approval & Reply | Execute Workflow Trigger | Auto-answered / R5 → имейл на клиента. Waiting for approval → Gmail Send and Wait (Одобри/Откажи, редакция, коментар) → обновяване на статуса → имейл. |
| WF-4 Track Ticket | Webhook `POST /fcd-track` | Номер + имейл → статус и изпратения отговор (404 и при грешен имейл – без enumeration). |
| WF-5 Staff Send Reply | Webhook `POST /fcd-send` | Проверява служителя и статуса, изпраща редактирания отговор по Gmail, `Approved & sent`. |
| WF-6 Manager Assistant | Webhook `POST /fcd-assistant` | Само за manager: injection guard → AI Agent с read-only SQL tool (`fcd_readonly`), наръчника и Postgres памет (`fcd_memory`). |
| WF-7 Daily Report | Schedule 08:00 (Europe/Sofia) | Статистика за предходния ден по отдел, спешност, статус + AI обобщение → Gmail до мениджъра. |
| WF-9 Error Handler | Error Trigger | Неочаквани грешки от всички WF → `error_log` + имейл аларма. |

Retry On Fail е включен на AI, Supabase и Gmail нодовете; очакваните грешки минават през error outputs.

JSON файловете в `n8n/` са импортирани и тествани на живо (n8n 2.41.6) и се генерират от `scripts/build_n8n.py`. Две текстови подобрения след тестовете (резюме при fail-closed в WF-2 и напомняне към одобряващия в WF-3) са само в JSON-а. Те не съдържат credentials и лични имейли: след импорт се избират credentials по име и се попълват полетата в нода **Config** (виж [`docs/n8n-setup.md`](docs/n8n-setup.md)).

## Променливи и credentials (само имена)

**Vercel (server-only):** `N8N_BASE_URL`, `N8N_WEBHOOK_SECRET` (Sensitive)
**Vercel (публични, не са тайни):** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
**n8n Credentials:** Supabase API (service role), Google Gemini (PaLM) API, Gmail OAuth2, Header Auth `X-Webhook-Secret`, Postgres `fcd_readonly`, Postgres `fcd_memory`

Шаблон: [`.env.example`](.env.example). Стъпки: [`docs/n8n-setup.md`](docs/n8n-setup.md).

## Локално пускане

```bash
npm ci
```
```bash
cp .env.example .env.local   # попълни 4-те променливи
```
```bash
npm run dev
```
Отвори http://localhost:3000 (форма), `/track`, `/staff`. Проверки: `npm run lint`, `npm run build`, `python3 scripts/check_n8n.py n8n/`, `bash scripts/scan_secrets.sh .`.

Тестовите сценарии (Приложение В + граници) са в [`test-data/cases.json`](test-data/cases.json):
```bash
python3 scripts/run_cases.py test-data/cases.json --url "$N8N_BASE_URL/webhook/fcd-intake" --secret-env N8N_WEBHOOK_SECRET --json
```

## Корекции на плана на Claude Code и защо

1. **Бизнес забележка – дневен отчет.** Докато Claude Code изготвяше плана, той беше прекъснат и към обхвата беше добавен „Дневен обобщен отчет“ за мениджъра. Планът получи WF-7 (Schedule 08:00, статистика от базата + кратко AI обобщение по Gmail), защото мениджърът иска една сутрешна картина, без да отваря таблото.
2. **Сигурност – helper функциите за RLS.** Първата версия на схемата имаше `is_staff()` / `is_manager()` като `SECURITY DEFINER` в `public`. Security Advisor ги маркира като извикваеми през `/rest/v1/rpc`. Планът беше коригиран: функциите са преместени в схема `app_private` (не е изложена в API), всички политики са пренасочени. Advisor-ът след това е чист.
3. **Миграция за ролята на паметта.** Планът предвиждаше `owner to fcd_memory` за таблицата с историята на чата; това не е позволено от ролята на MCP и дава повече права от нужното. Заменено е с точни `GRANT select, insert, delete`.

## Ограничения и следващи стъпки

- Rate limit-ът в `/api/*` е в паметта на една Vercel инстанция (достатъчно за PoC); следваща стъпка – Upstash/Vercel KV или Vercel Firewall правило.
- `kb_documents` е без ANN индекс (3072 измерения > лимита на HNSW за `vector`); за 7 секции пълното сканиране е мигновено. При голям наръчник – `halfvec` индекс или по-малък embedding.
- Работно време/празници не се изчисляват; „очакван отговор“ е текст по спешност.
- Кредитът/връщането не се извършва реално – PoC записва `compensation_eur` и изпраща отговора.
- Няма Cohere reranking и бонус „Пълен продукт“ (собствен сървър, CI/CD, GHCR).
- Тестовите имейли са `@example.com`; за получаване на реални имейли се добавя собствен адрес на 1–2 доставки само в базата (не в репото).

## Code review и security review

**/code-review (high, целият проект)** – 10 находки, всички поправени (commit `fix: code-review findings`):

| # | Находка | Поправка |
|---|---|---|
| 1 | Мрежова грешка оставяше формите в безкрайно „Изпращане…“ | `postJson` хваща грешката и връща човешко съобщение |
| 2 | Timeout на прокси (55 s) при вече записано запитване → дублиране при повторен опит | Съобщението казва „може вече да е прието, проверете имейла“; по-малко retries на AI нодовете |
| 3 | Твърде широки regex-и за injection („act as soon as…“, „update on…“) | По-конкретни шаблони в WF-2 и WF-6, тествани |
| 4 | Неотговорено одобрение (3 дни) оставаше „Waiting for approval“ завинаги | WF-3 → Manual review + `error_log` (APPROVAL_TIMEOUT) |
| 5 | WF-5 позволяваше втори имейл след вече изпратен отговор (R5) | 409 CONFLICT при `reply_sent_at` |
| 6 | Табовете „Сигурност“/„Грешки“ показваха редове от другата таблица | Резултатът е обвързан с таба, грешка → съобщение |
| 7 | Грешното име на нод в `error_log` за снимки | Отделен error нод за всяка стъпка |
| 8 | Снимката се качваше наново при всеки опит | Пътят се преизползва за същия файл |
| 9–10 | Разминаване с API договора и CLAUDE.md | Договорът и правилата са обновени |

**/security-review (CSO)** – няма HIGH/MEDIUM уязвимости с увереност ≥ 8/10. Проверено: zod + whitelist на отговорите, Header Auth на всички webhook-и, повторна проверка на служител/мениджър в n8n, без PostgREST filter injection, фиксиран хост при сваляне на снимката (без SSRF/path traversal), имейли само към адреса от `deliveries` или от Config, RLS/grants за anon и не-служители, column grant + guard trigger за служители, `fcd_readonly` само SELECT на избрани колони, отделна памет за всеки мениджър, без `dangerouslySetInnerHTML`, без ключове в репото.
Бележки под прага (за production): линковете за одобрение от Gmail „Send and Wait“ са подписани (`signature=`, проверено на n8n 2.41.6); проследяването е по номер + имейл (по условие) с rate limit; R1 потвърждава дали номер и имейл си съвпадат (ниско въздействие).

**Втори кръг след тестовете на живо (code-review плъгин + CSO одит, daily mode, праг 8/10):**
- Code review: 1 предупреждение (правилото „без SQL – без числа“ в асистента беше твърде общо и можеше да блокира въпроси за политиката) → уточнено; `run_cases.py` замества само `${NAME}`. Предложението да се махне „пропускане/пауза“ от отговора при R5 е **отхвърлено** – условието го изисква.
- CSO: **0 находки**. Проверено: история на git (без ключове), `npm audit --omit=dev` (0 уязвимости, без install скриптове), 4 webhook-а с Header Auth, подписани линкове за одобрение, имейли само като текст (`< >` премахнати), без `dangerouslySetInnerHTML`/`eval`, `fcd_readonly` проверен на живо (няма достъп до имейли, съобщения, `auth.users`, `staff`, логове; само SELECT), `fcd_memory` няма достъп до `tickets`, асистентът е само за `manager` и в Vercel, и в n8n. Supabase Security Advisor: само „Leaked Password Protection“ (функция на платения план).
- Под прага (за production): косвен prompt injection от `ai_summary` към асистента на мениджъра (въздействие: само подвеждащ текст, ролята е само за четене); качване на файлове в `incoming/` без лимит на брой (частен bucket, n8n проверява magic bytes).
