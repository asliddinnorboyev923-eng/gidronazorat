"use client";

import { ArrowLeft, Download, FileText, Pencil, TriangleAlert, Upload } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardBody, CardHeader, type Column, Empty, ErrorState, FormError, Input, KV, Loading, Modal, Table } from "@/components/ui";
import { api } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dateOnly, dt, num } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { PPR_STATUS, WO_STATUS } from "@/lib/labels";
import { DefectForm } from "../../_components/DefectForm";
import { EquipmentForm } from "../../_components/EquipmentForm";
import { DEFECT_SEVERITY, DEFECT_STATUS, type Equipment, EQUIPMENT_STATUS, MAX_FILE, type PlanDue, useEamRole, WO_KINDS } from "../../_components/shared";

type Doc = { id: number; title: string; uploaded_by_name: string; uploaded_at: string; sha256: string };
type History = {
  work_orders: { id: number; number: string; title: string; kind: string; status: string; status_label: string; created_at: string;
    closed_at: string | null; assignee: string | null; labor_hours: number }[];
  defects: { id: number; number: string; title: string; severity: string; status: string; reported_at: string }[];
  plans: ({ id: number; title: string } & PlanDue)[];
  documents: Doc[];
};
const DEFECT_STATUS_LABEL: Record<string, string> = { open: "Ochiq", in_work: "Ishda", resolved: "Bartaraf etilgan", rejected: "Rad etilgan" };

export default function EquipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const valid = /^\d+$/.test(id);
  const { manager } = useEamRole();
  const canWrite = useCan()("maintenance", "write");
  const { data: eq, error, mutate } = useSWR<Equipment>(valid ? `/maintenance/equipment/${id}` : null);
  const { data: h, error: hErr, mutate: mutateH } = useSWR<History>(valid ? `/maintenance/equipment/${id}/history` : null);
  const [editing, setEditing] = useState(false);
  const [defect, setDefect] = useState(false);
  const [upload, setUpload] = useState(false);

  if (!valid) return <ErrorState error={new Error("Uskuna topilmadi.")} />;
  if (error) return <ErrorState error={error} />;
  if (!eq) return <Loading />;
  const st = EQUIPMENT_STATUS[eq.status];

  const woCols: Column<History["work_orders"][number]>[] = [
    { key: "n", header: "Raqam", render: (w) => <span className="font-mono text-[12.5px] text-ink">{w.number}</span> },
    { key: "t", header: "Ish", render: (w) => <div className="min-w-[180px]"><div className="font-medium text-ink">{w.title}</div>
      <div className="text-[12px] text-muted">{WO_KINDS[w.kind] ?? w.kind}</div></div> },
    { key: "s", header: "Holat", render: (w) => <Badge tone={WO_STATUS[w.status] ?? "neutral"} dot>{w.status_label}</Badge> },
    { key: "a", header: "Ijrochi", render: (w) => w.assignee ?? <span className="text-faint">—</span> },
    { key: "h", header: "Mehnat", align: "right", render: (w) => (w.labor_hours ? `${num(w.labor_hours, 1)} soat` : "—") },
    { key: "d", header: "Yopilgan", align: "right", render: (w) => <span className="whitespace-nowrap">{w.closed_at ? dateOnly(w.closed_at) : <span className="text-faint">ochiq</span>}</span> },
  ];
  const defCols: Column<History["defects"][number]>[] = [
    { key: "n", header: "Raqam", render: (d) => <span className="font-mono text-[12.5px] text-ink">{d.number}</span> },
    { key: "t", header: "Nuqson", render: (d) => <span className="font-medium text-ink">{d.title}</span> },
    { key: "sv", header: "Jiddiylik", render: (d) => { const s = DEFECT_SEVERITY[d.severity]; return <Badge tone={s?.tone ?? "neutral"}>{s?.label ?? d.severity}</Badge>; } },
    { key: "s", header: "Holat", render: (d) => <Badge tone={DEFECT_STATUS[d.status] ?? "neutral"} dot>{DEFECT_STATUS_LABEL[d.status] ?? d.status}</Badge> },
    { key: "r", header: "Qayd etilgan", align: "right", render: (d) => <span className="whitespace-nowrap">{dt(d.reported_at)}</span> },
  ];

  return (
    <>
      <Link href="/maintenance/equipment" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" aria-hidden /> Uskunalar reyestri
      </Link>

      <Card className="mb-6">
        <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[20px] font-semibold tracking-tight text-ink">{eq.code}</h2>
              <Badge tone={st?.tone ?? "neutral"} dot>{eq.status_label}</Badge>
              {eq.open_work_orders > 0 && <Badge tone="brand">{eq.open_work_orders} ochiq naryad</Badge>}
              {eq.open_defects > 0 && <Badge tone="warn">{eq.open_defects} ochiq nuqson</Badge>}
            </div>
            <p className="mt-0.5 text-[14px] text-ink-2">{eq.name}</p>
            <p className="text-[12.5px] text-muted">{eq.kind_label} · {eq.location}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canWrite && <Button icon={<TriangleAlert className="size-4" />} onClick={() => setDefect(true)}>Nuqson qayd etish</Button>}
            {manager && <Button icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Tahrirlash</Button>}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Pasport" />
            <CardBody className="divide-y divide-line pt-0">
              <KV label="Turi" value={eq.kind_label} />
              <KV label="Ishlab chiqaruvchi" value={eq.manufacturer || "—"} />
              <KV label="Modeli" value={eq.model_name || "—"} />
              <KV label="Zavod raqami" value={eq.serial || "—"} mono />
              <KV label="Foydalanishga topshirilgan" value={dateOnly(eq.commissioned_on)} />
              <KV label="Ishlagan soat" value={`${num(eq.operating_hours, 0)} soat`} />
              <KV label="SCADA agregati" value={eq.scada_unit ? <Link className="text-brand hover:text-brand-ink" href={`/scada/units/${eq.scada_unit}`}>{eq.scada_unit_code}</Link> : "—"} />
              {eq.notes && <p className="pt-3 text-[13px] leading-5 text-ink-2 whitespace-pre-line">{eq.notes}</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Hujjatlar" subtitle="Pasport, sxemalar, dalolatnomalar"
              actions={manager && <Button size="sm" icon={<Upload className="size-3.5" />} onClick={() => setUpload(true)}>Yuklash</Button>} />
            {hErr ? <ErrorState error={hErr} /> : !h ? <Loading /> : h.documents.length === 0 ? <Empty>Hujjat yuklanmagan</Empty> : (
              <ul className="divide-y divide-line border-t border-line">
                {h.documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                    <FileText className="size-4 shrink-0 text-faint" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium text-ink">{d.title}</div>
                      <div className="truncate text-[12px] text-muted" title={`SHA-256: ${d.sha256}`}>{d.uploaded_by_name} · {dt(d.uploaded_at)}</div>
                    </div>
                    <a href={`/api/maintenance/equipment/${eq.id}/documents/${d.id}`} download
                      className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium text-ink-2 hover:bg-subtle" aria-label={`${d.title} — yuklab olish`}>
                      <Download className="size-3.5" aria-hidden /> Yuklab olish
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">
          <Card>
            <CardHeader title="PPR rejalari" actions={<Link href="/maintenance/ppr" className="text-[13px] font-medium text-brand hover:text-brand-ink">PPR jadvali</Link>} />
            {hErr ? <ErrorState error={hErr} /> : !h ? <Loading /> : h.plans.length === 0 ? <Empty>Faol PPR rejasi yo&apos;q</Empty> : (
              <ul className="divide-y divide-line border-t border-line">
                {h.plans.map((p) => {
                  const s = PPR_STATUS[p.status] ?? PPR_STATUS.ok;
                  const left = p.hours_left != null ? `${num(p.hours_left, 0)} soat qoldi` : p.days_left != null ? `${num(p.days_left, 0)} kun qoldi` : "";
                  return (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                      <div className="min-w-0"><div className="text-[13.5px] font-medium text-ink">{p.title}</div>
                        <div className="text-[12px] text-muted tabular">Keyingi: {p.next_due_hours != null ? `${num(p.next_due_hours, 0)} soat (≈ ${dateOnly(p.next_due_date)})` : dateOnly(p.next_due_date)}</div></div>
                      <div className="flex items-center gap-3"><span className={`text-[12.5px] tabular ${p.status === "overdue" ? "text-bad" : "text-muted"}`}>{left}</span>
                        <Badge tone={s.tone} dot>{s.label}</Badge></div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Ta'mir tarixi" subtitle="Oxirgi 100 ta naryad" />
            <Table columns={woCols} rows={h?.work_orders} error={hErr} rowKey={(w) => w.id}
              onRowClick={(w) => router.push(`/maintenance/work-orders/${w.id}`)} empty="Naryadlar yo'q" />
          </Card>

          <Card>
            <CardHeader title="Nuqsonlar" />
            <Table columns={defCols} rows={h?.defects} error={hErr} rowKey={(d) => d.id} empty="Nuqson qayd etilmagan" />
          </Card>
        </div>
      </div>

      {editing && <EquipmentForm item={eq} onClose={() => setEditing(false)} onDone={(r) => { setEditing(false); mutate(r); }} />}
      <DefectForm open={defect} equipmentId={eq.id} onClose={() => setDefect(false)} onCreated={() => { mutate(); mutateH(); }} />
      {upload && <UploadModal eqId={eq.id} onClose={() => setUpload(false)} onDone={() => { setUpload(false); mutateH(); }} />}
    </>
  );
}

const DOC_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

function UploadModal({ eqId, onClose, onDone }: { eqId: number; onClose: () => void; onDone: () => void }) {
  const { run, busy, error, fieldErrors } = useAction();
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const pick = (f?: File) => {
    setFileErr("");
    if (!f) return setFile(null);
    if (!DOC_TYPES.includes(f.type)) { setFileErr("Faqat PDF, JPG, PNG yoki WEBP fayl."); setFile(null); if (ref.current) ref.current.value = ""; return; }
    if (f.size > MAX_FILE) { setFileErr("Fayl hajmi 5 MB dan oshmasligi kerak."); setFile(null); if (ref.current) ref.current.value = ""; return; }
    setFile(f);
    if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, "").slice(0, 150));
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData();
    fd.append("title", title.trim());
    fd.append("file", file);
    const r = await run("up", () => api(`/maintenance/equipment/${eqId}/documents`, { body: fd }), "Hujjat yuklandi");
    if (r) onDone();
  };
  return (
    <Modal open onClose={onClose} title="Hujjat yuklash" description="Fayl turi va hajmi serverda ham tekshiriladi; yaxlitlik uchun SHA-256 saqlanadi."
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="doc-form" icon={<Upload className="size-4" />} loading={busy === "up"} disabled={!file || !title.trim()}>Yuklash</Button>
      </>}>
      <form id="doc-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} />
        <Input label="Hujjat nomi" required maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} error={fieldErrors.title} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="doc-file" className="text-[13px] font-medium text-ink-2">Fayl<span className="ml-0.5 text-bad" aria-hidden>*</span></label>
          <input ref={ref} id="doc-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => pick(e.target.files?.[0])}
            className="text-[13px] text-ink-2 file:mr-3 file:h-9 file:cursor-pointer file:rounded-[10px] file:border file:border-line-strong file:bg-surface file:px-3 file:text-[13px] file:font-medium file:text-ink hover:file:bg-subtle" />
          <p className={`text-[12.5px] ${fileErr || fieldErrors.file ? "text-bad" : "text-muted"}`}>{fileErr || fieldErrors.file || "PDF, JPG, PNG yoki WEBP · 5 MB gacha"}</p>
        </div>
      </form>
    </Modal>
  );
}
