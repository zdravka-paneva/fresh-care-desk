import type { ReactNode } from "react";

export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-lg font-bold text-white shadow-sm" aria-hidden>
        F
      </div>
      <div className="leading-tight">
        <div className="text-lg font-semibold">FreshBox</div>
        {subtitle && <div className="text-sm text-gray-500">{subtitle}</div>}
      </div>
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6 ${className}`}>{children}</div>;
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-gray-800">{label}</label>
      {children}
      {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : hint ? <p className="text-xs text-gray-500">{hint}</p> : null}
    </div>
  );
}

export const inputCls =
  "block w-full rounded-xl border border-gray-300 bg-white px-3.5 py-3 text-gray-900 shadow-sm outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100 aria-[invalid=true]:border-red-500";

export function Button({ children, loading, className = "", variant = "primary", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; variant?: "primary" | "secondary" | "danger" }) {
  const styles = {
    primary: "bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60",
    secondary: "bg-white text-gray-800 border border-gray-300 hover:bg-gray-50 disabled:opacity-60",
    danger: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/60",
  }[variant];
  return (
    <button {...p} disabled={p.disabled || loading} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3 font-semibold shadow-sm transition ${styles} ${className}`}>
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Alert({ kind = "error", children }: { kind?: "error" | "success" | "info"; children: ReactNode }) {
  const s = { error: "border-red-200 bg-red-50 text-red-800", success: "border-brand-100 bg-brand-50 text-brand-900", info: "border-sky-200 bg-sky-50 text-sky-900" }[kind];
  return <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${s}`}>{children}</div>;
}
