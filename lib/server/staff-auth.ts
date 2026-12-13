import "server-only";
import { createClient } from "@supabase/supabase-js";

export type StaffIdentity = { userId: string; email: string; role: "agent" | "manager" };

/**
 * Verifies the Supabase access token from "Authorization: Bearer <jwt>" and loads the caller's own staff row
 * with the caller's token (RLS: a user can read only their own staff row). Returns null if not an active staff member.
 */
export async function getStaff(req: Request): Promise<StaffIdentity | null | "unauthenticated"> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("CONFIG");
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length > 4096) return "unauthenticated";
  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error } = await sb.auth.getUser(token);
  if (error || !userData.user) return "unauthenticated";
  const { data: staff } = await sb
    .from("staff")
    .select("user_id,email,role,active")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (!staff || !staff.active) return null;
  return { userId: staff.user_id, email: staff.email, role: staff.role };
}
