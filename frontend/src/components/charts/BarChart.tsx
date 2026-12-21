"use client";

import { useState } from "react";
import { num } from "@/lib/format";
import { useWidth } from "./useWidth";

export type Bar = { label: string; value: number; target?: number | null; tooltip?: string };

const SERIES = "#257de0";

/** Ustunli diagramma: fakt (ustun) va reja (gorizontal belgi). Nol asosli, bitta o'q. */
export function BarChart({ bars, height = 240, unit = "", label, targetLabel = "Reja", valueLabel = "Fakt" }: {
  bars: Bar[]; height?: number; unit?: string; label: string; targetLabel?: string; valueLabel?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 56, r: 12, t: 12, b: 28 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  if (!bars.length) return <div ref={ref} className="grid place-items-center text-sm text-muted" style={{ height }}>Ma&apos;lumot yo&apos;q</div>;
  const max = Math.max(...bars.map((b) => Math.max(b.value, b.target ?? 0))) * 1.08 || 1;
  const step = iw / bars.length;
  const bw = Math.max(3, Math.min(36, step - 2));
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const ticks = Array.from({ length: 5 }, (_, i) => (max * i) / 4);
  const every = Math.ceil(bars.length / Math.max(1, Math.floor(iw / 56)));
  const hasTarget = bars.some((b) => b.target != null);
  const hb = hover !== null ? bars[hover] : null;
  return (
    <div ref={ref} className="relative w-full select-none">
      <div className="mb-2 flex items-center gap-4 text-[12px] text-muted" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: SERIES }} />{valueLabel}</span>
        {hasTarget && <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-ink" />{targetLabel}</span>}
      </div>
      <svg width={width} height={height} role="img" aria-label={label} className="block">
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke={i === 0 ? "#d0d5dd" : "#eef0f3"} />
            <text x={pad.l - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-[#667085] text-[11px] tabular">{num(v, 0)}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = pad.l + i * step + (step - bw) / 2;
          const h = Math.max(0, pad.t + ih - y(b.value));
          const r = Math.min(4, bw / 2, h);
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={pad.l + i * step} y={pad.t} width={step} height={ih} fill="transparent" />
              <path d={`M${x},${pad.t + ih} V${pad.t + ih - h + r} Q${x},${pad.t + ih - h} ${x + r},${pad.t + ih - h} H${x + bw - r} Q${x + bw},${pad.t + ih - h} ${x + bw},${pad.t + ih - h + r} V${pad.t + ih} Z`}
                fill={SERIES} opacity={hover === null || hover === i ? 1 : 0.55} />
              {b.target != null && <line x1={x - 2} x2={x + bw + 2} y1={y(b.target)} y2={y(b.target)} stroke="#0f1728" strokeWidth={2} />}
              {i % every === 0 && <text x={x + bw / 2} y={height - 8} textAnchor="middle" className="fill-[#667085] text-[11px] tabular">{b.label}</text>}
            </g>
          );
        })}
      </svg>
      {hb && (
        <div className="pointer-events-none absolute top-8 card px-3 py-2 text-[12.5px] shadow-[var(--shadow-pop)]"
          style={{ left: Math.min(pad.l + hover! * step + step, width - 180) }}>
          <div className="text-muted">{hb.tooltip ?? hb.label}</div>
          <div className="font-semibold tabular text-ink">{valueLabel}: {num(hb.value, 1)} {unit}</div>
          {hb.target != null && <div className="tabular text-muted">{targetLabel}: {num(hb.target, 1)} {unit}</div>}
        </div>
      )}
    </div>
  );
}
