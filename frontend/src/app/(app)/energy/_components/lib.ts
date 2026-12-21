import type { Tone } from "@/lib/labels";

/* ---------- API turlari (backend/apps/energy) ---------- */

export type MeterKind = "generation" | "aux" | "export";

export type Balance = {
  from: string; to: string;
  generation_mwh: number; aux_mwh: number; export_mwh: number; losses_mwh: number;
  losses_pct: number | null; aux_pct: number | null;
  revenue_uzs: number; tariff_uzs_per_kwh: number;
  by_meter: { meter: string; name: string; kind: MeterKind; mwh: number; completeness_pct: number | null }[];
};

export type Granularity = "hour" | "day" | "month" | "year";

export type ReportRow = {
  period: string; generation_mwh: number; aux_mwh: number; export_mwh: number; losses_mwh: number;
  plan_mwh: number | null; deviation_pct: number | null;
};
export type Report = { granularity: Granularity; from: string; to: string; rows: ReportRow[] };

export type ScadaCheck = { meter: string; unit: string; meter_mwh: number; scada_mwh: number; deviation_pct: number | null; suspicious: boolean };

export type Meter = {
  id: number; code: string; name: string; kind: MeterKind; kind_label: string; unit: number | null; unit_code: string | null;
  serial: string; model_name: string; accuracy_class: string; certified: boolean; verification_due: string | null;
  interval_min: number; last_reading_at: string | null; online: boolean; missing_24h: number; is_simulated: boolean;
};

export type GapRange = { from: string; to: string; intervals: number };
export type Reading = { id: number; period_start: string; active_kwh: number; reactive_kvarh: number; source: "auto" | "backfill" | "corrected" };
export type Plan = { id: number; date: string; plan_mwh: number; note: string };

export type DispatchExport = {
  id: number; created_at: string; created_by_name: string | null; period_start: string; period_end: string;
  status: "prepared" | "sent" | "failed"; detail: string; checksum: string; rows: number; sent_at: string | null;
};

/* ---------- Yorliqlar ---------- */

export const KIND: Record<MeterKind, { label: string; tone: Tone }> = {
  generation: { label: "Ishlab chiqarish", tone: "brand" },
  aux: { label: "O'z ehtiyoji", tone: "neutral" },
  export: { label: "Tarmoqqa uzatish", tone: "ok" },
};

export const SOURCE: Record<Reading["source"], { label: string; tone: Tone }> = {
  auto: { label: "Avtomatik", tone: "neutral" },
  backfill: { label: "Qayta yuklangan", tone: "brand" },
  corrected: { label: "Tuzatilgan", tone: "warn" },
};

export const EXPORT_STATUS: Record<DispatchExport["status"], { label: string; tone: Tone }> = {
  prepared: { label: "Tayyorlangan", tone: "brand" },
  sent: { label: "Yuborilgan", tone: "ok" },
  failed: { label: "Xato", tone: "bad" },
};

export const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
export const MONTHS_SHORT = ["Yan", "Fev", "Mar", "Apr", "May", "Iyn", "Iyl", "Avg", "Sen", "Okt", "Noy", "Dek"];
export const WEEKDAYS = ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"];

/* ---------- Sana yordamchilari (stansiya: Asia/Tashkent, +05:00) ---------- */

const OFFSET = "+05:00";

/** YYYY-MM-DD → shu kun boshi (Toshkent vaqti) ISO */
export const dayStartISO = (d: string) => `${d}T00:00:00${OFFSET}`;

export function addDays(d: string, n: number): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Kunlar oralig'i (ikkala chekka ham kiradi) → [from, to) ISO */
export function dayRange(from: string, toInclusive: string) {
  return { from: dayStartISO(from), to: dayStartISO(addDays(toInclusive, 1)) };
}

export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function monthRange(month: string) {
  return { from: dayStartISO(`${month}-01`), to: dayStartISO(`${nextMonth(month)}-01`) };
}

export function daysOfMonth(month: string): string[] {
  const out: string[] = [];
  for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) out.push(d);
  return out;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function weekday(d: string): string {
  return WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()];
}

/** Ikki sana orasidagi kunlar (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86400000);
}

export const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Hisobot davrini granulyarlikka mos yozish. Backend davrni +05:00 bilan qaytaradi. */
export function periodLabel(period: string, g: Granularity, short = false): string {
  const y = period.slice(0, 4), m = Number(period.slice(5, 7)), d = period.slice(8, 10), h = period.slice(11, 13);
  if (g === "year") return y;
  if (g === "month") return short ? MONTHS_SHORT[m - 1] : `${MONTHS[m - 1]} ${y}`;
  if (g === "day") return short ? d : `${d}.${period.slice(5, 7)}.${y}`;
  return short ? `${h}:00` : `${d}.${period.slice(5, 7)} ${h}:00`;
}

export function deviationTone(v: number | null): "ok" | "warn" | "bad" | undefined {
  if (v === null) return undefined;
  if (v >= 0) return "ok";
  return v < -5 ? "bad" : "warn";
}
