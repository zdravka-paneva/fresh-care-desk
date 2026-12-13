# n8n: импорт и ръчни стъпки

Целева версия: self-hosted **n8n 2.41.x** (HTTPS). В n8n 2.x промените се пускат в production с **Publish** (не с превключвателя Active от 1.x).

Стойности на ключове никъде в репото и в чата. Всичко по-долу се въвежда само в n8n Credentials, в Supabase SQL Editor или във Vercel env.

## 1. Credentials (n8n → Credentials → Add)

| Име (препоръчано) | Тип | Откъде | Ползва се в |
|---|---|---|---|
| `FCD Supabase (service role)` | Supabase API | Supabase → Project Settings → API Keys → secret key; Host = `https://adkeqghjrksdarjqypno.supabase.co` | WF-1…WF-9 |
| `FCD Gemini` | Google Gemini (PaLM) API | Google AI Studio → API key | WF-1, WF-2, WF-6, WF-7 |
| `FCD Gmail` | Gmail OAuth2 | Google Cloud Console → OAuth client (Web), redirect URL от n8n | WF-3, WF-5, WF-7, WF-9 |
| `FCD Webhook secret` | Header Auth | Name: `X-Webhook-Secret`, Value: дълъг случаен низ (същият като `N8N_WEBHOOK_SECRET` във Vercel) | WF-2, WF-4, WF-5, WF-6 |
| `FCD Postgres read-only` | Postgres | Supabase → Connect → Session pooler; user `fcd_readonly.adkeqghjrksdarjqypno`, SSL on | WF-6 (SQL tool) |
| `FCD Postgres memory` | Postgres | същият pooler; user `fcd_memory.adkeqghjrksdarjqypno` | WF-6 (chat memory) |

Паролите на двете роли се задават веднъж в Supabase SQL Editor (стойността я пазиш само в n8n):

```sql
alter role fcd_readonly with login password '<дълга случайна парола>';
alter role fcd_memory  with login password '<друга дълга случайна парола>';
```

## 2. Импорт (в този ред)

1. `WF-9_Error_Handler.json`
2. `WF-3_Approval_Reply.json`
3. `WF-1_Knowledge_Base_Ingest.json`
4. `WF-2_Ticket_Intake_Triage.json`
5. `WF-4_Track_Ticket.json`, `WF-5_Staff_Send_Reply.json`, `WF-6_Manager_Assistant.json`, `WF-7_Daily_Report.json`

След импорт: отвори всеки нод с червен триъгълник и избери credential-а от таблицата.

## 3. Настройки след импорт

| Workflow | Нод | Какво |
|---|---|---|
| всички | Settings → Error Workflow | `WF-9 Error Handler` |
| WF-2, WF-3, WF-4, WF-5, WF-6 | `Config` → `n8n_url` | базовият URL на n8n (за линк към изпълнението в `error_log`) |
| WF-3 | `Config` | `approver_email` = твоят имейл; `app_url` = Vercel URL |
| WF-7 | `Config` → `manager_email` | имейл на мениджъра |
| WF-9 | `Config` → `admin_email` | имейл за аларми |
| WF-2 | `Run WF-3 Approval & Reply` | From list → `WF-3 Approval & Reply` |

## 4. Активиране и първо зареждане

1. Пусни **WF-1** ръчно (Execute workflow). Изтрива старите редове с `metadata.source = freshbox-handbook` и зарежда наново 7-те секции → без дубликати при повторно пускане. Провери: `select count(*) from kb_documents` = 7 (или повече chunk-а, ако секция е разделена).
2. **Publish** на WF-2, WF-3, WF-4, WF-5, WF-6, WF-7, WF-9. WF-3 е sub-workflow, но също трябва да е публикуван: production изпълнението на WF-2 вика публикуваната му версия.
3. Vercel env: `N8N_BASE_URL` = базовият URL на n8n (без `/webhook`), `N8N_WEBHOOK_SECRET` = стойността от Header Auth (маркирай като Sensitive), плюс двете `NEXT_PUBLIC_SUPABASE_*`. Redeploy.

## 5. Бърза проверка с curl

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$N8N_BASE_URL/webhook/fcd-intake" -H 'Content-Type: application/json' -d '{}'
```
Очаквано: `403` (без секрет). Със секрет и празно тяло: `400 VALIDATION`.

Случаи 1 и 2 (FB-30411, FB-30412) ползват имейла на собственика на проекта, сложен само в базата. Задай го преди пускане:
```bash
export OWN_EMAIL='<имейлът от deliveries за FB-30411>'
```
```bash
python3 scripts/run_cases.py test-data/cases.json --url "$N8N_BASE_URL/webhook/fcd-intake" --secret-env N8N_WEBHOOK_SECRET --json
```
Отговорът към клиента нарочно не съдържа статус и правило; полето `expect_db` във всеки случай казва какво да видиш в таблото (или с `select ticket_number, department, sentiment, urgency, rule_applied, status from tickets order by created_at desc limit 16`).

## 6. Демо дати

Seed-ът е направен на 2026-12-13 с `current_date - N`. Ако демото е в друг ден, помоли Claude Code (през Supabase MCP): „Измести `delivery_date` на всички доставки така, че отместването спрямо днес да е като в Приложение Б (FB-30411 −1, FB-30412 −1, FB-30413 −5, FB-30414 −12, FB-30415 0, FB-30416 −2, FB-30417 −1, FB-30418 −6, FB-30419 −2, FB-30420 −3, FB-30421 −7, FB-30422 −8).“
