import "server-only";
import { z } from "zod";
import { DELIVERY_RE, EMAIL_RE, PHOTO_PATH_RE, TICKET_RE } from "@/lib/shared";

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();

export const ticketInput = z
  .object({
    name: z.string().transform((s) => clean(s).replace(/\s+/g, " ")).pipe(z.string().min(2).max(100)),
    email: z.string().transform((s) => clean(s).toLowerCase()).pipe(z.string().max(254).regex(EMAIL_RE)),
    delivery_number: z.string().transform((s) => clean(s).toUpperCase()).pipe(z.string().regex(DELIVERY_RE)),
    message: z.string().transform(clean).pipe(z.string().min(5).max(2000)),
    photo_path: z.string().regex(PHOTO_PATH_RE).nullable().optional(),
    website: z.string().max(0).optional(), // honeypot: must stay empty
  })
  .strict();

export const trackInput = z
  .object({
    ticket_number: z.string().transform((s) => clean(s).toUpperCase()).pipe(z.string().regex(TICKET_RE)),
    email: z.string().transform((s) => clean(s).toLowerCase()).pipe(z.string().max(254).regex(EMAIL_RE)),
  })
  .strict();

export const sendInput = z
  .object({
    ticket_id: z.uuid(),
    reply: z.string().transform(clean).pipe(z.string().min(10).max(3000)),
  })
  .strict();

export const assistantInput = z
  .object({
    session_id: z.uuidv4(),
    message: z.string().transform(clean).pipe(z.string().min(1).max(2000)),
  })
  .strict();

// Whitelists of what may go back to the browser
export const ticketCreated = z.object({
  ok: z.literal(true),
  ticket_number: z.string().regex(TICKET_RE),
  expected_response: z.string().max(200),
});

export const trackResult = z.object({
  ok: z.literal(true),
  ticket: z.object({
    ticket_number: z.string(),
    created_at: z.string(),
    status: z.string(),
    status_label: z.string(),
    reply: z.string().nullable(),
    reply_sent_at: z.string().nullable().optional(),
  }),
});

export const assistantResult = z.object({
  ok: z.literal(true),
  reply: z.string().max(4000),
  blocked: z.boolean(),
});

export async function readJson(req: Request, maxBytes = 16_384): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new Error("TOO_LARGE");
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new Error("NOT_JSON");
  const text = await req.text();
  if (text.length > maxBytes) throw new Error("TOO_LARGE");
  return JSON.parse(text);
}
