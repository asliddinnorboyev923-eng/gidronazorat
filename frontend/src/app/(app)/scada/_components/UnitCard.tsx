import Link from "next/link";
import { Badge } from "@/components/ui";
import { num } from "@/lib/format";
import { PARAM_STATE, UNIT_STATE } from "@/lib/labels";
import { PARAM_STATE_LABEL, UNIT_PARAMS, type PVal, type UnitOv } from "./types";

const toneText = { warn: "text-warn", bad: "text-bad" } as const;

export function ParamValue({ p, decimals }: { p: PVal | null | undefined; decimals?: number }) {
  if (!p) return <span className="text-muted">—</span>;
  const tone = PARAM_STATE[p.state] ?? "neutral";
  const alert = tone === "warn" || tone === "bad";
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className={`tabular font-medium ${alert ? toneText[tone] : "text-ink"}`}>{num(p.value, decimals ?? p.decimals)}</span>
      <span className="text-[12px] text-muted">{p.uom}</span>
      {alert && <Badge tone={tone} className="self-center !px-1.5 !py-0 text-[11px]">{PARAM_STATE_LABEL[p.state]}</Badge>}
    </span>
  );
}

/** Agregat kartochkasi: holat, yuklama va asosiy parametrlar (faqat ogohl./avariyada rangli). */
export function UnitCard({ u }: { u: UnitOv }) {
  const st = UNIT_STATE[u.state] ?? UNIT_STATE.no_data;
  const power = u.values.power_mw;
  const load = power?.value != null && u.rated_mw ? Math.max(0, Math.min(100, (power.value / u.rated_mw) * 100)) : 0;
  return (
    <Link href={`/scada/units/${u.id}`}
      className="card block p-5 transition-colors hover:border-line-strong focus-visible:border-brand">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-ink">{u.code}</div>
          <div className="truncate text-[12px] text-muted">{u.name}</div>
        </div>
        <Badge tone={st.tone} dot>{st.label}</Badge>
      </div>
      <div className="mt-4 flex items-baseline gap-1">
        <span className="text-[26px] leading-8 font-semibold tracking-tight tabular">{num(power?.value, 1)}</span>
        <span className="text-sm text-muted">/ {num(u.rated_mw, 0)} MVt</span>
        {power && (PARAM_STATE[power.state] === "warn" || PARAM_STATE[power.state] === "bad") && (
          <Badge tone={PARAM_STATE[power.state]} className="ml-1 self-center">{PARAM_STATE_LABEL[power.state]}</Badge>
        )}
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-subtle" role="meter" aria-valuenow={Math.round(load)} aria-valuemin={0}
        aria-valuemax={100} aria-label={`${u.code} yuklamasi`}>
        <div className="h-full rounded-full bg-[#257de0]" style={{ width: `${load}%` }} />
      </div>
      <dl className="mt-4 divide-y divide-line text-[13.5px]">
        {UNIT_PARAMS.filter((x) => x.code !== "power_mw").map((x) => (
          <div key={x.code} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-muted">{x.short}</dt>
            <dd className="text-right"><ParamValue p={u.values[x.code]} /></dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-muted">Ishlagan soat</dt>
          <dd className="tabular font-medium text-ink">{num(u.operating_hours, 0)} soat</dd>
        </div>
      </dl>
    </Link>
  );
}
