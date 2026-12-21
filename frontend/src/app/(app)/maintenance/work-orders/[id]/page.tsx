"use client";

import { ArrowLeft, Package, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardBody, CardHeader, type Column, ErrorState, FormError, Input, KV, Loading, Modal, Select, Table } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { dt, duration, money, num } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { QUALIFICATIONS, WO_STATUS } from "@/lib/labels";
import { EventChain } from "../../_components/EventChain";
import { qty, WorkOrderActions } from "../../_components/WorkOrderActions";
import { type Defect, type Part, PriorityBadge, toNum, type WOPart, type WorkOrderDetail } from "../../_components/shared";

export default function WorkOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data: wo, error, mutate } = useSWR<WorkOrderDetail>(/^\d+$/.test(id) ? `/maintenance/work-orders/${id}` : null,
    { refreshInterval: 20000 });
  const [partEdit, setPartEdit] = useState<WOPart | "new" | null>(null);
  const { data: defect } = useSWR<Defect>(wo?.defect ? `/maintenance/defects/${wo.defect}` : null);

  if (!/^\d+$/.test(id)) return <ErrorState error={new Error("Naryad topilmadi.")} />;
  if (error) return <ErrorState error={error} />;
  if (!wo) return <Loading />;

  const status = WO_STATUS[wo.status] ?? "neutral";
  const total = toNum(wo.parts_cost) + toNum(wo.labor_cost);
  const downtimeSec = wo.downtime_start
    ? Math.round(((wo.downtime_end ? new Date(wo.downtime_end).getTime() : Date.now()) - new Date(wo.downtime_start).getTime()) / 1000)
    : null;

  const partCols: Column<WOPart>[] = [
    { key: "part", header: "Qism", render: (p) => (
      <div><div className="font-medium text-ink">{p.part_name}</div><div className="font-mono text-[12px] text-muted">{p.part_code}</div></div>
    ) },
    { key: "planned", header: "Rejada", align: "right", render: (p) => `${qty(p.quantity_planned)} ${p.uom}` },
    { key: "used", header: "Sarflangan", align: "right", render: (p) => (p.quantity_used != null ? `${qty(p.quantity_used)} ${p.uom}` : <span className="text-faint">—</span>) },
    { key: "stock", header: "Omborda", align: "right", render: (p) => {
      const short = toNum(p.in_stock) < toNum(p.quantity_used ?? p.quantity_planned) && !["closed", "cancelled"].includes(wo.status);
      return <span className={short ? "font-medium text-bad" : ""}>{qty(p.in_stock)} {p.uom}{short && <span className="block text-[11.5px]">yetarli emas</span>}</span>;
    } },
    ...(wo.can.edit_parts ? [{ key: "edit", header: <span className="sr-only">Amal</span>, align: "right" as const, render: (p: WOPart) => (
      <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setPartEdit(p)} aria-label={`${p.part_name} miqdorini o'zgartirish`}>
        O&apos;zgartirish
      </Button>
    ) }] : []),
  ];

  return (
    <>
      <Link href="/maintenance" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" aria-hidden /> Naryadlar
      </Link>

      <Card className="mb-6">
        <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
              <span className="font-mono text-ink-2">{wo.number}</span>
              <span aria-hidden>·</span><span>yaratildi {dt(wo.created_at)}</span>
              {wo.source !== "manual" && <><span aria-hidden>·</span><span>manba: {wo.source === "scada" ? "SCADA avariyasi" : "PPR rejasi"}</span></>}
            </div>
            <h2 className="mt-1 text-[20px] font-semibold leading-7 tracking-tight text-ink">{wo.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone={status} dot>{wo.status_label}</Badge>
              <Badge tone={wo.kind === "emergency" ? "bad" : "neutral"}>{wo.kind_label}</Badge>
              <span className="mx-1 h-4 w-px bg-line" aria-hidden />
              <PriorityBadge value={wo.priority} />
              {wo.overdue && <Badge tone="bad">Muddati o&apos;tgan</Badge>}
            </div>
          </div>
          <Link href={`/maintenance/equipment/${wo.equipment}`}
            className="shrink-0 rounded-xl border border-line px-4 py-2.5 hover:border-line-strong hover:bg-subtle/40">
            <div className="text-[12px] text-muted">Uskuna</div>
            <div className="text-[15px] font-semibold text-ink">{wo.equipment_code}</div>
            <div className="max-w-[240px] truncate text-[12.5px] text-muted">{wo.equipment_name}</div>
          </Link>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">
          <Card>
            <CardHeader title="Ish tavsifi" subtitle={wo.defect_number ? `Nuqson ${wo.defect_number} asosida` : undefined} />
            <CardBody className="flex flex-col gap-4">
              <p className="whitespace-pre-line text-[14px] leading-6 text-ink-2">{wo.description || <span className="text-faint">Tavsif kiritilmagan</span>}</p>
              {defect?.has_photo && (
                <a href={`/api/maintenance/defects/${defect.id}/photo`} target="_blank" rel="noopener noreferrer"
                  className="group flex w-fit items-center gap-3 rounded-xl border border-line p-2 pr-4 hover:border-line-strong">
                  {/* eslint-disable-next-line @next/next/no-img-element -- fayl avtorizatsiya bilan API orqali beriladi */}
                  <img src={`/api/maintenance/defects/${defect.id}/photo`} alt="" className="size-16 rounded-lg object-cover" />
                  <span className="text-[13px]"><span className="block font-medium text-ink group-hover:text-brand">Nuqson rasmi</span>
                    <span className="text-muted">{defect.reported_by_name ?? "Tizim"} · {dt(defect.reported_at)}</span></span>
                </a>
              )}
              {wo.completion_notes && (
                <div className="rounded-xl bg-subtle px-4 py-3">
                  <div className="text-[12px] font-semibold uppercase tracking-[0.05em] text-muted">Bajarilgan ish</div>
                  <p className="mt-1 whitespace-pre-line text-[14px] leading-6 text-ink">{wo.completion_notes}</p>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Hodisa zanjiri" subtitle="Modullararo ssenariy: signal → tahlil → naryad → ijrochi → ruxsat → yo'qotish" />
            <CardBody><EventChain events={wo.events} /></CardBody>
          </Card>

          <Card>
            <CardHeader title="Ehtiyot qismlar" subtitle="Rezerv naryad yopilganda ombordan hisobdan chiqariladi"
              actions={wo.can.edit_parts && (
                <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setPartEdit("new")}>Qism qo&apos;shish</Button>
              )} />
            <Table columns={partCols} rows={wo.parts} rowKey={(p) => p.id} loading={false}
              empty={<span className="flex items-center gap-2"><Package className="size-4" aria-hidden /> Qism rejalashtirilmagan</span>} />
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Amallar" />
            <CardBody><WorkOrderActions wo={wo} onDone={(r) => mutate(r, { revalidate: true })} /></CardBody>
          </Card>

          <Card>
            <CardHeader title="Asosiy ma'lumotlar" />
            <CardBody className="divide-y divide-line pt-0">
              <KV label="Ijrochi" value={wo.assignee_name ?? <span className="text-faint">Tayinlanmagan</span>} />
              <KV label="Malaka" value={wo.required_qualification ? QUALIFICATIONS[wo.required_qualification] ?? wo.required_qualification : "Talab qilinmaydi"} />
              <KV label="Muddat" value={<span className={wo.overdue ? "text-bad" : ""}>{dt(wo.due_at)}</span>} />
              <KV label="Boshlangan" value={dt(wo.started_at)} />
              <KV label="Bajarilgan" value={dt(wo.completed_at)} />
              <KV label={wo.status === "cancelled" ? "Bekor qilingan" : "Yopilgan"} value={dt(wo.closed_at)} />
              <KV label="Mehnat sarfi" value={wo.labor_hours ? `${num(wo.labor_hours, 1)} soat` : "—"} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="To'xtash va xarajat" subtitle={wo.status === "closed" ? "Yopilganda hisoblangan" : "Naryad yopilganda yakuniy hisoblanadi"} />
            <CardBody className="divide-y divide-line pt-0">
              <KV label="To'xtash boshlanishi" value={dt(wo.downtime_start)} />
              <KV label="To'xtash tugashi" value={wo.downtime_start && !wo.downtime_end ? <span className="text-warn">davom etmoqda</span> : dt(wo.downtime_end)} />
              {downtimeSec !== null && <KV label="To'xtash davomiyligi" value={duration(downtimeSec)} />}
              <KV label="Ishlab chiqarish yo'qotishi" value={wo.energy_loss_mwh != null ? `${num(wo.energy_loss_mwh, 2)} MVt·soat` : "—"} />
              <KV label="Yo'qotish qiymati" value={wo.energy_loss_uzs != null ? money(wo.energy_loss_uzs) : "—"} />
              <KV label="Qismlar narxi" value={money(wo.parts_cost)} />
              <KV label="Mehnat haqi" value={money(wo.labor_cost)} />
              <div className="flex items-baseline justify-between gap-3 pt-3 text-[14px]">
                <span className="font-medium text-ink-2">Ta&apos;mir xarajati jami</span>
                <span className="font-semibold tabular text-ink">{money(total)}</span>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      {partEdit && (
        <PartModal woId={wo.id} line={partEdit === "new" ? null : partEdit} exclude={wo.parts.map((p) => p.part)}
          onClose={() => setPartEdit(null)} onDone={(r) => { setPartEdit(null); mutate(r, { revalidate: true }); }} />
      )}
    </>
  );
}

function PartModal({ woId, line, exclude, onClose, onDone }: {
  woId: number; line: WOPart | null; exclude: number[]; onClose: () => void; onDone: (wo: WorkOrderDetail) => void;
}) {
  const { data: parts } = useSWR<Paged<Part>>(line ? null : "/maintenance/parts?page_size=200");
  const { run, busy, error, fieldErrors } = useAction();
  const [part, setPart] = useState(line ? String(line.part) : "");
  const [quantity, setQuantity] = useState(line ? String(toNum(line.quantity_planned)) : "1");
  const chosen = parts?.results.find((p) => String(p.id) === part);

  const save = async (q: number) => {
    const r = await run(q > 0 ? "part" : "remove", () => api<WorkOrderDetail>(`/maintenance/work-orders/${woId}/parts`, { body: { part: Number(part), quantity: q } }),
      q > 0 ? "Qism rezervlandi" : "Qism olib tashlandi");
    if (r) onDone(r);
  };

  return (
    <Modal open onClose={onClose} title={line ? "Qism miqdorini o'zgartirish" : "Qism qo'shish"}
      description="Ombordagi mavjud miqdor tekshiriladi; yetmasa ogohlantirish yuboriladi."
      footer={<>
        {line && <Button variant="ghost" className="mr-auto text-bad hover:bg-bad-soft" onClick={() => save(0)} loading={busy === "remove"}>Olib tashlash</Button>}
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" onClick={() => save(toNum(quantity))} loading={busy === "part"} disabled={!part || toNum(quantity) <= 0}>Saqlash</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} />
        {line ? (
          <div className="rounded-xl bg-subtle px-4 py-3 text-[13.5px]">
            <div className="font-medium text-ink">{line.part_name}</div>
            <div className="text-muted">{line.part_code} · omborda {qty(line.in_stock)} {line.uom}</div>
          </div>
        ) : (
          <Select label="Qism" required value={part} onChange={(e) => setPart(e.target.value)} placeholder={parts ? "Tanlang" : "Yuklanmoqda…"}
            error={fieldErrors.part}
            options={(parts?.results ?? []).filter((p) => !exclude.includes(p.id))
              .map((p) => ({ value: p.id, label: `${p.code} — ${p.name} (mavjud ${qty(p.available)} ${p.uom})` }))} />
        )}
        <Input label={`Miqdor${line ? `, ${line.uom}` : chosen ? `, ${chosen.uom}` : ""}`} type="number" inputMode="decimal" min={0} step="any" required
          value={quantity} onChange={(e) => setQuantity(e.target.value)} error={fieldErrors.quantity}
          hint={chosen && toNum(quantity) > toNum(chosen.available) ? `Mavjud ${qty(chosen.available)} ${chosen.uom} — yetarli emas, buyurtma kerak bo'ladi` : undefined} />
      </div>
    </Modal>
  );
}
