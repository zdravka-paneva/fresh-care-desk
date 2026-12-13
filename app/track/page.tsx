"use client";

import Link from "next/link";
import { useState } from "react";
import { EMAIL_RE, TICKET_RE } from "@/lib/shared";
import { fmtDateTime, postJson, type ApiError } from "@/lib/client/format";
import { Alert, Brand, Button, Card, Field, inputCls } from "../_components/ui";

type Result = { ok: true; ticket: { ticket_number: string; created_at: string; status: string; status_label: string; reply: string | null; reply_sent_at?: string | null } };

export default function TrackPage() {
  const [num, setNum] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<Result["ticket"] | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setRes(null);
    if (!TICKET_RE.test(num.trim().toUpperCase())) return setError("Номерът на запитването е във формат FCD-100001.");
    if (!EMAIL_RE.test(email.trim())) return setError("Въведете валиден имейл.");
    setLoading(true);
    const { data } = await postJson<Result | ApiError>("/api/track", { ticket_number: num, email });
    setLoading(false);
    if (data.ok) setRes(data.ticket); else setError(data.message);
  }

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 sm:py-10">
      <header className="mb-6 flex items-center justify-between">
        <Brand subtitle="Проследи запитване" />
        <Link href="/" className="rounded-lg px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">Ново запитване</Link>
      </header>
      <h1 className="mb-6 text-2xl font-bold">Проследи запитването си</h1>
      <Card>
        <form onSubmit={submit} noValidate className="space-y-5">
          <Field label="Номер на запитване" htmlFor="num">
            <input id="num" className={`${inputCls} font-mono uppercase`} value={num} onChange={(e) => setNum(e.target.value)} placeholder="FCD-100001" maxLength={10} />
          </Field>
          <Field label="Имейл" htmlFor="email" hint="Имейлът, с който подадохте запитването.">
            <input id="email" type="email" inputMode="email" autoComplete="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" loading={loading} className="w-full">Провери статуса</Button>
        </form>
      </Card>
      {res && (
        <Card className="mt-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-mono text-lg font-bold">{res.ticket_number}</div>
              <div className="text-sm text-gray-500">Подадено: {fmtDateTime(res.created_at)}</div>
            </div>
            <span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700">{res.status_label}</span>
          </div>
          {res.reply ? (
            <div className="mt-4">
              <div className="mb-1 text-sm font-medium text-gray-700">Нашият отговор {res.reply_sent_at ? `(${fmtDateTime(res.reply_sent_at)})` : ""}</div>
              <p className="whitespace-pre-wrap rounded-xl bg-gray-50 p-4 text-gray-800">{res.reply}</p>
            </div>
          ) : (
            <p className="mt-4 text-sm text-gray-600">Запитването се обработва. Ще получите отговор по имейл.</p>
          )}
        </Card>
      )}
    </main>
  );
}
