import { callN8n, errorResponse, isTimeout, mapN8nError, okResponse } from "@/lib/server/n8n";
import { clientIp, rateLimited } from "@/lib/server/rate-limit";
import { readJson, trackInput, trackResult } from "@/lib/server/schemas";

export const maxDuration = 30;

/** Public: ticket status by ticket number + e-mail (checked in n8n WF-4; the browser never reads the table). */
export async function POST(req: Request) {
  if (rateLimited(`track:${clientIp(req)}`, 10)) return errorResponse("RATE_LIMITED");
  let body: unknown;
  try {
    body = await readJson(req, 2048);
  } catch {
    return errorResponse("VALIDATION");
  }
  const parsed = trackInput.safeParse(body);
  if (!parsed.success) return errorResponse("VALIDATION");
  try {
    const r = await callN8n("fcd-track", parsed.data, 25_000);
    if (r.status === 404) return errorResponse("NOT_FOUND");
    if (r.status !== 200) return mapN8nError(r);
    const out = trackResult.safeParse(r.data);
    if (!out.success) return errorResponse("INTERNAL");
    return okResponse({ ticket: out.data.ticket });
  } catch (e) {
    if (isTimeout(e)) return errorResponse("TIMEOUT");
    console.error("[track] n8n call failed:", e instanceof Error ? e.message : "unknown");
    return errorResponse("INTERNAL");
  }
}
