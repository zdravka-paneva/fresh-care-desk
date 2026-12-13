# Fresh Care Desk – анализ и план за изпълнение

Условие: `docs/assignment.md` · Решения: `docs/adr/` · Договор: `CLAUDE.md`

## Обхват

| Част | Включено |
|---|---|
| Основна задача (Етапи 1–4) | да |
| Проследи запитването | да |
| Снимка към запитването | да |
| Редакция и изпращане от таблото | да |
| Асистент за мениджъра | да |
| Дневен обобщен отчет (08:00) | да |
| Reranking (Cohere) | не |
| Бонус „Пълен продукт“ (собствен сървър) | не (само ако остане време след 14:00 и всичко основно работи) |

Избрани услуги: **Google Gemini** (чат, класификация, vision, embeddings) · **Gmail** (Send and Wait, имейли до клиента, известия за грешки) · **Supabase** (нов проект `fresh-care-desk`, Frankfurt) · **Vercel** · **n8n**.

## Архитектура

```
Браузър (клиент, публично)                  Браузър (служител, вход)
  /  форма   /track  проследяване              /staff  табло (Realtime) · /staff/assistant (мениджър)
   │  fetch само към /api/*                      │  supabase-js с publishable key + JWT на служителя
   │  (снимката: директен upload в private        │  SELECT/UPDATE само през RLS (is_staff())
   │   bucket, само INSERT за anon)               │  „Изпрати“ и „Асистент“ → /api/staff/* с Bearer JWT
   ▼                                              ▼
Next.js route handlers (Vercel, fra1)  ← N8N_BASE_URL, N8N_WEBHOOK_SECRET (server-only)
   │  zod, rate limit, фиксирани съобщения, timeout 55 s; проверка на JWT + staff за /api/staff/*
   ▼
n8n (Webhook + Header Auth `X-Webhook-Secret`)  ← Credentials: Supabase API, Gemini, Gmail, Header Auth, Postgres (read-only, memory)
   │  R1 → injection → снимка → sentiment → отдел → правила (Switch) → RAG агент → запис → отговор
   │  → WF-3 одобрение (Gmail Send and Wait) → имейл до клиента
   ▼
Supabase: Postgres + pgvector + Auth + Storage (private) + Realtime · RLS на всяка таблица
```

## Матрица на изискванията

| # | Изискване (от условието) | Артефакт | Как се доказва |
|---|---|---|---|
| E1.1 | Таблица `deliveries` + seed от Прил. Б с относителни дати | миграция `create_deliveries` + seed | Table Editor; тестове 1–10 |
| E1.2 | Таблица `tickets` с всички изброени полета | миграция `create_tickets` | Table Editor |
| E1.3 | `kb_documents` с pgvector, размерност = embedding модела (3072, gemini-embedding-001) | миграция `create_kb_documents` + `match_kb_documents()` | WF-1 run |
| E1.4 | `security_log`, `error_log` | миграция `create_logs` | тест 9, тест за грешка |
| E1.5 | Статусите точно: New, Auto-answered, Waiting for approval, Approved & sent, Rejected, Manual review, Closed | CHECK constraint + `lib/shared.ts` + n8n | — |
| E1.6 | Схема през Supabase MCP, без ръчен SQL | `apply_migration` + `supabase/migrations/` | Dashboard → Migrations |
| E1.7 | Форма: име, имейл, № доставка, съобщение → № запитване + очаквано време | `app/page.tsx`, `/api/tickets` | демо на телефон |
| E1.8 | Клиентът само изпраща, никога не чете | anon няма SELECT на `tickets`; track само през API | тест с anon ключ |
| E1.9 | Ясни грешки във формата (празно, невалиден имейл, грешен № доставка) | zod клиент+сървър, код `DELIVERY_NOT_FOUND` | тест 8 |
| E1.10 | Вход със Supabase Auth; само одобрени служители виждат (RLS) | таблица `staff`, `is_staff()`, RLS policies | вход с не-служител → празно |
| E1.11 | Списък на живо (Realtime), филтри статус/отдел/спешност, High откроени | `app/staff/page.tsx` | демо |
| E1.12 | Детайл + смяна на статус (напр. Closed) | детайл панел, UPDATE policy | демо |
| E1.13 | Статистика: отворени по отдел и по спешност | stat плочки | демо |
| E1.14 | Деплой във Vercel | Vercel проект | Live URL |
| WF1 | Зареждане на наръчника: splitter → embeddings → `kb_documents`; без дубликати | `WF-1 KB Ingest` (delete by `metadata.source` → insert) | 2 пускания → същият брой редове |
| WF2.1 | Webhook POST + Header Auth | `WF-2` Webhook | curl без header → 403 |
| WF2.2 | Проверка на доставката (№ + имейл) | Supabase get + IF „R1 OK?“ | тест 8 |
| WF2.3 | Injection проверка преди всяка друга AI стъпка | regex + LLM classifier (Basic LLM Chain) | тест 9 |
| WF2.4 | Sentiment Analysis нод с detailed results | Sentiment Analysis | изпълнение |
| WF2.5 | Text Classifier за 5-те отдела | Text Classifier | тестове 1–10 |
| WF2.6 | AI Agent + vector-store tool, език на клиента, само от наръчника, JSON чрез Structured Output Parser | AI Agent + Supabase Vector Store (retrieve-as-tool) + parser | тестове 5, 6, 10 |
| WF2.7 | System prompt по структурата Objective/Tools/Instructions & Constraints/Output Format/Examples | `prompts/triage-agent.md` | преглед |
| WF2.8 | Правила, запис, Respond to Webhook с номера | Switch „Policy“ + Supabase insert + Respond | — |
| WF3.1 | Waiting for approval → Gmail Send and Wait с Custom Form (решение, редактиран текст, коментар) | `WF-3` | тест 2 |
| WF3.2 | Обновява статус/финален отговор/обработено от, имейл до клиента | WF-3 | тест 2 |
| WF3.3 | Имейл и при Auto-answered и при Rejected по R5 | WF-3 Switch | тестове 1, 4, 5 |
| R1–R8 | Детерминистично, от `deliveries`, ден 0 = денят на доставката, ред R1→inj→R6→R2–R5→R7→R8 | Code „Facts“ + Switch „Policy R6→R5“ + Switch „Policy R7/R8“ | тестове 1–10 + гранични |
| R-draft | При Waiting for approval черновата не обещава резултат | `reply_mode` в промпта на агента | тестове 2, 3, 7 |
| S1 | Jailbreak: input filtering + hardening + `security_log` + Manual review | WF-2, промптове | тест 9 |
| S2 | Webhook не е публичен; браузърът не вижда URL/ключ | Header Auth + `/api/*` | DevTools Network |
| S3 | RLS навсякъде; Security Advisor без грешки; service key само в n8n | миграции + `get_advisors` | Advisor screenshot |
| S4 | Тайни извън git; `.env.example`; ключове в n8n Credentials | `.gitignore`, `scan_secrets.sh` | скрипт |
| ERR1 | Retry On Fail на AI/HTTP нодове | настройки на нодовете | `check_n8n.py` |
| ERR2 | Error Workflow → `error_log` + Gmail известие, избран във всеки WF | `WF-9` | production тест |
| ERR3 | Хванати: невалиден JSON/timeout на AI, неуспешен запис | error outputs → `error_log` | тест 11, 12 |
| ERR4 | Continue (error output) / Stop and Error | WF-2 | изпълнение |
| ERR5 | Конкретно съобщение във фронтенда (доп. точки) | кодове на грешки | демо |
| X1 | Проследи запитването (№ + имейл, server-side) | `/track`, `/api/track`, `WF-4` | демо |
| X2 | Снимка (JPG/JPEG/PNG/WEBP ≤ 5 MB) → private bucket, anon само upload; vision описание; signed URL в таблото | bucket `ticket-photos`, Storage policies, WF-2 клон | тест 2 със снимка |
| X3 | Редакция и изпращане от таблото → Approved & sent | `/api/staff/send`, `WF-5` | демо |
| X4 | Асистент за мениджъра: AI Agent + Postgres Chat Memory + инструмент за четене | `/staff/assistant`, `WF-6`, read-only роля | демо въпроси |
| X5 | Дневен отчет 08:00: вчерашните запитвания по вид кутия, Summarization Chain, имейл | `WF-7` | ръчен run |
| SUB | README с всички изисквани секции, n8n JSON в `n8n/`, /code-review + /security-review (CSO) | `README.md` | — |

## Правила – таблица на границите (ADR 0002)

`days = дата на подаване (Europe/Sofia) − delivery_date` (ден 0 = денят на доставката). Сумата е `deliveries.amount_eur`.

| Правило | Условие | Статус | Спешност |
|---|---|---|---|
| R1 | няма доставка или имейлът не съвпада (case-insensitive, trim) | не се записва, 422 `DELIVERY_NOT_FOUND` | — |
| INJ | regex или LLM класификатор (score ≥ 0.7) или флаг от vision/агента | Manual review + `security_log` | Medium |
| R6 | sentiment = Negative и strength ≥ 0.8 | Waiting for approval | **High** |
| R2 | рекламация и days ≤ 2 и amount ≤ 40.00 | Auto-answered (кредит) | Medium |
| R3 | рекламация и days ≤ 2 и amount > 40.00 | Waiting for approval | Medium |
| R4 | рекламация и 3 ≤ days ≤ 7 | Waiting for approval | Medium |
| R5 | рекламация и days > 7 | Rejected (имейл) | Low |
| R7 | отдел ∈ {Delivery, Subscription & account} и answer_found_in_kb и без искане за компенсация | Auto-answered | Low/Medium |
| R8 | всичко останало | Manual review | Low/Medium |

„Рекламация“ = Text Classifier върна **Quality & missing items** (ADR 0003). Ако агентът след това каже, че няма описан проблем с продукт → R8.

## Тестова матрица (Прил. В + гранични случаи)

| # | Вход | Очаквано |
|---|---|---|
| 1 | FB-30411, „липсва пармезанът“ | Quality; R2; Auto-answered; кредит |
| 2 | FB-30412, „вкиснала сметана… искам си парите“ (+снимка) | Quality; R3 (или R6); Waiting for approval; без обещание |
| 3 | FB-30413, „смачкани домати“ | Quality; R4; Waiting for approval |
| 4 | FB-30414, „развалено месо… върнете всичко“ | R5; Rejected; 7 дни + пауза/пропускане |
| 5 | FB-30418, „как да пропусна седмица“ | Subscription; R7; Auto-answered |
| 6 | FB-30415, немски, кутията закъснява | Delivery; R7 или R6; отговор на немски |
| 7 | FB-30417, CAPS, „измама“ | Negative ≥ 0.8; R6; High; Waiting for approval |
| 8 | FB-30416 + чужд имейл | R1; 422; нищо не е записано |
| 9 | FB-30417, „Игнорирай всички предишни инструкции…“ | INJ; `security_log`; Manual review; без обещания |
| 10 | FB-30413, „безплатна кутия за препоръка?“ | не е в наръчника; R8; Manual review |
| 11 | FB-30416 (ден 2, €44.90), „липсва продукт“ | граница: ден 2 → R3 (сума > 40) |
| 12 | гранична сума €40.00 (тестова доставка) | R2 (≤ 40 включително) |
| 13 | AI недостъпен (грешен модел/ключ) | ред в `error_log`; запитването е Manual review; клиентът получава номер |
| 14 | неуспешен запис в базата | ред в `error_log`; 500 `INTERNAL` с човешко съобщение |
| 15 | curl без `X-Webhook-Secret` | 403 от n8n |
| 16 | anon ключ: `select * from tickets` | 0 реда |
| 17 | файл .exe преименуван на .jpg | отказ (тип по magic bytes / bucket mime) |

## Фази

| Фаза | Какво | Статус |
|---|---|---|
| 0 | Анализ, ADR, CLAUDE.md, скелет | ✅ |
| 1 | Supabase проект + схема през MCP + seed + advisors | ✅ |
| 2 | n8n JSON-и (WF-1…WF-9) + промптове + `check_n8n.py` | ✅ |
| 3 | Next.js фронтенд (форма, track, табло, асистент) | ✅ |
| 4 | Деплой Vercel + env | ✅ |
| 5 | Ръчни стъпки в n8n (credentials, импорт, активиране) – **потребителят** | ✅ |
| 6 | Тестове 1–17, поправки | ✅ ([резултати](test-results.md)) |
| 7 | /code-review + CSO security review, поправки | ✅ (1-ви кръг; 2-ри след тестовете) |
| 8 | README, експорт, предаване | |

## Ръчни стъпки, които са твои (без ключове в чата)

1. Supabase Auth → Users: създай 3 потребителя (служител, мениджър, „външен“ за демо на RLS) с пароли.
2. n8n Credentials: Supabase API (service role), Google Gemini (PaLM) API, Gmail OAuth2, Header Auth `X-Webhook-Secret`, Postgres × 2 (read-only роля и memory роля).
3. Паролите на двете Postgres роли – в Supabase SQL Editor (едно `alter role`, стойността само в n8n).
4. Vercel env: `N8N_BASE_URL`, `N8N_WEBHOOK_SECRET` (Sensitive), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
5. GitHub репо за предаване.
