import type { Tone } from "@/lib/labels";

export type PVal = { value: number | null; state: string; uom: string; decimals: number; name: string; id: number };

export type UnitOv = {
  id: number;
  code: string;
  name: string;
  rated_mw: number;
  state: string;
  state_since: string | null;
  last_data_at: string | null;
  operating_hours: number;
  load_pct: number | null;
  values: Record<string, PVal | null>;
};

export type Overview = {
  station: string;
  mode: string;
  simulated: boolean;
  last_update: string | null;
  stale: boolean;
  total_power_mw: number;
  installed_mw: number;
  units: UnitOv[];
  hydro: Record<string, PVal>;
  unacked_alarms: Record<string, number>;
};

export type Parameter = {
  id: number;
  unit: number | null;
  unit_code: string;
  code: string;
  name: string;
  uom: string;
  category: string;
  decimals: number;
  alarm_low: number | null;
  warn_low: number | null;
  warn_high: number | null;
  alarm_high: number | null;
  last_value: number | null;
  last_ts: string | null;
  last_state: string;
  source_address: string;
};

export type TrendResp = {
  parameter: Parameter;
  from: string;
  to: string;
  points: { t: string; avg: number; min: number; max: number }[];
};

/** Agregat parametrlari tartibi (kartochka va plitkalar uchun). */
export const UNIT_PARAMS: { code: string; short: string }[] = [
  { code: "power_mw", short: "Quvvat" },
  { code: "voltage_kv", short: "Kuchlanish" },
  { code: "current_a", short: "Tok" },
  { code: "speed_rpm", short: "Aylanish" },
  { code: "vibration", short: "Tebranish" },
  { code: "bearing_temp", short: "Podshipnik harorati" },
  { code: "oil_temp", short: "Moy harorati" },
];

/** Parametr holati yorlig'i — rang hech qachon yolg'iz ishlatilmaydi. */
export const PARAM_STATE_LABEL: Record<string, string> = {
  normal: "Me'yorda", warning: "Ogohl.", alarm: "Avariya", no_data: "Ma'lumot yo'q",
};

/** SVG/WebGL uchun holat ranglari (globals.css tokenlari bilan bir xil). */
export const TONE_HEX: Record<Tone, { stroke: string; fill: string }> = {
  ok: { stroke: "#12805c", fill: "#e7f6ef" },
  warn: { stroke: "#b25e09", fill: "#fdf3e5" },
  bad: { stroke: "#c0262d", fill: "#fdecec" },
  idle: { stroke: "#667085", fill: "#f0f2f5" },
  brand: { stroke: "#0b5cad", fill: "#e8f1fb" },
  neutral: { stroke: "#344054", fill: "#f1f3f6" },
};

export const PERIODS = { "1h": 1, "24h": 24, "7d": 24 * 7, "30d": 24 * 30 } as const;
export type PeriodKey = keyof typeof PERIODS;

export function thresholdsOf(p: Pick<Parameter, "warn_high" | "alarm_high" | "warn_low" | "alarm_low">) {
  const out: { value: number; label: string; tone: "warn" | "bad" }[] = [];
  if (p.alarm_high != null) out.push({ value: p.alarm_high, label: "Avariya", tone: "bad" });
  if (p.warn_high != null) out.push({ value: p.warn_high, label: "Ogohl.", tone: "warn" });
  if (p.warn_low != null) out.push({ value: p.warn_low, label: "Ogohl.", tone: "warn" });
  if (p.alarm_low != null) out.push({ value: p.alarm_low, label: "Avariya", tone: "bad" });
  return out;
}
