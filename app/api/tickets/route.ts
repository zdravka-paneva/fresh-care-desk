import { callN8n, errorResponse, isTimeout, mapN8nError, okResponse } from "@/lib/server/n8n";
import { clientIp, rateLimited } from "@/lib/server/rate-limit";
import { readJson, ticketCreated, ticketInput } from "@/lib/server/schemas";

export const maxDuration = 60;

/** Public: create a ticket. Browser -> this route -> n8n WF-2 (Header Auth). */
export async function POST(req: Request) {
  if (rateLimited(`tickets:${clientIp(req)}`, 5)) return errorResponse("RATE_LIMITED");
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return errorResponse("VALIDATION");
  }
  const parsed = ticketInput.safeParse(body);
  if (!parsed.success) return errorResponse("VALIDATION");
  const { website, ...input } = parsed.data;
  if (website) return errorResponse("VALIDATION");
  try {
    const r = await callN8n("fcd-intake", { ...input, photo_path: input.photo_path ?? null });
    if (r.status !== 200) return mapN8nError(r);
    const out = ticketCreated.safeParse(r.data);
    if (!out.success) {
      console.error("[tickets] unexpected n8n response shape");
      return errorResponse("INTERNAL");
    }
    return okResponse({ ticket_number: out.data.ticket_number, expected_response: out.data.expected_response });
  } catch (e) {
    if (isTimeout(e)) return errorResponse("TIMEOUT");
    console.error("[tickets] n8n call failed:", e instanceof Error ? e.message : "unknown");
    return errorResponse("INTERNAL");
  }
}
