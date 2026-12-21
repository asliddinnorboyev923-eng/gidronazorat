"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardHeader, Input, Select, Table, Textarea, type Column } from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dateOnly, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { EmployeeSelect, FormModal, Pager } from "../_components/common";
import { DISCIPLINE_KINDS, MEASURES, options, type Discipline } from "../_components/types";

const PAGE = 50;

export default function DisciplinePage() {
  const canWrite = useCan()("hr", "write");
  const { run, busy } = useAction();
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const { data, error, mutate } = useSWR<Paged<Discipline>>(`/hr/discipline${qs({ page, page_size: PAGE })}`);

  async function setMeasure(d: Discipline, measure: string) {
    const r = await run(`m-${d.id}`, () => api(`/hr/discipline/${d.id}`, { method: "PATCH", body: { measure } }),
      `${d.employee_name}: «${MEASURES[measure]?.label}»`);
    if (r) mutate();
  }

  const columns: Column<Discipline>[] = [
    { key: "date", header: "Sana", render: (d) => <span className="tabular">{dateOnly(d.date)}</span> },
    { key: "emp", header: "Xodim", render: (d) => (
      <Link href={`/hr/employees/${d.employee}`} className="font-medium text-ink hover:text-brand">{d.employee_name}</Link>
    ) },
    { key: "kind", header: "Turi", render: (d) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <span>{d.kind_label}</span>
        {d.auto && <Badge tone="brand">Avtomatik (SKUD)</Badge>}
      </div>
    ) },
    { key: "desc", header: "Tavsif", className: "max-w-md", render: (d) => <span className="text-ink-2">{d.description}</span> },
    { key: "measure", header: "Ko'rilgan chora", render: (d) => canWrite ? (
      <select aria-label={`${d.employee_name}: chora`} value={d.measure} disabled={busy === `m-${d.id}`}
        onChange={(e) => setMeasure(d, e.target.value)}
        className="h-8 rounded-lg border border-line-strong bg-surface px-2 text-[12.5px] text-ink cursor-pointer focus:border-brand focus:outline-none">
        {Object.entries(MEASURES).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
      </select>
    ) : <Badge tone={MEASURES[d.measure]?.tone ?? "neutral"}>{d.measure_label}</Badge> },
  ];

  return (
    <>
      <Card>
        <CardHeader title="Mehnat intizomi jurnali"
          subtitle="Kechikish (15 daqiqadan ortiq) va smenaga kelmaslik SKUD ma'lumotidan avtomatik qayd etiladi; chorani kadrlar bo'limi belgilaydi"
          actions={canWrite && <Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Yozuv qo&apos;shish</Button>} />
        <Table columns={columns} rows={data?.results} rowKey={(d) => d.id} error={error} empty="Intizom buzilishi qayd etilmagan" />
        <Pager page={page} count={data?.count} pageSize={PAGE} onPage={setPage} />
      </Card>
      {adding && <AddModal onClose={() => setAdding(false)} onDone={() => mutate()} />}
    </>
  );
}

function AddModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState({ employee: "", date: todayISO(), kind: "", description: "", measure: "none" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const r = await run("add", () => api("/hr/discipline", { body: { ...f, employee: Number(f.employee) } }), "Yozuv qo'shildi");
    if (r) { onDone(); onClose(); }
  }

  return (
    <FormModal title="Intizom yozuvi" onClose={onClose} onSubmit={submit} submitLabel="Qo'shish" busy={busy === "add"} error={error}>
      <EmployeeSelect value={f.employee} onChange={(v) => setF({ ...f, employee: v })} error={fieldErrors.employee} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label="Sana" type="date" required max={todayISO()} value={f.date} onChange={set("date")} error={fieldErrors.date} />
        <Select label="Turi" required value={f.kind} onChange={set("kind")} error={fieldErrors.kind} placeholder="Tanlang" options={options(DISCIPLINE_KINDS)} />
      </div>
      <Textarea label="Tavsif" required maxLength={300} value={f.description} onChange={set("description")} error={fieldErrors.description} />
      <Select label="Chora" value={f.measure} onChange={set("measure")} error={fieldErrors.measure}
        options={Object.entries(MEASURES).map(([value, m]) => ({ value, label: m.label }))} />
    </FormModal>
  );
}
