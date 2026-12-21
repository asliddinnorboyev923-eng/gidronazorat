"use client";

import { CalendarCheck2, Coins, Printer, Wrench, Zap } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Button, Card, CardBody, CardHeader, type Column, Empty, ErrorState, Grid, Loading, Stat, Table } from "@/components/ui";
import { qs } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dateOnly, money, num, todayISO } from "@/lib/format";

type CostRow = { equipment: string; name: string; parts_cost: number; labor_cost: number; labor_hours: number; energy_loss_uzs: number; total: number; isTotal?: boolean };
type Report = { from: string; to: string; costs: CostRow[]; ppr_compliance: { planned: number; on_time: number; pct: number | null } };
type Availability = { units: { unit: string; available_pct: number | null; running_hours: number; stopped_hours: number }[] };

/** YYYY-MM-DD + 1 kun (davr oxiri kiritilgan kunni ham qamrashi uchun). */
function nextDay(d: string) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

const PRESETS = [{ days: 30, label: "30 kun" }, { days: 90, label: "90 kun" }, { days: 365, label: "1 yil" }];

export default function ReportsPage() {
  const can = useCan();
  const [from, setFrom] = useState(todayISO(-90));
  const [to, setTo] = useState(todayISO());
  const validRange = !!from && !!to && from <= to;
  const params = qs({ from, to: to ? nextDay(to) : "" });
  const { data, error } = useSWR<Report>(validRange ? `/maintenance/reports${params}` : null);
  const { data: av, error: avErr } = useSWR<Availability>(validRange && can("scada") ? `/scada/availability${params}` : null);

  const rows = data?.costs ?? [];
  const sum = rows.reduce((a, r) => ({
    parts_cost: a.parts_cost + r.parts_cost, labor_cost: a.labor_cost + r.labor_cost, labor_hours: a.labor_hours + r.labor_hours,
    energy_loss_uzs: a.energy_loss_uzs + r.energy_loss_uzs, total: a.total + r.total,
  }), { parts_cost: 0, labor_cost: 0, labor_hours: 0, energy_loss_uzs: 0, total: 0 });
  const tableRows: CostRow[] | undefined = data ? (rows.length ? [...rows, { equipment: "Jami", name: "", ...sum, isTotal: true }] : []) : undefined;

  const columns: Column<CostRow>[] = [
    { key: "eq", header: "Uskuna", render: (r) => r.isTotal ? <span className="font-semibold text-ink">Jami</span> : (
      <div className="min-w-[200px]"><span className="font-semibold text-ink">{r.equipment}</span> <span className="text-muted">{r.name}</span></div>
    ) },
    { key: "parts", header: "Qismlar", align: "right", render: (r) => money(r.parts_cost) },
    { key: "labor", header: "Mehnat haqi", align: "right", render: (r) => money(r.labor_cost) },
    { key: "hours", header: "Mehnat, soat", align: "right", render: (r) => num(r.labor_hours, 1) },
    { key: "loss", header: "To'xtash yo'qotishi", align: "right", render: (r) => (r.energy_loss_uzs ? money(r.energy_loss_uzs) : <span className="text-faint">—</span>) },
    { key: "total", header: "Ta'mir xarajati", align: "right", render: (r) => <span className="font-semibold text-ink">{money(r.total)}</span> },
  ];

  const ppr = data?.ppr_compliance;
  const applyPreset = (days: number) => { setFrom(todayISO(-days)); setTo(todayISO()); };

  return (
    <>
      <Card className="mb-6 no-print">
        <div className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <DateField label="Davr boshi" value={from} max={to} onChange={setFrom} />
            <DateField label="Davr oxiri" value={to} min={from} max={todayISO()} onChange={setTo} />
            <div className="flex gap-1" role="group" aria-label="Tezkor davr">
              {PRESETS.map((p) => (
                <Button key={p.days} size="sm" variant={from === todayISO(-p.days) && to === todayISO() ? "subtle" : "ghost"} onClick={() => applyPreset(p.days)}>
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
          <Button icon={<Printer className="size-4" />} onClick={() => window.print()} disabled={!data}>Chop etish</Button>
        </div>
        {!validRange && <p className="px-4 pb-3 text-[12.5px] text-bad">Davr boshi oxiridan keyin bo&apos;lmasligi kerak.</p>}
      </Card>

      <p className="mb-4 hidden text-[13px] text-muted print:block">Davr: {dateOnly(from)} — {dateOnly(to)}</p>

      {error ? <ErrorState error={error} /> : !data && validRange ? <Loading /> : data && (
        <>
          <Grid cols={4}>
            <Stat label="Ta'mir xarajati" value={num(sum.total / 1e6, 1)} unit="mln so'm" icon={<Coins className="size-4" />}
              hint={`${rows.length} ta uskuna bo'yicha yopilgan naryadlar`} />
            <Stat label="Mehnat sarfi" value={num(sum.labor_hours, 0)} unit="soat" icon={<Wrench className="size-4" />}
              hint={`Mehnat haqi ${money(sum.labor_cost)}`} />
            <Stat label="To'xtash yo'qotishi" value={num(sum.energy_loss_uzs / 1e6, 1)} unit="mln so'm" icon={<Zap className="size-4" />}
              tone={sum.energy_loss_uzs ? "warn" : "neutral"} hint="ASKUYE: ta'mir davridagi ishlab chiqarilmagan energiya" />
            <Stat label="PPR o'z vaqtida" value={ppr?.pct != null ? `${num(ppr.pct, 0)}%` : "—"} icon={<CalendarCheck2 className="size-4" />}
              tone={ppr?.pct == null ? "neutral" : ppr.pct >= 90 ? "ok" : ppr.pct >= 70 ? "warn" : "bad"}
              hint={ppr?.planned ? `${ppr.on_time} / ${ppr.planned} rejali naryad muddatida bajarilgan` : "Davrda rejali naryad yo'q"} />
          </Grid>

          <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
            <Card className="min-w-0 xl:col-span-2">
              <CardHeader title="Uskunalar bo'yicha xarajat" subtitle="Davrda yopilgan naryadlar: qismlar narxi + mehnat haqi. Yo'qotish xarajatga qo'shilmaydi." />
              <Table columns={columns} rows={tableRows} rowKey={(r) => (r.isTotal ? "__total" : r.equipment)}
                rowClassName={(r) => (r.isTotal ? "bg-subtle/70 [&>td]:font-semibold [&>td]:text-ink" : "")}
                empty="Davrda yopilgan naryad yo'q" />
            </Card>

            {can("scada") && (
              <Card>
                <CardHeader title="Agregatlar tayyorligi" subtitle="SCADA holatlari bo'yicha (ishlagan / to'xtagan vaqt)" />
                <CardBody>
                  {avErr ? <ErrorState error={avErr} /> : !av ? <Loading /> : av.units.length === 0 ? <Empty>Ma&apos;lumot yo&apos;q</Empty> : (
                    <ul className="flex flex-col gap-4">
                      {av.units.map((u) => {
                        const pct = u.available_pct ?? 0;
                        const tone = u.available_pct == null ? "bg-faint" : pct >= 95 ? "bg-ok" : pct >= 85 ? "bg-warn" : "bg-bad";
                        return (
                          <li key={u.unit}>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-semibold text-ink">{u.unit}</span>
                              <span className="text-[17px] font-semibold tabular text-ink">{u.available_pct != null ? `${num(u.available_pct, 1)}%` : "—"}</span>
                            </div>
                            <div className="mt-1.5 h-1.5 rounded-full bg-subtle" role="meter" aria-label={`${u.unit} tayyorligi`}
                              aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                              <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
                            </div>
                            <div className="mt-1 text-[12px] text-muted tabular">ishladi {num(u.running_hours, 0)} soat · to&apos;xtagan {num(u.stopped_hours, 0)} soat</div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </CardBody>
              </Card>
            )}
          </div>
        </>
      )}
    </>
  );
}

function DateField({ label, value, onChange, min, max }: { label: string; value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  return (
    <label className="flex flex-col gap-1 text-[12.5px] font-medium text-muted">
      {label}
      <input type="date" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-[10px] border border-line-strong bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15" />
    </label>
  );
}
