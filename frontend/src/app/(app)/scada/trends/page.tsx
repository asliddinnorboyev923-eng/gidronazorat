"use client";

import { BrainCircuit } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import useSWR from "swr";
import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { Badge, Card, CardBody, CardHeader, ErrorState, Input, KV, Loading, Segmented, Select } from "@/components/ui";
import { qs, type Paged } from "@/lib/api";
import { dateOnly, isoToLocalInput, localInputToISO, num } from "@/lib/format";
import { PARAM_STATE } from "@/lib/labels";
import { useRange } from "../_components/hooks";
import { PARAM_STATE_LABEL, thresholdsOf, type Parameter, type PeriodKey, type TrendResp } from "../_components/types";

type Forecast = {
  date: string; total_mwh: number; band_mwh: number; method: string;
  hourly: { hour: number; mw: number; spread: number }[];
  units: { unit: string; mwh: number; excluded: boolean }[];
};

type Mode = PeriodKey | "custom";

export default function TrendsPage() {
  return <Suspense fallback={<Loading />}><Trends /></Suspense>;
}

function Trends() {
  const sp = useSearchParams();
  const { data: params, error } = useSWR<Paged<Parameter>>("/scada/parameters" + qs({ page_size: 200 }));
  const all = useMemo(() => params?.results ?? [], [params]);
  const preset = Number(sp.get("parameter")) || null;

  const [unit, setUnit] = useState<string | null>(null);
  const [paramId, setParamId] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>("24h");
  const [custom, setCustom] = useState(() => ({
    from: isoToLocalInput(new Date(Date.now() - 48 * 3600 * 1000)), to: isoToLocalInput(new Date()),
  }));
  const rolling = useRange(mode === "custom" ? "24h" : mode);

  const units = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of all) m.set(p.unit == null ? "station" : String(p.unit), p.unit == null ? "GES (stansiya)" : p.unit_code);
    return [...m.entries()].map(([value, label]) => ({ value, label }));
  }, [all]);

  const presetParam = preset ? all.find((p) => p.id === preset) : undefined;
  const unitKey = unit ?? (presetParam ? (presetParam.unit == null ? "station" : String(presetParam.unit)) : units[0]?.value ?? null);
  const unitParams = all.filter((p) => (unitKey === "station" ? p.unit == null : String(p.unit) === unitKey));
  const selected = unitParams.find((p) => p.id === paramId)
    ?? (paramId == null && presetParam && unitParams.includes(presetParam) ? presetParam : unitParams[0]);

  const range = mode === "custom"
    ? { from: localInputToISO(custom.from), to: localInputToISO(custom.to) }
    : rolling;
  const badRange = mode === "custom" && (!custom.from || !custom.to || custom.from >= custom.to);

  const { data: trend, error: trendErr } = useSWR<TrendResp>(
    selected && !badRange ? "/scada/trends" + qs({ parameter: selected.id, from: range.from, to: range.to, points: 300 }) : null,
    { refreshInterval: mode === "1h" ? 15000 : mode === "custom" ? 0 : 60000 });
  const { data: fc, error: fcErr } = useSWR<Forecast>("/scada/forecast", { refreshInterval: 300000 });

  if (error && !params) return <ErrorState error={error} />;
  if (!params) return <Loading />;

  const points = (trend?.points ?? []).map((p) => ({ t: p.t, v: p.avg, min: p.min, max: p.max }));
  const stTone = selected ? PARAM_STATE[selected.last_state] ?? "neutral" : "neutral";

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardBody className="flex flex-col gap-4 pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[180px_minmax(0,1fr)_auto] lg:items-end">
            <Select label="Ob'ekt" value={unitKey ?? ""} options={units}
              onChange={(e) => { setUnit(e.target.value); setParamId(null); }} />
            <Select label="Parametr" value={selected?.id ?? ""} options={unitParams.map((p) => ({ value: p.id, label: `${p.name}, ${p.uom}` }))}
              onChange={(e) => setParamId(Number(e.target.value))} />
            <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-1">
              <span className="text-[13px] font-medium text-ink-2">Davr</span>
              <Segmented label="Davr" value={mode} onChange={setMode} options={[
                { value: "1h", label: "1 s" }, { value: "24h", label: "24 s" }, { value: "7d", label: "7 k" },
                { value: "30d", label: "30 k" }, { value: "custom", label: "Oraliq" },
              ]} />
            </div>
          </div>
          {mode === "custom" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
              <Input label="Boshlanishi" type="datetime-local" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
              <Input label="Tugashi" type="datetime-local" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
                error={badRange ? "Tugash vaqti boshlanishidan keyin bo'lsin." : undefined} />
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={selected ? `${selected.unit_code} · ${selected.name}` : "Trend"}
          subtitle={selected ? <>Joriy: <b className="tabular text-ink">{num(selected.last_value, selected.decimals)} {selected.uom}</b>
            {" "}· chiziq — o&apos;rtacha, soha — min/maks, uzuq chiziq — chegaralar</> : undefined}
          actions={selected && <Badge tone={stTone}>{PARAM_STATE_LABEL[selected.last_state] ?? selected.last_state}</Badge>} />
        <CardBody>
          {badRange ? <p className="py-12 text-center text-sm text-muted">Davrni to&apos;g&apos;ri tanlang.</p>
            : trendErr && !trend ? <ErrorState error={trendErr} />
              : !trend ? <Loading /> : (
                <LineChart points={points} height={320} unit={trend.parameter.uom} decimals={trend.parameter.decimals}
                  thresholds={thresholdsOf(trend.parameter)} label={`${trend.parameter.unit_code} ${trend.parameter.name} trendi`} />
              )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={<span className="flex items-center gap-2"><BrainCircuit className="size-4 text-brand" aria-hidden />Ertangi ishlab chiqarish prognozi</span>}
          subtitle={fc ? `${dateOnly(fc.date)} · soatlik o'rtacha quvvat, MVt` : "AI prognoz"} />
        <CardBody>
          {fcErr && !fc ? <ErrorState error={fcErr} /> : !fc ? <Loading /> : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
              <BarChart label="Ertangi soatlik quvvat prognozi" unit="MVt" valueLabel="Prognoz" height={220}
                bars={fc.hourly.map((h) => ({
                  label: String(h.hour).padStart(2, "0"), value: h.mw,
                  tooltip: `${String(h.hour).padStart(2, "0")}:00–${String((h.hour + 1) % 24).padStart(2, "0")}:00 · ± ${num(h.spread, 1)} MVt`,
                }))} />
              <div>
                <div className="text-[12.5px] text-muted">Jami (sutka)</div>
                <div className="mt-0.5 flex items-baseline gap-1.5">
                  <span className="text-[26px] font-semibold tracking-tight tabular">{num(fc.total_mwh, 0)}</span>
                  <span className="text-sm text-muted">± {num(fc.band_mwh, 0)} MVt·soat</span>
                </div>
                <div className="mt-3 divide-y divide-line">
                  {fc.units.map((u) => (
                    <KV key={u.unit} label={u.unit} value={u.excluded ? <Badge tone="idle">Ta&apos;mirda — hisobga olinmagan</Badge> : `${num(u.mwh, 0)} MVt·soat`} />
                  ))}
                </div>
                <p className="mt-3 text-[12px] leading-5 text-muted">Usul: {fc.method}</p>
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
