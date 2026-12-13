import "server-only";

/** Fixed, human messages per error code (Bulgarian). Raw n8n errors, URLs or stack traces never reach the browser. */
export const MESSAGES: Record<string, string> = {
  VALIDATION: "Моля, проверете попълнените полета.",
  DELIVERY_NOT_FOUND:
    "Не намираме доставка с този номер и имейл. Проверете номера на доставката (напр. FB-30411) и използвайте имейла, с който сте поръчали.",
  NOT_FOUND: "Не намираме запитване с този номер и имейл.",
  RATE_LIMITED: "Изпратихте твърде много заявки. Опитайте отново след минута.",
  UNAUTHORIZED: "Сесията ви е изтекла. Влезте отново.",
  FORBIDDEN: "Нямате достъп до това действие.",
  CONFLICT: "Отговор вече е изпратен или запитването е затворено.",
  TIMEOUT:
    "Обработката отне по-дълго от очакваното. Запитването може вече да е прието – проверете имейла си след няколко минути, преди да изпратите отново.",
  INTERNAL: "Възникна техническа грешка. Опитайте отново след малко.",
};

const STATUS: Record<string, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  DELIVERY_NOT_FOUND: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  TIMEOUT: 504,
};

export function errorResponse(code: string, message?: string) {
  const c = STATUS[code] ? code : "INTERNAL";
  return Response.json(
    { ok: false, code: c, message: message ?? MESSAGES[c] },
    { status: STATUS[c], headers: { "Cache-Control": "no-store" } },
  );
}

export function okResponse(body: Record<string, unknown>) {
  return Response.json({ ok: true, ...body }, { headers: { "Cache-Control": "no-store" } });
}

export type N8nResult = { status: number; data: Record<string, unknown> | null };

/** Calls an n8n production webhook with the shared secret header. Server-only. */
export async function callN8n(path: string, payload: unknown, timeoutMs = 55_000): Promise<N8nResult> {
  const base = process.env.N8N_BASE_URL;
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!base || !secret) {
    console.error("[n8n] N8N_BASE_URL or N8N_WEBHOOK_SECRET is not configured");
    throw new Error("CONFIG");
  }
  const res = await fetch(`${base.replace(/\/+$/, "")}/webhook/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Secret": secret },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  if ((res.status === 401 || res.status === 403) && !data) {
    console.error(`[n8n] ${path}: webhook rejected the request (Header Auth?) status=${res.status}`);
  }
  return { status: res.status, data };
}

/** Maps an n8n error answer to our fixed messages (only known codes pass through). */
export function mapN8nError(r: N8nResult) {
  const code = typeof r.data?.code === "string" ? r.data.code : "";
  if (code && MESSAGES[code]) return errorResponse(code);
  console.error(`[n8n] unexpected answer status=${r.status} code=${code || "-"}`);
  return errorResponse("INTERNAL");
}

export function isTimeout(e: unknown) {
  return e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
}
