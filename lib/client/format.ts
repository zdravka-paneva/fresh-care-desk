export const fmtDateTime = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", dateStyle: "short", timeStyle: "short" }).format(new Date(iso))
    : "—";

export const fmtEur = (v: number | string | null | undefined) =>
  v === null || v === undefined || v === "" ? "—" : `€${Number(v).toFixed(2)}`;

export async function postJson<T>(url: string, body: unknown, token?: string): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = { ok: false, code: "INTERNAL", message: "Сървърът не отговори. Опитайте отново." };
  }
  return { status: res.status, data: data as T };
}

export type ApiError = { ok: false; code: string; message: string };
