"use client";

import { Camera, ChevronRight, Clock, MapPin } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardHeader, Empty, ErrorState, Loading, PageHeader } from "@/components/ui";
import type { Paged } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { ago, dt } from "@/lib/format";
import { WO_STATUS } from "@/lib/labels";
import { DefectForm } from "../maintenance/_components/DefectForm";
import { DEFECT_SEVERITY, DEFECT_STATUS, type Defect, PriorityBadge, type WorkOrder } from "../maintenance/_components/shared";

const PRIO_ORDER: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const STATUS_ORDER: Record<string, number> = { in_progress: 0, assigned: 1, open: 2, done: 3 };

/** Ta'mirchining mobil sahifasi: o'z naryadlari va nuqson qayd etish (kamera bilan). */
export default function MyWorkPage() {
  const me = useMe();
  const [reporting, setReporting] = useState(false);
  const { data: wos, error: woErr } = useSWR<Paged<WorkOrder>>("/maintenance/work-orders?mine=true&status=open&page_size=100", { refreshInterval: 30000 });
  const { data: defects, error: dErr, mutate: mutateD } = useSWR<Paged<Defect>>("/maintenance/defects?mine=true&page_size=20");

  const list = wos?.results.slice().sort((a, b) =>
    (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)
    || Number(b.overdue) - Number(a.overdue)
    || (PRIO_ORDER[a.priority] ?? 9) - (PRIO_ORDER[b.priority] ?? 9)
    || (a.due_at ?? "9").localeCompare(b.due_at ?? "9"));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Mening ishlarim" subtitle={`${me.full_name} · sizga tayinlangan ochiq naryadlar`} />

      <Button variant="primary" onClick={() => setReporting(true)} icon={<Camera className="size-5" />}
        className="mb-6 h-14 w-full rounded-2xl text-[15px]">
        Nuqson qayd etish
      </Button>

      <section aria-labelledby="my-wo" className="mb-8">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="my-wo" className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">Naryadlar</h2>
          {list && <span className="text-[13px] text-muted tabular">{list.length} ta</span>}
        </div>
        {woErr ? <ErrorState error={woErr} /> : !list ? <Loading /> : list.length === 0 ? (
          <Card><Empty>Sizga tayinlangan ochiq naryad yo&apos;q</Empty></Card>
        ) : (
          <ul className="flex flex-col gap-3">
            {list.map((w) => {
              const urgent = w.priority === "urgent" || w.kind === "emergency";
              return (
                <li key={w.id}>
                  <Link href={`/maintenance/work-orders/${w.id}`}
                    className={`card flex min-h-[44px] items-center gap-3 p-4 transition-colors active:bg-subtle hover:border-line-strong ${urgent ? "border-l-[3px] border-l-bad" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={WO_STATUS[w.status] ?? "neutral"} dot>{w.status_label}</Badge>
                        {w.priority !== "normal" && <PriorityBadge value={w.priority} />}
                        {w.kind === "emergency" && <Badge tone="bad">Avariyaviy</Badge>}
                      </div>
                      <div className="mt-2 text-[16px] font-semibold leading-6 text-ink">{w.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                        <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />
                          <b className="font-medium text-ink-2">{w.equipment_code}</b> {w.equipment_name}</span>
                      </div>
                      <div className={`mt-1 inline-flex items-center gap-1 text-[13px] ${w.overdue ? "font-medium text-bad" : "text-muted"}`}>
                        <Clock className="size-3.5" aria-hidden />
                        {w.due_at ? <>Muddat {dt(w.due_at)}{w.overdue && " · muddati o'tgan"}</> : "Muddat belgilanmagan"}
                      </div>
                      <div className="mt-1 font-mono text-[11.5px] text-faint">{w.number}</div>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-faint" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Card>
        <CardHeader title="Men kiritgan nuqsonlar" subtitle="Oxirgi 20 ta" />
        {dErr ? <ErrorState error={dErr} /> : !defects ? <Loading /> : defects.results.length === 0 ? (
          <Empty>Siz hali nuqson qayd etmagansiz</Empty>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {defects.results.map((d) => {
              const inner = (
                <>
                  {d.has_photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- fayl avtorizatsiya bilan API orqali beriladi
                    <img src={`/api/maintenance/defects/${d.id}/photo`} alt="" loading="lazy" className="size-12 shrink-0 rounded-lg border border-line object-cover" />
                  ) : <span className="size-12 shrink-0 rounded-lg bg-subtle" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-ink">{d.title}</div>
                    <div className="text-[12.5px] text-muted">{d.equipment_code} · {d.number} · {ago(d.reported_at)}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge tone={DEFECT_SEVERITY[d.severity]?.tone ?? "neutral"}>{d.severity_label}</Badge>
                      <Badge tone={DEFECT_STATUS[d.status] ?? "neutral"} dot>{d.status_label}</Badge>
                      {d.work_order && <Badge tone="brand">{d.work_order.number}</Badge>}
                    </div>
                  </div>
                </>
              );
              return (
                <li key={d.id}>
                  {d.work_order ? (
                    <Link href={`/maintenance/work-orders/${d.work_order.id}`} className="flex min-h-[44px] items-center gap-3 px-5 py-3 hover:bg-subtle/50 active:bg-subtle">
                      {inner}<ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
                    </Link>
                  ) : <div className="flex items-center gap-3 px-5 py-3">{inner}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <DefectForm open={reporting} onClose={() => setReporting(false)} onCreated={() => mutateD()} />
    </div>
  );
}

