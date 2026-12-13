# ADR 0005 – Кой говори с какво (браузър, Vercel, n8n, Supabase)

**Статус:** Приет · 2026-12-13

## Контекст
Клиентът само изпраща; таблото е на живо (Realtime) и защитено с RLS; снимката се качва директно от браузъра; webhook URL-ът и ключовете не се виждат в браузъра.

## Решение
- **Публичната част** вика само `/api/tickets` и `/api/track`. Единственият директен контакт със Supabase е **upload** на снимка в private bucket `ticket-photos` (anon има само INSERT в `incoming/`, без SELECT/UPDATE/DELETE).
- **Таблото** ползва supabase-js с publishable key + сесия на служителя. Таблиците се четат през RLS (`is_staff()`), Realtime също спазва RLS. Служителят може да сменя `status` (без `Auto-answered` и `Approved & sent`, които означават изпратен имейл и минават само през n8n).
- **„Изпрати“ и „Асистент“** минават през `/api/staff/*`: route-ът проверява JWT и реда в `staff`, после вика n8n с тайния header; n8n проверява `staff` отново.
- Service role ключът е само в n8n Credentials.

## Последици
- Publishable key-ят е публичен по дизайн; защитата е RLS. Проверява се с anon заявка → 0 реда.
