"use client";

import { ArrowRight, Factory, PlugZap, Send, TrendingDown, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { BarChart } from "@/components/charts/BarChart";
import {
  Badge, Card, CardBody, CardHeader, ErrorState, Grid, Input, Loading, Notice, Segmented, Stat, Table, type Column,
} from "@/components/ui";
import { qs } from "@/lib/api";
import { moneyShort, num, todayISO } from "@/lib/format";
import {
  type Balance, type Report, type ScadaCheck, KIND, dayRange, daysBetween, monthLabel, monthRange, periodLabel, validDate,
} from "./_components/lib";

type Preset = "today" | "yesterday" | "month" | "custom";

const PRESETS: { value: Preset; label: string }[] = [
  { value: "today", label: "Bugun" },
  { value: "yesterday", label: "Kecha" },
  { value: "month", label: "Shu oy" },
  { value: "custom", label: "Davr" },
];

function resolve(preset: Preset, from: string, to: string) {
  const today = todayISO();
  if (preset === "today") return { fromDate: today, toDate: today };
  if (preset === "yesterday") return { fromDate: todayISO(-1), toDate: todayISO(-1) };
  if (preset === "month") return { fromDate: `${today.slice(0, 7)}-01`, toDate: today };
  return { fromDate: from, toDate: to };
}

export default function EnergyBalancePage() {
  const [preset, setPreset] = useState<Preset>("today");
  const [from, setFrom] = useState(() => todayISO(-6));
  const [to, setTo] = useState(() => todayISO());
  const { fromDate, toDate } = resolve(preset, from, to);

  const invalid = !validDate(fromDate) || !validDate(toDate) ? "Sanani to'liq kiriting."
    : daysBetween(fromDate, toDate) < 0 ? "Boshlanish sanasi tugash sanasidan keyin bo'lmasligi kerak."
      : daysBetween(fromDate, toDate) > 366 ? "Davr 1 yildan oshmasligi kerak." : "";
  const range = invalid ? null : dayRange(fromDate, toDate);
  const month = fromDate.slice(0, 7);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <Segmented label="Davr" value={preset} onChange={setPreset} options={PRESETS} />
        {preset === "custom" && (
          <>
            <Input label="Boshlanish" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" />
            <Input label="Tugash" type="date" value={to} min={from} max={todayISO()} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </>
        )}
      </div>

      {invalid ? <Notice tone="warn">{invalid}</Notice> : range && (
        <>
          <BalanceBlock range={range} />
          <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-5">
            <div className="xl:col-span-3"><PlanFact month={month} /></div>
            <div className="xl:col-span-2"><ScadaCompare range={range} /></div>
          </div>
        </>
      )}
    </>
  );
}

function BalanceBlock({ range }: { range: { from: string; to: string } }) {
  const { data, error } = useSWR<Balance>("/energy/balance" + qs(range), { refreshInterval: 60000 });
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;
  const incomplete = data.by_meter.filter((m) => m.completeness_pct !== null && m.completeness_pct < 100);
  const negativeLoss = data.losses_mwh < 0;

  const columns: Column<Balance["by_meter"][number]>[] = [
    { key: "meter", header: "Hisoblagich", render: (r) => (
      <div className="min-w-0">
        <div className="font-medium text-ink">{r.meter}</div>
        <div className="text-[12px] text-muted truncate max-w-[260px]">{r.name}</div>
      </div>
    ) },
    { key: "kind", header: "Turi", render: (r) => <Badge tone={KIND[r.kind]?.tone ?? "neutral"}>{KIND[r.kind]?.label ?? r.kind}</Badge> },
    { key: "mwh", header: "MVt·soat", align: "right", render: (r) => <span className="font-medium text-ink">{num(r.mwh, 2)}</span> },
    { key: "comp", header: "To'liqlik", align: "right", render: (r) => r.completeness_pct === null ? <span className="text-faint">—</span> : (
      <Badge tone={r.completeness_pct >= 100 ? "ok" : r.completeness_pct < 90 ? "bad" : "warn"}>{num(r.completeness_pct, 1)}%</Badge>
    ) },
  ];

  return (
    <>
      <Grid cols={5}>
        <Stat label="Ishlab chiqarish" value={num(data.generation_mwh, 1)} unit="MVt·soat" icon={<Factory className="size-4" />}
          hint="Generator hisoblagichlari yig'indisi" />
        <Stat label="O'z ehtiyoji" value={num(data.aux_mwh, 1)} unit="MVt·soat" icon={<PlugZap className="size-4" />}
          hint={data.aux_pct !== null ? `Ishlab chiqarishning ${num(data.aux_pct, 2)}%` : "Ishlab chiqarish yo'q"} />
        <Stat label="Tarmoqqa uzatilgan" value={num(data.export_mwh, 1)} unit="MVt·soat" icon={<Send className="size-4" />}
          hint="110 kV liniyalar bo'yicha" />
        <Stat label="Yo'qotish" value={num(data.losses_mwh, 1)} unit="MVt·soat" icon={<TrendingDown className="size-4" />}
          tone={negativeLoss ? "bad" : "neutral"}
          hint={negativeLoss ? "Manfiy — hisoblagichlarni tekshiring" : data.losses_pct !== null ? `Ishlab chiqarishning ${num(data.losses_pct, 2)}%` : "—"} />
        <Stat label="Tushum (taxminiy)" value={moneyShort(data.revenue_uzs)} icon={<Wallet className="size-4" />}
          hint={`Uzatilgan × ${num(data.tariff_uzs_per_kwh, 0)} so'm/kVt·soat tarif`} />
      </Grid>

      <Card className="mt-6">
        <CardHeader title="Balans tarkibi"
          subtitle="Ishlab chiqarish − o'z ehtiyoji − tarmoqqa uzatilgan = yo'qotish · har bir hisoblagich bo'yicha"
          actions={<Link href="/energy/meters" className="flex items-center gap-1 text-[13px] font-medium text-brand hover:text-brand-ink">Hisoblagichlar <ArrowRight className="size-3.5" /></Link>} />
        {incomplete.length > 0 && (
          <div className="px-5 pb-3">
            <Notice tone="warn">
              {incomplete.length} ta hisoblagichda davr ma&apos;lumoti to&apos;liq emas ({incomplete.map((m) => m.meter).join(", ")}) — balans taxminiy.
              Aloqa tiklangan bo&apos;lsa, <Link href="/energy/meters" className="font-medium underline underline-offset-2">Hisoblagichlar</Link> sahifasida bo&apos;shliqlarni qayta yuklang.
            </Notice>
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] lg:divide-x divide-line border-t border-line">
          <div className="min-w-0">
            <Table columns={columns} rows={data.by_meter} rowKey={(r) => r.meter} dense empty="Hisoblagichlar yo'q" />
          </div>
          <div className="border-t border-line px-5 py-4 text-[13.5px] lg:border-t-0">
            <div className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted mb-2">Balans tenglamasi</div>
            <Line label="Ishlab chiqarish" value={data.generation_mwh} />
            <Line label="− O'z ehtiyoji" value={data.aux_mwh} muted />
            <Line label="− Tarmoqqa uzatilgan" value={data.export_mwh} muted />
            <div className="mt-2 border-t border-line pt-2">
              <Line label="= Yo'qotish" value={data.losses_mwh} strong tone={negativeLoss ? "bad" : undefined} />
            </div>
          </div>
        </div>
      </Card>
    </>
  );
}

function Line({ label, value, muted, strong, tone }: { label: string; value: number; muted?: boolean; strong?: boolean; tone?: "bad" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className={muted ? "text-muted" : "text-ink-2"}>{label}</span>
      <span className={`tabular ${strong ? "font-semibold" : "font-medium"} ${tone === "bad" ? "text-bad" : "text-ink"}`}>{num(value, 2)}</span>
    </div>
  );
}

function PlanFact({ month }: { month: string }) {
  const { data, error } = useSWR<Report>("/energy/report" + qs({ granularity: "day", ...monthRange(month) }));
  const rows = data?.rows ?? [];
  const fact = rows.reduce((s, r) => s + r.generation_mwh, 0);
  const planned = rows.filter((r) => r.plan_mwh !== null);
  const planToDate = planned.reduce((s, r) => s + (r.plan_mwh ?? 0), 0);
  const factPlanned = planned.reduce((s, r) => s + r.generation_mwh, 0);
  const pct = planToDate > 0 ? (factPlanned / planToDate) * 100 : null;
  return (
    <Card className="h-full">
      <CardHeader title={`Reja-fakt · ${monthLabel(month)}`} subtitle="Kunlik ishlab chiqarish (ustun) va reja (chiziq), MVt·soat"
        actions={pct !== null ? <Badge tone={pct >= 100 ? "ok" : pct >= 95 ? "warn" : "bad"}>Bajarilish {num(pct, 1)}%</Badge> : undefined} />
      <CardBody>
        {error ? <ErrorState error={error} /> : !data ? <Loading /> : (
          <>
            <BarChart label={`${monthLabel(month)} kunlik reja-fakt`} unit="MVt·soat"
              bars={rows.map((r) => ({ label: periodLabel(r.period, "day", true), value: r.generation_mwh, target: r.plan_mwh,
                tooltip: periodLabel(r.period, "day") }))} />
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-muted">
              <span>Oy boshidan fakt: <b className="font-semibold text-ink tabular">{num(fact, 0)}</b> MVt·soat</span>
              <span>Reja (shu kunlar): <b className="font-semibold text-ink tabular">{planToDate ? num(planToDate, 0) : "—"}</b> MVt·soat</span>
              {!planned.length && rows.length > 0 && (
                <Link href="/energy/reports#reja" className="font-medium text-brand hover:text-brand-ink">Oy rejasini kiritish</Link>
              )}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function ScadaCompare({ range }: { range: { from: string; to: string } }) {
  const { data, error } = useSWR<ScadaCheck[]>("/energy/scada-check" + qs(range));
  const bad = data?.filter((r) => r.suspicious) ?? [];
  const columns: Column<ScadaCheck>[] = [
    { key: "m", header: "Agregat", render: (r) => <><div className="font-medium text-ink">{r.unit}</div><div className="text-[12px] text-muted">{r.meter}</div></> },
    { key: "meter", header: "Hisoblagich", align: "right", render: (r) => num(r.meter_mwh, 1) },
    { key: "scada", header: "SCADA", align: "right", render: (r) => num(r.scada_mwh, 1) },
    { key: "dev", header: "Farq", align: "right", render: (r) => r.deviation_pct === null ? "—" : (
      <span className={r.suspicious ? "font-semibold text-bad" : "text-ink"}>{r.deviation_pct > 0 ? "+" : ""}{num(r.deviation_pct, 2)}%</span>
    ) },
    { key: "st", header: "Holat", align: "right", render: (r) => r.deviation_pct === null
      ? <Badge tone="idle">Yetarli emas</Badge>
      : r.suspicious ? <Badge tone="bad" dot>Shubhali</Badge> : <Badge tone="ok" dot>Mos</Badge> },
  ];
  return (
    <Card className="h-full">
      <CardHeader title="SCADA bilan solishtirish" subtitle="Generator hisoblagichi va SCADA quvvat integrali, MVt·soat" />
      <div className="px-5 pb-3 text-[13px] leading-5 text-muted">
        Ikki mustaqil o&apos;lchov solishtiriladi: farq ±2% dan oshsa, hisoblagich yoki o&apos;lchov kanali nosozligi ehtimoli bor —
        tizim ogohlantirish markaziga signal yuboradi.
      </div>
      <div className="border-t border-line">
        <Table columns={columns} rows={data} error={error} rowKey={(r) => r.meter} dense empty="Generator hisoblagichlari yo'q" />
      </div>
      {bad.length > 0 && (
        <div className="px-5 py-3 border-t border-line">
          <Notice tone="bad">{bad.map((r) => r.meter).join(", ")}: farq chegaradan katta. Hisoblagich va tok/kuchlanish transformatorlari zanjirini tekshiring.</Notice>
        </div>
      )}
    </Card>
  );
}
