"use client";

import { useMemo, useState } from "react";
import { num } from "@/lib/format";
import { useWidth } from "./useWidth";

export type Point = { t: string; v: number | null; min?: number; max?: number };
export type Threshold = { value: number; label: string; tone: "warn" | "bad" };

const SERIES = "#257de0";
const TONE = { warn: "#b25e09", bad: "#c0262d" };

/**
 * Vaqt qatori: 2px chiziq, min–maks oralig'i (yumshoq soha), chegaralar (yorliq bilan),
 * kursor bo'yicha tooltip. Bitta o'q (dual-axis yo'q).
 */
export function LineChart({ points, height = 240, unit = "", decimals = 1, thresholds = [], label, compareLabel,
  compare }: {
  points: Point[]; height?: number; unit?: string; decimals?: number; thresholds?: Threshold[]; label: string;
  compare?: Point[]; compareLabel?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 52, r: 16, t: 12, b: 28 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;

  const geo = useMemo(() => {
    const vals = points.filter((p) => p.v !== null);
    if (!vals.length) return null;
    const ts = points.map((p) => new Date(p.t).getTime());
    const t0 = Math.min(...ts), t1 = Math.max(...ts);
    let lo = Math.min(...vals.map((p) => p.min ?? (p.v as number)), ...(compare ?? []).filter((p) => p.v !== null).map((p) => p.v as number));
    let hi = Math.max(...vals.map((p) => p.max ?? (p.v as number)), ...(compare ?? []).filter((p) => p.v !== null).map((p) => p.v as number));
    for (const th of thresholds) {
      if (th.value <= hi * 1.25 + 1 && th.value >= lo - Math.abs(lo) * 0.25 - 1) { lo = Math.min(lo, th.value); hi = Math.max(hi, th.value); }
    }
    const span = hi - lo || Math.abs(hi) || 1;
    lo -= span * 0.08; hi += span * 0.08;
    const x = (t: number) => pad.l + ((t - t0) / (t1 - t0 || 1)) * iw;
    const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * ih;
    const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
    const xt = Array.from({ length: 5 }, (_, i) => t0 + ((t1 - t0) * i) / 4);
    return { x, y, ticks, xt, ts, t0, t1, lo, hi };
  }, [points, compare, thresholds, iw, ih, pad.l, pad.t]);

  if (!geo) return <div ref={ref} className="grid place-items-center text-sm text-muted" style={{ height }}>Ma&apos;lumot yo&apos;q</div>;

  const line = (arr: Point[]) => arr.map((p, i) => p.v === null ? "" : `${i === 0 || arr[i - 1].v === null ? "M" : "L"}${geo.x(new Date(p.t).getTime()).toFixed(1)},${geo.y(p.v).toFixed(1)}`).join("");
  const band = points.some((p) => p.min !== undefined && p.max !== undefined && p.max !== p.min)
    ? points.map((p, i) => `${i ? "L" : "M"}${geo.x(geo.ts[i])},${geo.y(p.max ?? (p.v ?? 0))}`).join("")
      + [...points].reverse().map((p, i) => `L${geo.x(geo.ts[points.length - 1 - i])},${geo.y(p.min ?? (p.v ?? 0))}`).join("") + "Z"
    : null;
  const spanH = (geo.t1 - geo.t0) / 3600000;
  const fmtT = (t: number) => new Date(t).toLocaleString("ru-RU", { timeZone: "Asia/Tashkent",
    ...(spanH > 48 ? { day: "2-digit", month: "2-digit" } : {}), hour: "2-digit", minute: "2-digit" });

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const t = geo.t0 + ((e.clientX - r.left) / r.width) * (geo.t1 - geo.t0);
    let best = 0, bd = Infinity;
    geo.ts.forEach((ts, i) => { const d = Math.abs(ts - t); if (d < bd) { bd = d; best = i; } });
    setHover(best);
  };
  const hp = hover !== null ? points[hover] : null;

  return (
    <div ref={ref} className="relative w-full select-none">
      <svg width={width} height={height} role="img" aria-label={label} className="block">
        {geo.ticks.map((v, i) => (
          <g key={i}>
            <line x1={pad.l} x2={width - pad.r} y1={geo.y(v)} y2={geo.y(v)} stroke="#eef0f3" />
            <text x={pad.l - 8} y={geo.y(v)} dy="0.32em" textAnchor="end" className="fill-[#667085] text-[11px] tabular">{num(v, decimals)}</text>
          </g>
        ))}
        {geo.xt.map((t, i) => (
          <text key={i} x={geo.x(t)} y={height - 8} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"} className="fill-[#667085] text-[11px] tabular">{fmtT(t)}</text>
        ))}
        {thresholds.filter((th) => th.value >= geo.lo && th.value <= geo.hi).map((th) => (
          <g key={th.label + th.value}>
            <line x1={pad.l} x2={width - pad.r} y1={geo.y(th.value)} y2={geo.y(th.value)} stroke={TONE[th.tone]} strokeDasharray="4 4" strokeWidth={1} />
            <text x={width - pad.r - 4} y={geo.y(th.value) - 5} textAnchor="end" className="text-[11px] font-medium" fill={TONE[th.tone]}>{th.label} {num(th.value, decimals)}</text>
          </g>
        ))}
        {band && <path d={band} fill={SERIES} opacity={0.12} />}
        {compare && <path d={line(compare)} fill="none" stroke="#98a2b3" strokeWidth={1.5} strokeDasharray="5 4" />}
        <path d={line(points)} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hp && hp.v !== null && (
          <g>
            <line x1={geo.x(geo.ts[hover!])} x2={geo.x(geo.ts[hover!])} y1={pad.t} y2={pad.t + ih} stroke="#98a2b3" strokeWidth={1} />
            <circle cx={geo.x(geo.ts[hover!])} cy={geo.y(hp.v)} r={4.5} fill={SERIES} stroke="white" strokeWidth={2} />
          </g>
        )}
        <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {hp && hp.v !== null && (
        <div className="pointer-events-none absolute top-2 card px-3 py-2 text-[12.5px] shadow-[var(--shadow-pop)]"
          style={{ left: Math.min(Math.max(geo.x(geo.ts[hover!]) + 12, 0), width - 190) }}>
          <div className="text-muted tabular">{new Date(hp.t).toLocaleString("ru-RU", { timeZone: "Asia/Tashkent" })}</div>
          <div className="mt-0.5 font-semibold tabular text-ink">{num(hp.v, decimals)} {unit}</div>
          {hp.min !== undefined && hp.max !== undefined && hp.min !== hp.max && (
            <div className="text-muted tabular">min {num(hp.min, decimals)} · maks {num(hp.max, decimals)}</div>
          )}
          {compare && compare[hover!]?.v != null && (
            <div className="text-muted tabular">{compareLabel}: {num(compare[hover!].v, decimals)} {unit}</div>
          )}
        </div>
      )}
    </div>
  );
}
