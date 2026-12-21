"use client";

import { Pencil, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, Notice, Segmented, Table, type Column } from "@/components/ui";
import { qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dateOnly } from "@/lib/format";
import { QUAL_STATUS } from "@/lib/labels";
import { Pager } from "../_components/common";
import { QualificationModal } from "../_components/QualificationModal";
import { daysLeft, daysLeftLabel, type Qualification } from "../_components/types";

const PAGE = 50;

export default function QualificationsPage() {
  const canWrite = useCan()("hr", "write");
  const [view, setView] = useState<"expiring" | "all">("expiring");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Qualification | null>(null);
  const { data, error, mutate } = useSWR<Paged<Qualification>>(
    "/hr/qualifications" + qs({ expiring: view === "expiring" ? "true" : undefined, page, page_size: PAGE }));

  const columns: Column<Qualification>[] = [
    { key: "emp", header: "Xodim", render: (q) => (
      <Link href={`/hr/employees/${q.employee}`} className="font-medium text-ink hover:text-brand">{q.employee_name}</Link>
    ) },
    { key: "kind", header: "Ruxsatnoma turi", render: (q) => q.kind_label },
    { key: "num", header: "Raqami", render: (q) => <span className="font-mono text-[12.5px] text-muted">{q.number || "—"}</span> },
    { key: "iss", header: "Berilgan", render: (q) => dateOnly(q.issued_on) },
    { key: "exp", header: "Amal qilish muddati", render: (q) => dateOnly(q.expires_on) },
    { key: "left", header: "Qoldi", align: "right", render: (q) => {
      const n = daysLeft(q.expires_on);
      return <span className={n < 0 ? "font-medium text-bad" : n <= 30 ? "font-medium text-warn" : "text-muted"}>{daysLeftLabel(q.expires_on)}</span>;
    } },
    { key: "st", header: "Holat", render: (q) => { const s = QUAL_STATUS[q.status]; return <Badge tone={s.tone} dot>{s.label}</Badge>; } },
    ...(canWrite ? [{ key: "act", header: "", align: "right" as const, render: (q: Qualification) => (
      <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(q)}>Yangilash</Button>
    ) }] : []),
  ];

  return (
    <>
      <Notice tone="warn" icon={<ShieldAlert className="size-4" />}>
        Attestatsiyasi yoki ruxsatnomasi muddati o&apos;tgan xodim SKUD orqali tegishli xavfli zonaga (mashina zali, podstansiya)
        kira olmaydi va bunday ishlarga (naryadga) tayinlanmaydi. Muddat tugashidan 30 kun oldin ogohlantirish chiqadi.
      </Notice>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-4 border-b border-line">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">
              {view === "expiring" ? "Muddati tugayotgan va o'tgan" : "Barcha ruxsatnomalar"}
            </h2>
            <p className="text-[13px] text-muted">
              {view === "expiring" ? "Faol xodimlar, keyingi 30 kun ichida yoki muddati o'tgan" : "Muddati bo'yicha saralangan"}
              {data ? ` · ${data.count} ta` : ""}
            </p>
          </div>
          <Segmented label="Ro'yxat" value={view} onChange={(v) => { setView(v); setPage(1); }} options={[
            { value: "expiring", label: "Diqqat talab" }, { value: "all", label: "Barchasi" },
          ]} />
        </div>
        <Table columns={columns} rows={data?.results} rowKey={(q) => q.id} error={error}
          empty={view === "expiring" ? "Yaqin 30 kunda muddati tugaydigan ruxsatnoma yo'q" : "Ruxsatnomalar kiritilmagan"} />
        <Pager page={page} count={data?.count} pageSize={PAGE} onPage={setPage} />
      </Card>

      {editing && <QualificationModal employeeId={editing.employee} employeeName={editing.employee_name} item={editing}
        onClose={() => setEditing(null)} onDone={() => mutate()} />}
    </>
  );
}
