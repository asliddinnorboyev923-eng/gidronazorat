"use client";

import { BrainCircuit, TrendingDown, TrendingUp, Minus } from "lucide-react";
import useSWR from "swr";
import { Badge, Card, CardBody, CardHeader, ErrorState, Loading } from "@/components/ui";
import { ago, num } from "@/lib/format";
import { RISK } from "@/lib/labels";

type TrendRow = {
  parameter: string; name: string; uom: string; current: number | null; slope_per_hour: number | null;
  eta_warning_hours: number | null; eta_alarm_hours: number | null; r2: number | null; zscore: number | null;
  direction: "rising" | "falling" | "stable"; window?: "long" | "short";
};

type Diagnosis = {
  unit: string; risk: string; probable_cause: string | null; evidence: string | null; suggested_part: string | null;
  recommendation: string; inspect_within_hours: number | null; confidence: number | null; trends: TrendRow[];
  window_hours: { long: number; short: number }; method: string; generated_at: string;
};

const DIR = {
  rising: { label: "O'smoqda", icon: TrendingUp },
  falling: { label: "Pasaymoqda", icon: TrendingDown },
  stable: { label: "Barqaror", icon: Minus },
};

function eta(h: number | null) {
  if (h == null) return "—";
  if (h <= 0) return "chegarada";
  if (h < 48) return `~${num(h, 1)} soat`;
  return `~${num(h / 24, 1)} kun`;
}

/** AI tahlil: trend, chegaraga yetish vaqti, ehtimoliy sabab va tavsiya. */
export function DiagnosisCard({ unitId }: { unitId: number }) {
  const { data: d, error } = useSWR<Diagnosis>(`/scada/units/${unitId}/diagnosis`, { refreshInterval: 60000 });
  const r = d ? RISK[d.risk] ?? RISK.unknown : null;
  return (
    <Card>
      <CardHeader
        title={<span className="flex items-center gap-2"><BrainCircuit className="size-4 text-brand" aria-hidden />AI nosozlik tahlili</span>}
        subtitle={d ? `Oxirgi ${d.window_hours.long} soat trendi · yangilandi ${ago(d.generated_at)}` : "Tebranish va harorat trendlari bo'yicha"}
        actions={r && <Badge tone={r.tone} dot>{r.label}</Badge>} />
      <CardBody>
        {error && !d ? <ErrorState error={error} /> : !d ? <Loading /> : (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl bg-subtle/70 px-4 py-3">
              <div className="text-[12.5px] text-muted">Ehtimoliy sabab</div>
              <div className="mt-0.5 text-[15px] font-semibold text-ink">{d.probable_cause ?? "Aniqlanmadi — parametrlar me'yorda"}</div>
              {d.evidence && <div className="mt-1 text-[13px] text-ink-2">Asos: {d.evidence}</div>}
              <div className="mt-2 text-[13.5px] text-ink">{d.recommendation}</div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-muted">
                {d.inspect_within_hours != null && <span>Ko&apos;rik muddati: <b className="text-bad">{d.inspect_within_hours} soat ichida</b></span>}
                {d.suggested_part && <span>Tekshiriladigan qism: <b className="text-ink-2">{d.suggested_part}</b></span>}
                <span>Ishonch: <b className="text-ink-2 tabular">{d.confidence != null ? `${Math.round(d.confidence * 100)}%` : "—"}</b></span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-line text-[12px] text-muted">
                    <th scope="col" className="py-2 pr-3 text-left font-medium">Parametr</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Joriy</th>
                    <th scope="col" className="px-3 py-2 text-left font-medium">Yo&apos;nalish</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Soatiga</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Ogohl. gacha</th>
                    <th scope="col" className="pl-3 py-2 text-right font-medium">Avariyagacha</th>
                  </tr>
                </thead>
                <tbody>
                  {d.trends.map((t) => {
                    const dir = DIR[t.direction] ?? DIR.stable;
                    const Icon = dir.icon;
                    const soonAlarm = t.eta_alarm_hours != null && t.eta_alarm_hours <= 48;
                    const soonWarn = t.eta_warning_hours != null && t.eta_warning_hours <= 72;
                    return (
                      <tr key={t.parameter} className="border-b border-line last:border-0">
                        <td className="py-2 pr-3 text-ink">{t.name}{t.window === "short" && <span className="ml-1.5 text-[11.5px] text-warn">(keskin o&apos;zgarish)</span>}</td>
                        <td className="px-3 py-2 text-right tabular text-ink">{num(t.current, 2)} <span className="text-muted">{t.uom}</span></td>
                        <td className="px-3 py-2"><span className="inline-flex items-center gap-1 text-ink-2"><Icon className="size-3.5" aria-hidden />{dir.label}</span></td>
                        <td className="px-3 py-2 text-right tabular text-ink-2">{t.slope_per_hour != null ? `${t.slope_per_hour > 0 ? "+" : ""}${num(t.slope_per_hour, 3)}` : "—"}</td>
                        <td className={`px-3 py-2 text-right tabular ${soonWarn ? "font-medium text-warn" : "text-ink-2"}`}>{eta(t.eta_warning_hours)}</td>
                        <td className={`pl-3 py-2 text-right tabular ${soonAlarm ? "font-semibold text-bad" : "text-ink-2"}`}>{eta(t.eta_alarm_hours)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[12px] text-muted">
              Usul: {d.method}. Natija ochiq hisob-kitobga asoslangan va dispetcher qarorini almashtirmaydi.
            </p>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
