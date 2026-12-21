"use client";

import { AlertTriangle, ArrowRight, BrainCircuit, DoorOpen, Gauge, Wrench, Zap } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { Badge, Card, CardBody, CardHeader, Dot, Empty, ErrorState, Grid, Loading, PageHeader, Stat } from "@/components/ui";
import { useMe } from "@/lib/auth";
import { ago, moneyShort, num } from "@/lib/format";
import { MODULE_LABEL, RISK, SEVERITY, UNIT_STATE } from "@/lib/labels";

type Dashboard = {
  generated_at: string;
  scada?: { power_mw: number; installed_mw: number; units: { id: number; code: string; rated_mw: number; state: string; power_mw: number | null }[] };
  ai?: { unit: string; risk: string; probable_cause: string | null; recommendation: string }[];
  forecast?: { date: string; total_mwh: number; band_mwh: number };
  energy?: { today_generation_mwh: number; today_plan_mwh: number | null; today_plan_to_now_mwh: number | null; month_generation_mwh: number;
    month_plan_mwh: number | null; month_losses_pct: number | null; month_revenue_uzs: number; today_revenue_uzs: number; today_export_mwh: number };
  maintenance?: { open_work_orders: number; emergency_open: number; overdue: number; ppr_overdue: number; ppr_due_soon: number;
    parts_below_min: number; month_downtime_loss_mwh: number; month_downtime_loss_uzs: number };
  access?: { on_site: number; visitors_on_site: number; in_hazardous_zones: number; denied_24h: number };
  hr?: { employees_active: number; on_shift_now: number; qualifications_expiring_30d: number };
  alerts: { unacknowledged: number; critical: number; by_module: Record<string, number>;
    latest: { id: number; module: string; severity: string; title: string; created_at: string }[] };
};

function pct(a?: number | null, b?: number | null) {
  return a != null && b ? Math.round((a / b) * 100) : null;
}

export default function DashboardPage() {
  const me = useMe();
  const { data, error } = useSWR<Dashboard>("/dashboard", { refreshInterval: 10000 });
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;
  const s = data.scada, e = data.energy, m = data.maintenance, a = data.access;
  const planPct = pct(e?.today_generation_mwh, e?.today_plan_to_now_mwh);

  return (
    <>
      <PageHeader title={`Xayrli kun, ${me.full_name.split(" ")[0]}`}
        subtitle={`Stansiya holati bir qarashda · yangilandi ${ago(data.generated_at)}`} />

      <Grid cols={4}>
        {s && <Stat label="Stansiya quvvati" value={num(s.power_mw, 1)} unit="MVt" icon={<Gauge className="size-4" />}
          hint={`O'rnatilgan ${num(s.installed_mw, 0)} MVt · yuklama ${pct(s.power_mw, s.installed_mw) ?? "—"}%`} />}
        {e && <Stat label="Bugun ishlab chiqarildi" value={num(e.today_generation_mwh, 0)} unit="MVt·soat" icon={<Zap className="size-4" />}
          hint={planPct !== null ? `Shu vaqtgacha reja bajarilishi ${planPct}%` : "Kunlik reja kiritilmagan"} />}
        <Stat label="Tasdiqlanmagan signallar" value={data.alerts.unacknowledged} icon={<AlertTriangle className="size-4" />}
          tone={data.alerts.critical ? "bad" : data.alerts.unacknowledged ? "warn" : "ok"}
          hint={data.alerts.critical ? `${data.alerts.critical} ta avariya kvitirovka kutmoqda` : "Avariya signali yo'q"} />
        {m ? <Stat label="Ochiq naryadlar" value={m.open_work_orders} icon={<Wrench className="size-4" />}
          tone={m.emergency_open ? "bad" : m.overdue ? "warn" : "neutral"}
          hint={`${m.emergency_open} avariyaviy · ${m.overdue} muddati o'tgan`} />
          : a && <Stat label="Hozir hududda" value={a.on_site} unit="kishi" icon={<DoorOpen className="size-4" />}
            hint={`${a.visitors_on_site} mehmon · ${a.in_hazardous_zones} xavfli zonada`} />}
      </Grid>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="flex flex-col gap-6 xl:col-span-2">
          {s && (
            <Card>
              <CardHeader title="Gidroagregatlar" subtitle="Jonli holat · har 10 soniyada yangilanadi"
                actions={<Link href="/scada" className="flex items-center gap-1 text-[13px] font-medium text-brand hover:text-brand-ink">Mnemosxema <ArrowRight className="size-3.5" /></Link>} />
              <CardBody>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {s.units.map((u) => {
                    const st = UNIT_STATE[u.state] ?? UNIT_STATE.no_data;
                    const load = u.power_mw != null ? Math.min(100, (u.power_mw / u.rated_mw) * 100) : 0;
                    return (
                      <Link key={u.id} href={`/scada/units/${u.id}`} className="rounded-xl border border-line p-4 hover:border-line-strong hover:bg-subtle/40 transition-colors">
                        <div className="flex items-center justify-between">
                          <span className="text-[15px] font-semibold">{u.code}</span>
                          <Badge tone={st.tone} dot>{st.label}</Badge>
                        </div>
                        <div className="mt-3 flex items-baseline gap-1">
                          <span className="text-2xl font-semibold tabular">{num(u.power_mw, 1)}</span>
                          <span className="text-sm text-muted">/ {num(u.rated_mw, 0)} MVt</span>
                        </div>
                        <div className="mt-2 h-1.5 rounded-full bg-subtle" role="meter" aria-valuenow={Math.round(load)} aria-valuemin={0} aria-valuemax={100} aria-label={`${u.code} yuklamasi`}>
                          <div className="h-full rounded-full bg-[#257de0]" style={{ width: `${load}%` }} />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </CardBody>
            </Card>
          )}

          {data.ai && (
            <Card>
              <CardHeader title={<span className="flex items-center gap-2"><BrainCircuit className="size-4 text-brand" aria-hidden />AI nosozlik prognozi</span>}
                subtitle="Tebranish va harorat trendlari bo'yicha (oxirgi 72 soat)" />
              <CardBody className="divide-y divide-line">
                {data.ai.map((d) => {
                  const r = RISK[d.risk] ?? RISK.unknown;
                  const unit = s?.units.find((u) => u.code === d.unit);
                  return (
                    <div key={d.unit} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-4">
                      <div className="flex w-44 items-center gap-2 shrink-0">
                        <span className="font-semibold">{d.unit}</span><Badge tone={r.tone}>{r.label}</Badge>
                      </div>
                      <div className="min-w-0 flex-1 text-[13.5px]">
                        {d.probable_cause && <div className="font-medium text-ink">{d.probable_cause}</div>}
                        <div className="text-muted">{d.recommendation}</div>
                      </div>
                      {unit && <Link href={`/scada/units/${unit.id}`} className="text-[13px] font-medium text-brand hover:text-brand-ink shrink-0">Tahlilni ko&apos;rish</Link>}
                    </div>
                  );
                })}
              </CardBody>
            </Card>
          )}

          {e && (
            <Card>
              <CardHeader title="Energiya va moliya" subtitle="ASKUYE tijorat hisobi bo'yicha"
                actions={<Link href="/energy" className="flex items-center gap-1 text-[13px] font-medium text-brand hover:text-brand-ink">Balans <ArrowRight className="size-3.5" /></Link>} />
              <CardBody>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
                  <Mini label="Oy boshidan" value={`${num(e.month_generation_mwh, 0)} MVt·soat`}
                    hint={e.month_plan_mwh ? `reja ${num(e.month_plan_mwh, 0)} · ${pct(e.month_generation_mwh, e.month_plan_mwh)}%` : undefined} />
                  <Mini label="Yo'qotishlar (oy)" value={e.month_losses_pct != null ? `${num(e.month_losses_pct, 2)}%` : "—"} hint="ishlab chiqarishdan" />
                  <Mini label="Tushum (oy, taxminiy)" value={moneyShort(e.month_revenue_uzs)} hint={`bugun ${moneyShort(e.today_revenue_uzs)}`} />
                  {data.forecast && <Mini label="Ertangi prognoz" value={`${num(data.forecast.total_mwh, 0)} MVt·soat`} hint={`± ${num(data.forecast.band_mwh, 0)}`} />}
                </div>
                {m && m.month_downtime_loss_mwh > 0 && (
                  <p className="mt-4 rounded-lg bg-subtle px-3 py-2 text-[13px] text-ink-2">
                    Ta&apos;mir sababli to&apos;xtashlar bu oy {num(m.month_downtime_loss_mwh, 1)} MVt·soat ({moneyShort(m.month_downtime_loss_uzs)}) yo&apos;qotishga olib keldi.
                  </p>
                )}
              </CardBody>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="So'nggi signallar" subtitle="Kvitirovka kutayotganlar"
              actions={<Link href="/alerts" className="text-[13px] font-medium text-brand hover:text-brand-ink">Barchasi</Link>} />
            <CardBody className="pt-0">
              {data.alerts.latest.length === 0 ? <Empty>Tasdiqlanmagan signal yo&apos;q</Empty> : (
                <ul className="divide-y divide-line">
                  {data.alerts.latest.map((al) => (
                    <li key={al.id}>
                      <Link href={`/alerts?id=${al.id}`} className="-mx-2 flex items-start gap-3 rounded-lg px-2 py-3 hover:bg-subtle/40">
                        <Dot tone={SEVERITY[al.severity]?.tone ?? "neutral"} pulse={al.severity === "critical"} className="mt-1.5" />
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium leading-5 text-ink">{al.title}</div>
                          <div className="text-[12px] text-muted">{MODULE_LABEL[al.module]} · {ago(al.created_at)}</div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          {m && (
            <Card>
              <CardHeader title="Ta'mir xizmati" actions={<Link href="/maintenance" className="text-[13px] font-medium text-brand hover:text-brand-ink">EAM</Link>} />
              <CardBody className="grid grid-cols-2 gap-4">
                <Mini label="PPR muddati o'tgan" value={String(m.ppr_overdue)} tone={m.ppr_overdue ? "bad" : undefined} />
                <Mini label="PPR yaqinlashmoqda" value={String(m.ppr_due_soon)} tone={m.ppr_due_soon ? "warn" : undefined} />
                <Mini label="Zaxirasi kam qismlar" value={String(m.parts_below_min)} tone={m.parts_below_min ? "warn" : undefined} />
                <Mini label="Muddati o'tgan naryad" value={String(m.overdue)} tone={m.overdue ? "warn" : undefined} />
              </CardBody>
            </Card>
          )}

          {(a || data.hr) && (
            <Card>
              <CardHeader title="Xodimlar va hudud" />
              <CardBody className="grid grid-cols-2 gap-4">
                {a && <Mini label="Hozir hududda" value={`${a.on_site} kishi`} hint={`${a.visitors_on_site} mehmon`} />}
                {a && <Mini label="Xavfli zonalarda" value={String(a.in_hazardous_zones)} />}
                {data.hr && <Mini label="Smenada" value={`${data.hr.on_shift_now} kishi`} hint={`faol xodimlar ${data.hr.employees_active}`} />}
                {data.hr && <Mini label="Attestatsiya (30 kun)" value={String(data.hr.qualifications_expiring_30d)} tone={data.hr.qualifications_expiring_30d ? "warn" : undefined} hint="muddati tugaydi" />}
                {a && <Mini label="Rad etilgan kirish (24 soat)" value={String(a.denied_24h)} tone={a.denied_24h ? "warn" : undefined} />}
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Mini({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "bad" | "warn" }) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-muted">{label}</div>
      <div className={`mt-0.5 text-[17px] font-semibold tabular ${tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-ink"}`}>{value}</div>
      {hint && <div className="truncate text-[12px] text-muted">{hint}</div>}
    </div>
  );
}
