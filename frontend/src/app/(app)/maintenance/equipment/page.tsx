"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, type Column, Table } from "@/components/ui";
import { qs, type Paged } from "@/lib/api";
import { num } from "@/lib/format";
import { EquipmentForm } from "../_components/EquipmentForm";
import { type Equipment, EQUIPMENT_KINDS, EQUIPMENT_STATUS, FilterSelect, opts, Pager, SearchBox, useEamRole } from "../_components/shared";

const PAGE = 50;

export default function EquipmentPage() {
  const router = useRouter();
  const { manager } = useEamRole();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const { data, error, isLoading } = useSWR<Paged<Equipment>>("/maintenance/equipment" + qs({ q: q.trim(), status, kind, page, page_size: PAGE }));
  const reset = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };

  const columns: Column<Equipment>[] = [
    { key: "code", header: "Kod", render: (e) => <span className="font-semibold text-ink">{e.code}</span> },
    { key: "name", header: "Nomi", render: (e) => <div className="min-w-[220px] font-medium text-ink">{e.name}</div> },
    { key: "kind", header: "Turi", render: (e) => e.kind_label },
    { key: "loc", header: "Joylashuvi", render: (e) => e.location },
    { key: "scada", header: "SCADA", render: (e) => e.scada_unit_code ?? <span className="text-faint">—</span> },
    { key: "hours", header: "Ishlagan soat", align: "right", render: (e) => num(e.operating_hours, 0) },
    { key: "status", header: "Holati", render: (e) => {
      const s = EQUIPMENT_STATUS[e.status]; return <Badge tone={s?.tone ?? "neutral"} dot>{e.status_label}</Badge>;
    } },
    { key: "wo", header: "Ochiq naryad", align: "right", render: (e) => <span className={e.open_work_orders ? "font-semibold text-ink" : "text-faint"}>{e.open_work_orders}</span> },
    { key: "def", header: "Ochiq nuqson", align: "right", render: (e) => <span className={e.open_defects ? "font-semibold text-warn" : "text-faint"}>{e.open_defects}</span> },
  ];

  return (
    <>
      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={reset(setQ)} placeholder="Kod yoki nom bo'yicha qidirish" />
            <FilterSelect label="Holati" value={status} onChange={reset(setStatus)} options={opts(EQUIPMENT_STATUS)} />
            <FilterSelect label="Turi" value={kind} onChange={reset(setKind)} options={opts(EQUIPMENT_KINDS)} />
          </div>
          {manager && <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Uskuna qo&apos;shish</Button>}
        </div>
        <Table columns={columns} rows={data?.results} loading={isLoading} error={error} rowKey={(e) => e.id}
          onRowClick={(e) => router.push(`/maintenance/equipment/${e.id}`)}
          rowClassName={(e) => (e.status === "decommissioned" ? "opacity-60" : "")}
          empty={q || status || kind ? "Filtr bo'yicha uskuna topilmadi" : "Reyestr bo'sh"} />
        {data && <Pager page={page} count={data.count} pageSize={PAGE} onPage={setPage} />}
      </Card>
      {adding && <EquipmentForm onClose={() => setAdding(false)} onDone={(e) => { setAdding(false); router.push(`/maintenance/equipment/${e.id}`); }} />}
    </>
  );
}
