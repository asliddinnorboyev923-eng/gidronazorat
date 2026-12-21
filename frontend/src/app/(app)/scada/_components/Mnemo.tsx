"use client";

import { useRouter } from "next/navigation";
import { num } from "@/lib/format";
import { UNIT_STATE } from "@/lib/labels";
import { TONE_HEX, type Overview } from "./types";

const WATER = "#257de0";
const WATER_SOFT = "#dceafb";
const CONCRETE = "#d0d5dd";
const INK = "#0f1728";
const MUTED = "#667085";

/**
 * Mnemosxema: yuqori byef → to'g'on → quvurlar → gidroagregatlar → pastki byef,
 * generator shinasi → transformator → 110 kV liniyalar. Agregat rangi holatga bog'liq va doim matn yorlig'i bilan.
 */
export function Mnemo({ ov }: { ov: Overview }) {
  const router = useRouter();
  const h = ov.hydro;
  const W = 1000;
  const units = ov.units;
  const n = Math.max(units.length, 1);
  const x0 = 90, x1 = 650;
  const slot = (x1 - x0) / n;
  const cx = (i: number) => x0 + slot * i + slot / 2;
  const bw = Math.min(170, slot - 34);
  const uy = 168, uh = 104;
  const busY = uy + 56;
  const exporting = ov.total_power_mw > 0.5 && !ov.stale;
  const lineColor = exporting ? INK : CONCRETE;
  const fmt = (code: string) => {
    const p = h[code];
    return p && p.value != null ? `${num(p.value, p.decimals)} ${p.uom}` : "—";
  };

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} 400`} className="block w-full min-w-[760px]" role="img"
        aria-label={`Stansiya mnemosxemasi. Yuqori byef ${fmt("upper_level")}, pastki byef ${fmt("lower_level")}, napor ${fmt("head")}, suv sarfi ${fmt("flow")}.`}>
        <defs>
          <pattern id="mn-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#eef0f3" />
            <line x1="0" y1="0" x2="0" y2="8" stroke={CONCRETE} strokeWidth="2" />
          </pattern>
          <marker id="mn-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill={lineColor} />
          </marker>
          <marker id="mn-dim" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={MUTED} />
          </marker>
        </defs>

        {/* Yuqori byef */}
        <rect x={x0 - 30} y={18} width={x1 - x0 + 60} height={66} rx={10} fill={WATER_SOFT} />
        <path d={`M${x0 - 20},34 q 14,-6 28,0 t 28,0 t 28,0`} fill="none" stroke={WATER} strokeOpacity={0.45} strokeWidth={1.5} />
        <text x={x0 - 14} y={58} className="text-[13px] font-semibold" fill={INK}>Yuqori byef (suv ombori)</text>
        <text x={x1 + 18} y={58} textAnchor="end" className="text-[15px] font-semibold tabular" fill={WATER}>{fmt("upper_level")}</text>

        {/* To'g'on */}
        <rect x={x0 - 30} y={84} width={x1 - x0 + 60} height={30} fill="url(#mn-hatch)" stroke={CONCRETE} />
        <text x={x0 - 14} y={103} className="text-[11.5px] font-medium" fill={MUTED}>TO&apos;G&apos;ON</text>
        <text x={x1 + 18} y={103} textAnchor="end" className="text-[11.5px] tabular" fill={MUTED}>Suv sarfi Q = {fmt("flow")}</text>

        {/* Generator shinasi (agregatlar ortida) */}
        <line x1={cx(0)} x2={720} y1={busY} y2={busY} stroke={lineColor} strokeWidth={2.5} />

        {/* Pastki byef */}
        <rect x={x0 - 30} y={322} width={x1 - x0 + 60} height={58} rx={10} fill={WATER_SOFT} />
        <path d={`M${x1 - 70},342 q 14,-6 28,0 t 28,0 t 28,0`} fill="none" stroke={WATER} strokeOpacity={0.45} strokeWidth={1.5} />
        <text x={x0 - 14} y={356} className="text-[13px] font-semibold" fill={INK}>Pastki byef</text>
        <text x={x0 - 14} y={372} className="text-[15px] font-semibold tabular" fill={WATER}>{fmt("lower_level")}</text>

        {/* Napor o'lchami */}
        <line x1={36} x2={36} y1={30} y2={368} stroke={MUTED} strokeWidth={1} markerStart="url(#mn-dim)" markerEnd="url(#mn-dim)" />
        <text x={28} y={200} transform="rotate(-90 28 200)" textAnchor="middle" className="text-[12px] font-medium tabular" fill={INK}>
          Napor H = {fmt("head")}
        </text>

        {units.map((u, i) => {
          const st = UNIT_STATE[u.state] ?? UNIT_STATE.no_data;
          const c = TONE_HEX[st.tone];
          const p = u.values.power_mw;
          const x = cx(i) - bw / 2;
          const flowing = u.state !== "stopped" && u.state !== "no_data";
          return (
            <g key={u.id}>
              {/* Bosimli quvur va so'rish quvuri */}
              <line x1={cx(i)} x2={cx(i)} y1={114} y2={uy} stroke={flowing ? WATER : CONCRETE} strokeWidth={6} strokeLinecap="round" />
              <line x1={cx(i)} x2={cx(i)} y1={uy + uh} y2={322} stroke={flowing ? WATER : CONCRETE} strokeWidth={6} strokeLinecap="round" />
              <a href={`/scada/units/${u.id}`} aria-label={`${u.code}: ${st.label}, ${num(p?.value, 1)} MVt — batafsil`}
                onClick={(e) => { e.preventDefault(); router.push(`/scada/units/${u.id}`); }}>
                <g className="cursor-pointer">
                  <rect x={x} y={uy} width={bw} height={uh} rx={12} fill={c.fill} stroke={c.stroke} strokeWidth={u.state === "alarm" ? 2.5 : 1.5} />
                  <text x={x + 14} y={uy + 24} className="text-[15px] font-semibold" fill={INK}>{u.code}</text>
                  <circle cx={x + bw - 16} cy={uy + 19} r={5} fill={c.stroke} />
                  <text x={x + 14} y={uy + 43} className="text-[12px] font-medium" fill={c.stroke}>{st.label}</text>
                  <text x={x + 14} y={uy + 76} className="text-[22px] font-semibold tabular" fill={INK}>{num(p?.value, 1)}</text>
                  <text x={x + 14} y={uy + 93} className="text-[11.5px] tabular" fill={MUTED}>/ {num(u.rated_mw, 0)} MVt · {u.load_pct != null ? `${num(u.load_pct, 0)}%` : "—"}</text>
                </g>
              </a>
            </g>
          );
        })}

        {/* Uzatish: o'chirgich → transformator → 110 kV shina → liniyalar */}
        <rect x={712} y={busY - 9} width={18} height={18} rx={2} fill={exporting ? INK : "white"} stroke={lineColor} strokeWidth={2} />
        <line x1={730} x2={752} y1={busY} y2={busY} stroke={lineColor} strokeWidth={2.5} />
        <circle cx={766} cy={busY} r={14} fill="white" stroke={lineColor} strokeWidth={2} />
        <circle cx={784} cy={busY} r={14} fill="none" stroke={lineColor} strokeWidth={2} />
        <text x={775} y={busY + 34} textAnchor="middle" className="text-[11px] tabular" fill={MUTED}>10/110 kV</text>
        <line x1={798} x2={830} y1={busY} y2={busY} stroke={lineColor} strokeWidth={2.5} />
        <line x1={830} x2={830} y1={busY - 60} y2={busY + 60} stroke={lineColor} strokeWidth={4} strokeLinecap="round" />
        <text x={830} y={busY - 70} textAnchor="middle" className="text-[11.5px] font-medium" fill={MUTED}>110 kV shina</text>
        {[-40, 40].map((dy, k) => (
          <g key={dy}>
            <line x1={830} x2={968} y1={busY + dy} y2={busY + dy} stroke={lineColor} strokeWidth={2} markerEnd="url(#mn-arrow)" />
            <text x={968} y={busY + dy - 8} textAnchor="end" className="text-[12px] font-medium" fill={INK}>VL-110 kV №{k + 1}</text>
          </g>
        ))}
        <text x={899} y={busY + 4} textAnchor="middle" className="text-[12px] font-semibold tabular" fill={exporting ? INK : MUTED}>
          {exporting ? `${num(ov.total_power_mw, 1)} MVt` : "Uzatish yo'q"}
        </text>
      </svg>
    </div>
  );
}
