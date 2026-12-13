"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/client/supabase";
import { Alert, Brand, Button, Card, Field, inputCls } from "../_components/ui";
import Dashboard from "../_components/dashboard";

type Staff = { email: string; full_name: string; role: "agent" | "manager" } | null;

export default function StaffPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [staffFor, setStaffFor] = useState<{ userId: string; staff: Staff } | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = supabaseBrowser();
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    // RLS: a user can read only their own staff row; non-staff get nothing
    supabaseBrowser().from("staff").select("email,full_name,role,active").eq("user_id", userId).maybeSingle()
      .then(({ data }) => setStaffFor({ userId, staff: data && data.active ? { email: data.email, full_name: data.full_name, role: data.role } : null }));
  }, [userId]);
  const staff: Staff = staffFor && staffFor.userId === userId ? staffFor.staff : null;

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setBusy(true);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError("Грешен имейл или парола.");
  }

  if (!ready) return <div className="grid flex-1 place-items-center text-gray-400">Зареждане…</div>;
  if (session) return <Dashboard session={session} staff={staff} onSignOut={() => supabaseBrowser().auth.signOut()} />;

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <div className="mb-6"><Brand subtitle="Вход за служители" /></div>
      <Card>
        <form onSubmit={login} className="space-y-4">
          <Field label="Служебен имейл" htmlFor="email"><input id="email" type="email" autoComplete="username" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Field label="Парола" htmlFor="password"><input id="password" type="password" autoComplete="current-password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" loading={busy} className="w-full">Вход</Button>
        </form>
      </Card>
      <p className="mt-6 text-center text-sm text-gray-500"><Link href="/" className="hover:underline">← Към формата за клиенти</Link></p>
    </main>
  );
}
