import "server-only";

/**
 * Best-effort in-memory rate limit per IP (per serverless instance). Protects the AI budget from simple abuse.
 * For production use Vercel Firewall rate limiting or a shared store (see README "Limitations").
 */
const buckets = new Map<string, { count: number; reset: number }>();

export function clientIp(req: Request) {
  const fwd = req.headers.get("x-forwarded-for") ?? "";
  return fwd.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}

export function rateLimited(key: string, limit: number, windowMs = 60_000) {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return false;
  }
  b.count += 1;
  return b.count > limit;
}
