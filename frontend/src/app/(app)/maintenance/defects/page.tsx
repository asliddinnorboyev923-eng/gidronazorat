"use client";

import { Camera, ClipboardPlus, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, type Column, FormError, Modal, Select, Table } from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { dt } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { QUALIFICATIONS } from "@/lib/labels";
import { DefectForm } from "../_components/DefectForm";
import { DEFECT_SEVERITY, DEFECT_SOURCE, DEFECT_STATUS, type Defect, FilterSelect, opts, Pager, useEamRole } from "../_components/shared";

const PAGE = 25;
const STATUSES = { open: "Ochiq", in_work: "Ishda", resolved: "Bartaraf etilgan", rejected: "Rad etilgan" };

export default function DefectsPage() {
  const router = useRouter();
  const { canOpenWO } = useEamRole();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [woFor, setWoFor] = useState<Defect | null>(null);
  const [photo, setPhoto] = useState<Defect | null>(null);
  const { data, error, isLoading, mutate } = useSWR<Paged<Defect>>("/maintenance/defects" + qs({ status, page, page_size: PAGE }));

  const columns: Column<Defect>[] = [
    { key: "number", header: "Raqam", render: (d) => <span className="font-mono text-[12.5px] text-ink">{d.number}</span> },
    { key: "eq", header: "Uskuna", render: (d) => (
      <Link href={`/maintenance/equipment/${d.equipment}`} className="font-medium text-ink hover:text-brand" title={d.equipment_name}>{d.equipment_code}</Link>
    ) },
    { key: "title", header: "Nuqson", render: (d) => (
      <div className="min-w-[220px]">
        <div className="font-medium leading-5 text-ink">{d.title}</div>
        {d.description && <div className="line-clamp-1 text-[12px] text-muted">{d.description}</div>}
      </div>
    ) },
    { key: "photo", header: "Rasm", render: (d) => d.has_photo ? (
      <button type="button" onClick={() => setPhoto(d)} aria-label={`${d.number} rasmini kattalashtirish`}
        className="block size-10 overflow-hidden rounded-lg border border-line cursor-zoom-in hover:border-line-strong">
        {/* eslint-disable-next-line @next/next/no-img-element -- fayl avtorizatsiya bilan API orqali beriladi */}
        <img src={`/api/maintenance/defects/${d.id}/photo`} alt="" loading="lazy" className="size-full object-cover" />
      </button>
    ) : <span className="text-faint">—</span> },
    { key: "severity", header: "Jiddiylik", render: (d) => {
      const s = DEFECT_SEVERITY[d.severity]; return <Badge tone={s?.tone ?? "neutral"}>{d.severity_label}</Badge>;
    } },
    { key: "status", header: "Holat", render: (d) => <Badge tone={DEFECT_STATUS[d.status] ?? "neutral"} dot>{d.status_label}</Badge> },
    { key: "source", header: "Manba", render: (d) => <Badge tone={DEFECT_SOURCE[d.source]?.tone ?? "neutral"}>{DEFECT_SOURCE[d.source]?.label ?? d.source_label}</Badge> },
    { key: "by", header: "Kim kiritdi", render: (d) => (
      <div className="whitespace-nowrap"><div>{d.reported_by_name ?? (d.source === "manual" ? "—" : "Tizim")}</div>
        <div className="text-[12px] text-muted tabular">{dt(d.reported_at)}</div></div>
    ) },
    { key: "wo", header: "Naryad", align: "right", render: (d) => d.work_order ? (
      <Link href={`/maintenance/work-orders/${d.work_order.id}`} className="font-mono text-[12.5px] font-medium text-brand hover:text-brand-ink">{d.work_order.number}</Link>
    ) : canOpenWO && (d.status === "open" || d.status === "in_work") ? (
      <Button size="sm" icon={<ClipboardPlus className="size-3.5" />} onClick={() => setWoFor(d)}>Naryad ochish</Button>
    ) : <span className="text-faint">—</span> },
  ];

  return (
    <>
      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect label="Holat" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={opts(STATUSES)} />
            <span className="text-[12.5px] text-muted">SCADA avariyasidan nuqsonlar avtomatik qayd etiladi</span>
          </div>
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Nuqson qayd etish</Button>
        </div>
        <Table columns={columns} rows={data?.results} loading={isLoading} error={error} rowKey={(d) => d.id}
          empty={status ? "Tanlangan holatda nuqson yo'q" : "Nuqson qayd etilmagan"} />
        {data && <Pager page={page} count={data.count} pageSize={PAGE} onPage={setPage} />}
      </Card>

      <DefectForm open={adding} onClose={() => setAdding(false)} onCreated={() => mutate()} />
      {woFor && <CreateWOModal defect={woFor} onClose={() => setWoFor(null)}
        onDone={(id) => { setWoFor(null); mutate(); router.push(`/maintenance/work-orders/${id}`); }} />}
      {photo && (
        <Modal open onClose={() => setPhoto(null)} title={`${photo.number} · ${photo.equipment_code}`} description={photo.title} wide>
          {/* eslint-disable-next-line @next/next/no-img-element -- fayl avtorizatsiya bilan API orqali beriladi */}
          <img src={`/api/maintenance/defects/${photo.id}/photo`} alt={`Nuqson rasmi: ${photo.title}`} className="mx-auto max-h-[60vh] rounded-xl" />
        </Modal>
      )}
    </>
  );
}

function CreateWOModal({ defect, onClose, onDone }: { defect: Defect; onClose: () => void; onDone: (id: number) => void }) {
  const { run, busy, error } = useAction();
  const [qual, setQual] = useState("");
  const submit = async () => {
    const r = await run("wo", () => api<{ id: number; number: string }>(`/maintenance/defects/${defect.id}/create-work-order`, {
      body: { required_qualification: qual },
    }), "Naryad ochildi");
    if (r) onDone(r.id);
  };
  const due = { critical: "1 kun", high: "3 kun", medium: "7 kun" }[defect.severity] ?? "14 kun";
  return (
    <Modal open onClose={onClose} title="Nuqson bo'yicha naryad ochish" description={`${defect.number} · ${defect.equipment_code} — ${defect.title}`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" icon={<ClipboardPlus className="size-4" />} onClick={submit} loading={busy === "wo"}>Naryad ochish</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <FormError message={error} />
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-subtle px-4 py-3 text-[13px]">
          <div><div className="text-muted">Turi</div><div className="font-medium text-ink">Nuqson bo&apos;yicha</div></div>
          <div><div className="text-muted">Bajarish muddati</div><div className="font-medium text-ink">{due} ichida</div></div>
        </div>
        <Select label="Talab qilinadigan malaka" value={qual} onChange={(e) => setQual(e.target.value)} placeholder="Talab qilinmaydi"
          options={opts(QUALIFICATIONS)} hint="Ijrochi faqat shu malakasi amalda bo'lgan xodimlardan tayinlanadi" />
        {defect.has_photo && (
          <p className="flex items-center gap-1.5 text-[12.5px] text-muted"><Camera className="size-3.5" aria-hidden /> Nuqson rasmi naryad sahifasida ko&apos;rinadi</p>
        )}
      </div>
    </Modal>
  );
}
