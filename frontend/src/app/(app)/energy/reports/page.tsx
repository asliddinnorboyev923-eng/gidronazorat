"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { BarChart } from "@/components/charts/BarChart";
import { Button, Card, CardBody, CardHeader, Input, Notice, Segmented, Table, type Column } from "@/components/ui";
import { download, qs } from "@/lib/api";
import { num, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { PlanEditor } from "../_components/PlanEditor";
import { type Granularity, type Report, type ReportRow, dayRange, daysBetween, deviationTone, periodLabel, validDate } from "../_components/lib";

const GRAN: { value: Granularity; label: string }[] = [
  { value: "hour", label: "Soatlik" },
  { value: "day", label: "Kunlik" },
  { value: "month", label: "Oylik" },
  { value: "year", label: "Yillik" },
];

/** Granulyarlikka mos standart davr. */
function defaults(g: Granularity): { from: string; to: string } {
  const today = todayISO();
  if (g === "hour") return { from: today, to: today };
  if (g === "day") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (g === "month") return { from: `${today.slice(0, 4)}-01-01`, to: today };
  return { from: `${Number(today.slice(0, 4)) - 2}-01-01`, to: today };
}

const MAX_DAYS: Record<Granularity, number> = { hour: 31, day: 366, month: 366 * 3, year: 366 * 3 };

export default function ReportsPage() {
  const [g, setG] = useState<Granularity>("day");
  const [{ from, to }, setRange] = useState(() => defaults("day"));
  const { run, busy } = useAction();

  const span = validDate(from) && validDate(to) ? daysBetween(from, to) : NaN;
  const invalid = Number.isNaN(span) ? "Sanani to'liq kiriting."
    : span < 0 ? "Boshlanish sanasi tugash sanasidan keyin bo'lmasligi kerak."
      : span >= MAX_DAYS[g] ? (g === "hour" ? "Soatlik hisobot uchun davr 31 kundan oshmasligi kerak." : "Davr 3 yildan oshmasligi kerak.") : "";
  const params = invalid ? null : { granularity: g, ...dayRange(from, to) };
  const { data, error, isLoading } = useSWR<Report>(params ? "/energy/report" + qs(params) : null);
  const rows = data?.rows;

  const tot = (rows ?? []).reduce((a, r) => ({
    gen: a.gen + r.generation_mwh, aux: a.aux + r.aux_mwh, exp: a.exp + r.export_mwh, loss: a.loss + r.losses_mwh,
    plan: a.plan + (r.plan_mwh ?? 0), genPlanned: a.genPlanned + (r.plan_mwh !== null ? r.generation_mwh : 0),
  }), { gen: 0, aux: 0, exp: 0, loss: 0, plan: 0, genPlanned: 0 });
  const totalDev = tot.plan > 0 ? ((tot.genPlanned - tot.plan) / tot.plan) * 100 : null;

  const columns: Column<ReportRow>[] = [
    { key: "p", header: "Davr", render: (r) => <span className="tabular font-medium text-ink">{periodLabel(r.period, g)}</span> },
    { key: "g", header: "Ishlab chiqarish", align: "right", render: (r) => <span className="font-medium text-ink">{num(r.generation_mwh, 2)}</span> },
    { key: "a", header: "O'z ehtiyoji", align: "right", render: (r) => num(r.aux_mwh, 2) },
    { key: "e", header: "Uzatilgan", align: "right", render: (r) => num(r.export_mwh, 2) },
    { key: "l", header: "Yo'qotish", align: "right", render: (r) => <span className={r.losses_mwh < 0 ? "text-bad" : ""}>{num(r.losses_mwh, 2)}</span> },
    { key: "pl", header: "Reja", align: "right", render: (r) => r.plan_mwh === null ? <span className="text-faint">—</span> : num(r.plan_mwh, 2) },
    { key: "d", header: "Og'ish", align: "right", render: (r) => <Deviation v={r.deviation_pct} /> },
  ];

  return (
    <>
      <Card>
        <CardHeader title="Ishlab chiqarish hisoboti" subtitle="Reja-fakt va balans tarkibi, MVt·soat"
          actions={
            <Button size="sm" icon={<Download className="size-4" />} disabled={!params} loading={busy === "csv"}
              onClick={() => params && run("csv", () => download("/energy/report" + qs({ ...params, export: "csv" }), "askuye.csv"))}>
              CSV yuklab olish
            </Button>
          } />
        <CardBody className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <Segmented label="Granulyarlik" value={g} options={GRAN} onChange={(v) => { setG(v); setRange(defaults(v)); }} />
          <Input label="Boshlanish" type="date" value={from} max={to} onChange={(e) => setRange({ from: e.target.value, to })} className="w-40" />
          <Input label="Tugash" type="date" value={to} min={from} max={todayISO()} onChange={(e) => setRange({ from, to: e.target.value })} className="w-40" />
        </CardBody>

        {invalid ? <div className="px-5 pb-5"><Notice tone="warn">{invalid}</Notice></div> : (
          <>
            {rows && rows.length > 0 && (
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line px-5 py-4 md:grid-cols-5">
                <Mini label="Ishlab chiqarish" value={num(tot.gen, 1)} />
                <Mini label="Reja" value={tot.plan > 0 ? num(tot.plan, 1) : "—"} />
                <Mini label="Reja bajarilishi" value={totalDev === null ? "—" : `${num(100 + totalDev, 1)}%`} tone={deviationTone(totalDev)} />
                <Mini label="Tarmoqqa uzatilgan" value={num(tot.exp, 1)} />
                <Mini label="Yo'qotish" value={tot.gen > 0 ? `${num(tot.loss, 1)} · ${num((tot.loss / tot.gen) * 100, 2)}%` : num(tot.loss, 1)}
                  tone={tot.loss < 0 ? "bad" : undefined} />
              </div>
            )}
            {rows && rows.length > 0 && (
              <div className="border-t border-line px-5 py-4">
                <BarChart label="Ishlab chiqarish va reja" unit="MVt·soat" valueLabel="Ishlab chiqarish"
                  bars={rows.map((r) => ({ label: periodLabel(r.period, g, true), value: r.generation_mwh, target: r.plan_mwh, tooltip: periodLabel(r.period, g) }))} />
              </div>
            )}
            <div className="border-t border-line max-h-[560px] overflow-y-auto">
              <Table columns={columns} rows={rows} error={error} loading={isLoading || !data} rowKey={(r) => r.period} dense
                empty="Tanlangan davr uchun hisoblagich ma'lumoti yo'q" />
            </div>
          </>
        )}
      </Card>

      <PlanEditor />
    </>
  );
}

function Deviation({ v }: { v: number | null }) {
  if (v === null) return <span className="text-faint">—</span>;
  const t = deviationTone(v);
  return <span className={`font-medium ${t === "ok" ? "text-ok" : t === "bad" ? "text-bad" : "text-warn"}`}>{v > 0 ? "+" : ""}{num(v, 1)}%</span>;
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "bad" }) {
  const c = tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : "text-ink";
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-muted">{label}</div>
      <div className={`mt-0.5 text-[17px] font-semibold tabular ${c}`}>{value}</div>
    </div>
  );
}
