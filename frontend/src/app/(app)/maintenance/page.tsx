"use client";

import { AlertTriangle, Boxes, CalendarClock, Plus, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, type Column, Grid, Segmented, Stat, Table } from "@/components/ui";
import { qs, type Paged } from "@/lib/api";
import { dt } from "@/lib/format";
import { WO_STATUS } from "@/lib/labels";
import { WorkOrderForm } from "./_components/WorkOrderForm";
import { FilterSelect, opts, Pager, PriorityBadge, SearchBox, useEamRole, type WorkOrder, WO_KINDS } from "./_components/shared";

type Summary = {
  open_work_orders: number; emergency_open: number; overdue_work_orders: number; awaiting_close: number; open_defects: number;
  ppr_overdue: number; ppr_due_soon: number; parts_below_min: number; equipment_under_repair: number;
};

type StatusFilter = "open" | "done" | "closed" | "all";
const PAGE = 25;

export default function WorkOrdersPage() {
  const router = useRouter();
  const { canOpenWO } = useEamRole();
  const [status, setStatus] = useState<StatusFilter>("open");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const { data: sum } = useSWR<Summary>("/maintenance/summary", { refreshInterval: 30000 });
  const key = "/maintenance/work-orders" + qs({ status: status === "all" ? "" : status, kind, q: q.trim(), page, page_size: PAGE });
  const { data, error, isLoading, mutate } = useSWR<Paged<WorkOrder>>(key);

  const filter = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };

  const columns: Column<WorkOrder>[] = [
    { key: "number", header: "Raqam", render: (w) => <span className="font-mono text-[12.5px] text-ink">{w.number}</span> },
    { key: "title", header: "Ish", render: (w) => (
      <div className="min-w-[220px]">
        <div className="font-medium text-ink leading-5">{w.title}</div>
        {w.defect_number && <div className="text-[12px] text-muted">Nuqson {w.defect_number}</div>}
      </div>
    ) },
    { key: "eq", header: "Uskuna", render: (w) => <span className="font-medium text-ink" title={w.equipment_name}>{w.equipment_code}</span> },
    { key: "kind", header: "Turi", render: (w) => <span className={w.kind === "emergency" ? "font-medium text-bad" : ""}>{w.kind_label}</span> },
    { key: "priority", header: "Ustuvorlik", render: (w) => <PriorityBadge value={w.priority} /> },
    { key: "status", header: "Holat", render: (w) => <Badge tone={WO_STATUS[w.status] ?? "neutral"} dot>{w.status_label}</Badge> },
    { key: "assignee", header: "Ijrochi", render: (w) => w.assignee_name ?? <span className="text-faint">Tayinlanmagan</span> },
    { key: "due", header: "Muddat", align: "right", render: (w) => (
      <div className="whitespace-nowrap">
        <div className={w.overdue ? "text-bad font-medium" : ""}>{dt(w.due_at)}</div>
        {w.overdue && <div className="text-[12px] font-medium text-bad">muddati o&apos;tgan</div>}
      </div>
    ) },
  ];

  return (
    <>
      {sum && (
        <Grid cols={4} className="mb-6">
          <Stat label="Ochiq naryadlar" value={sum.open_work_orders} icon={<Wrench className="size-4" />}
            tone={sum.emergency_open ? "bad" : "neutral"}
            hint={`${sum.emergency_open} avariyaviy · ${sum.awaiting_close} yopishni kutmoqda`} />
          <Stat label="Muddati o'tgan naryadlar" value={sum.overdue_work_orders} icon={<AlertTriangle className="size-4" />}
            tone={sum.overdue_work_orders ? "bad" : "ok"} hint={sum.equipment_under_repair ? `${sum.equipment_under_repair} uskuna ta'mirda` : "Barcha uskunalar ishda"} />
          <Link href="/maintenance/ppr" className="rounded-[14px] focus-visible:outline-2">
            <Stat label="PPR muddati" value={sum.ppr_overdue} unit="o'tgan" icon={<CalendarClock className="size-4" />}
              tone={sum.ppr_overdue ? "bad" : sum.ppr_due_soon ? "warn" : "ok"} hint={`${sum.ppr_due_soon} ta reja yaqinlashmoqda · jadvalni ochish`} />
          </Link>
          <Link href="/maintenance/parts?low=true" className="rounded-[14px] focus-visible:outline-2">
            <Stat label="Zaxirasi kam qismlar" value={sum.parts_below_min} icon={<Boxes className="size-4" />}
              tone={sum.parts_below_min ? "warn" : "ok"} hint={sum.parts_below_min ? "Buyurtma berish kerak · omborni ochish" : "Zaxira yetarli"} />
          </Link>
        </Grid>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Naryad holati" value={status} onChange={filter(setStatus)} options={[
              { value: "open", label: "Ochiq" }, { value: "done", label: "Bajarildi" },
              { value: "closed", label: "Yopilgan" }, { value: "all", label: "Barchasi" },
            ]} />
            <FilterSelect label="Turi" value={kind} onChange={filter(setKind)} options={opts(WO_KINDS)} />
            <SearchBox value={q} onChange={filter(setQ)} placeholder="Raqam yoki nom bo'yicha qidirish" />
          </div>
          {canOpenWO && (
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Naryad ochish</Button>
          )}
        </div>
        <Table columns={columns} rows={data?.results} loading={isLoading} error={error} rowKey={(w) => w.id}
          onRowClick={(w) => router.push(`/maintenance/work-orders/${w.id}`)}
          rowClassName={(w) => (w.kind === "emergency" && w.status !== "closed" && w.status !== "cancelled" ? "bg-bad-soft/30" : "")}
          empty={status === "open" && !kind && !q ? "Ochiq naryad yo'q" : "Tanlangan filtr bo'yicha naryad topilmadi"} />
        {data && <Pager page={page} count={data.count} pageSize={PAGE} onPage={setPage} />}
      </Card>

      <WorkOrderForm open={creating} onClose={() => setCreating(false)}
        onCreated={(wo) => { setCreating(false); mutate(); router.push(`/maintenance/work-orders/${wo.id}`); }} />
    </>
  );
}
