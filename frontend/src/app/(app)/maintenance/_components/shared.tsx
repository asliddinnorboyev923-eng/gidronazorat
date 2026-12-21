"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";
import { MANAGER_ROLES, useMe } from "@/lib/auth";
import type { Tone } from "@/lib/labels";

/* ---------- Turlar (backend serializerlariga mos) ---------- */
export type WorkOrder = {
  id: number; number: string; title: string; kind: string; kind_label: string; priority: string; priority_label: string;
  status: string; status_label: string; equipment: number; equipment_code: string; equipment_name: string;
  defect: number | null; defect_number: string | null; assignee: number | null; assignee_name: string | null;
  required_qualification: string; planned_start: string | null; due_at: string | null; started_at: string | null;
  completed_at: string | null; closed_at: string | null; created_at: string; source: string; overdue: boolean;
  description: string;
};

export type WOPart = {
  id: number; part: number; part_code: string; part_name: string; uom: string;
  quantity_planned: string; quantity_used: string | null; in_stock: string;
};

export type WOEvent = { id: number; ts: string; module: string; module_label: string; text: string; user_name: string | null };

export type WorkOrderDetail = WorkOrder & {
  labor_hours: number; completion_notes: string; downtime_start: string | null; downtime_end: string | null;
  energy_loss_mwh: number | null; energy_loss_uzs: number | null; parts_cost: string; labor_cost: string;
  parts: WOPart[]; events: WOEvent[]; alert: number | null;
  can: { assign: boolean; start: boolean; complete: boolean; close: boolean; cancel: boolean; edit_parts: boolean };
};

export type Equipment = {
  id: number; code: string; name: string; kind: string; kind_label: string; location: string; scada_unit: number | null;
  scada_unit_code: string | null; manufacturer: string; model_name: string; serial: string; commissioned_on: string | null;
  operating_hours: number; status: string; status_label: string; notes: string; open_work_orders: number; open_defects: number;
};

export type Defect = {
  id: number; number: string; equipment: number; equipment_code: string; equipment_name: string; title: string;
  description: string; severity: string; severity_label: string; status: string; status_label: string; source: string;
  source_label: string; reported_by_name: string | null; reported_at: string; has_photo: boolean;
  work_order: { id: number; number: string; status: string } | null;
};

export type PlanDue = {
  status: string; next_due_date: string | null; next_due_hours?: number | null; hours_left?: number | null; days_left?: number;
};

export type Plan = {
  id: number; equipment: number; equipment_code: string; equipment_name: string; title: string; trigger: string;
  trigger_label: string; interval_hours: number | null; interval_days: number | null; last_done_at: string | null;
  last_done_hours: number; required_qualification: string; estimated_hours: number; active: boolean; due: PlanDue;
  open_work_order: { id: number; number: string } | null;
};

export type Part = {
  id: number; code: string; name: string; uom: string; quantity: string; min_quantity: string; unit_cost: string;
  lead_time_days: number; location: string; tags: string; reserved: number | string; available: number | string; below_min: boolean;
};

/* ---------- Yorliqlar ---------- */
export const PRIORITY: Record<string, { label: string; tone: Tone }> = {
  low: { label: "Past", tone: "idle" },
  normal: { label: "Oddiy", tone: "neutral" },
  high: { label: "Yuqori", tone: "warn" },
  urgent: { label: "Shoshilinch", tone: "bad" },
};

export const WO_KINDS: Record<string, string> = {
  planned: "Rejali (PPR)", corrective: "Nuqson bo'yicha", emergency: "Avariyaviy",
};

export const DEFECT_SEVERITY: Record<string, { label: string; tone: Tone }> = {
  low: { label: "Past", tone: "idle" },
  medium: { label: "O'rta", tone: "brand" },
  high: { label: "Yuqori", tone: "warn" },
  critical: { label: "Kritik", tone: "bad" },
};

export const DEFECT_STATUS: Record<string, Tone> = { open: "brand", in_work: "warn", resolved: "ok", rejected: "idle" };

export const DEFECT_SOURCE: Record<string, { label: string; tone: Tone }> = {
  scada: { label: "SCADA avariyasi", tone: "bad" },
  ai: { label: "AI prognoz", tone: "brand" },
  manual: { label: "Qo'lda", tone: "neutral" },
};

export const EQUIPMENT_KINDS: Record<string, string> = {
  unit: "Gidroagregat", turbine: "Turbina", generator: "Generator", transformer: "Transformator",
  switchgear: "Taqsimlash qurilmasi", gate: "Zatvor", pump: "Nasos", auxiliary: "Yordamchi uskuna",
};

export const EQUIPMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  in_service: { label: "Ishda", tone: "ok" },
  under_repair: { label: "Ta'mirda", tone: "warn" },
  reserve: { label: "Zaxirada", tone: "idle" },
  decommissioned: { label: "Hisobdan chiqarilgan", tone: "neutral" },
};

export const opts = (m: Record<string, string | { label: string }>) =>
  Object.entries(m).map(([value, v]) => ({ value, label: typeof v === "string" ? v : v.label }));

/* ---------- Rollar ---------- */
export function useEamRole() {
  const me = useMe();
  const manager = MANAGER_ROLES.includes(me.role);
  return { me, manager, canOpenWO: manager || me.role === "dispatcher" };
}

/* ---------- Kichik komponentlar ---------- */
export function PriorityBadge({ value }: { value: string }) {
  const p = PRIORITY[value] ?? PRIORITY.normal;
  return <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${toneText[p.tone]}`}>
    <span className={`size-1.5 rounded-full ${toneBg[p.tone]}`} aria-hidden />{p.label}
  </span>;
}

const toneText: Record<Tone, string> = { ok: "text-ok", warn: "text-warn", bad: "text-bad", idle: "text-muted", brand: "text-brand", neutral: "text-ink-2" };
const toneBg: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", idle: "bg-faint", brand: "bg-brand", neutral: "bg-ink-2" };

/** Sahifalash: DRF {count,next,previous}. */
export function Pager({ page, count, pageSize, onPage }: { page: number; count: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-muted">
      <span className="tabular">Jami {count} ta · {page}/{pages} sahifa</span>
      <div className="flex gap-1.5">
        <Button size="sm" variant="secondary" icon={<ChevronLeft className="size-4" />} disabled={page <= 1}
          onClick={() => onPage(page - 1)} aria-label="Oldingi sahifa">Oldingi</Button>
        <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Keyingi sahifa">
          Keyingi <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}

/** Qidiruv maydoni (filtrlar qatori uchun). */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
      maxLength={100}
      className="h-9 w-full sm:w-64 rounded-[10px] border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-faint focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15" />
  );
}

export function FilterSelect({ value, onChange, options, label }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
      className="h-9 rounded-[10px] border border-line-strong bg-surface px-3 pr-8 text-[13px] text-ink focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15">
      <option value="">{label}: barchasi</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Fayl hajmini oldindan tekshirish (backend ham tekshiradi). */
export const MAX_FILE = 5 * 1024 * 1024;

export function toNum(v: string | number | null | undefined) {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(n) ? n : 0;
}
