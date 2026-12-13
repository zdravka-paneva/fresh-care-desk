import { DEPARTMENT_BG, STATUS_BG, type Department, type Status, type Urgency } from "@/lib/shared";

const STATUS_CLS: Record<Status, string> = {
  New: "bg-gray-100 text-gray-800",
  "Auto-answered": "bg-emerald-100 text-emerald-800",
  "Waiting for approval": "bg-amber-100 text-amber-900",
  "Approved & sent": "bg-green-100 text-green-800",
  Rejected: "bg-red-100 text-red-800",
  "Manual review": "bg-violet-100 text-violet-800",
  Closed: "bg-slate-200 text-slate-700",
};

export function StatusBadge({ status }: { status: Status }) {
  return <span title={status} className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLS[status] ?? "bg-gray-100"}`}>{STATUS_BG[status] ?? status}</span>;
}

export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  const cls = urgency === "High" ? "bg-red-600 text-white" : urgency === "Medium" ? "bg-orange-100 text-orange-800" : "bg-gray-100 text-gray-600";
  const label = urgency === "High" ? "Спешно" : urgency === "Medium" ? "Средна" : "Ниска";
  return <span title={urgency} className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}

export function DeptLabel({ d }: { d: Department | null }) {
  return <span title={d ?? ""}>{d ? DEPARTMENT_BG[d] : "—"}</span>;
}
