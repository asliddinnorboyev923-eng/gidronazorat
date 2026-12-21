"use client";

import { Printer, TicketPlus, TriangleAlert } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import {
  Badge, Button, Card, Checkbox, Input, Modal, Notice, Segmented, Table, Textarea, type Column,
} from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dt, isoToLocalInput, localInputToISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { ConfirmModal, EmployeeSelect, FormModal, Pager } from "../../hr/_components/common";
import { VISITOR_STATE, type Visitor, type VisitorCreated, type Zone } from "../_components/types";

const PAGE = 50;

export default function VisitorsPage() {
  const canWrite = useCan()("access", "write");
  const [view, setView] = useState<"active" | "all">("active");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<VisitorCreated | null>(null);
  const [revoking, setRevoking] = useState<Visitor | null>(null);
  const { data, error, mutate } = useSWR<Paged<Visitor>>(
    "/access/visitors" + qs({ state: view === "active" ? "active" : undefined, page, page_size: PAGE }));

  const columns: Column<Visitor>[] = [
    { key: "no", header: "Ruxsatnoma", render: (v) => <span className="font-mono text-[12.5px] text-ink">{v.number}</span> },
    { key: "name", header: "F.I.Sh. / tashkilot", render: (v) => (
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-medium text-ink">{v.full_name}
          {v.is_contractor && <Badge tone="brand">Pudratchi</Badge>}</div>
        <div className="text-[12px] text-muted">{v.organization}</div>
      </div>
    ) },
    { key: "purpose", header: "Maqsad", className: "max-w-64", render: (v) => <span className="text-ink-2">{v.purpose}</span> },
    { key: "host", header: "Kutib oluvchi", render: (v) => v.host_name },
    { key: "zones", header: "Zonalar", render: (v) => (
      <div className="flex max-w-72 flex-wrap gap-1">{v.zone_names.map((z) => <Badge key={z} tone="neutral">{z}</Badge>)}</div>
    ) },
    { key: "valid", header: "Amal qiladi", render: (v) => (
      <div className="tabular text-[12.5px] whitespace-nowrap">{dt(v.valid_from)}<div className="text-muted">— {dt(v.valid_to)}</div></div>
    ) },
    { key: "state", header: "Holat", render: (v) => { const s = VISITOR_STATE[v.state]; return <Badge tone={s.tone} dot>{s.label}</Badge>; } },
    ...(canWrite ? [{ key: "act", header: "", align: "right" as const, render: (v: Visitor) => (v.state === "active" || v.state === "upcoming") && (
      <Button size="sm" variant="ghost" className="text-bad" onClick={() => setRevoking(v)}>Bekor qilish</Button>
    ) }] : []),
  ];

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-4 border-b border-line">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Vaqtinchalik ruxsatnomalar</h2>
            <p className="text-[13px] text-muted">Mehmon — ko&apos;pi bilan 1 kun, pudratchi — 90 kun. Xavfli zonalarga mustaqil ruxsat berilmaydi.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Ro'yxat" value={view} onChange={(v) => { setView(v); setPage(1); }} options={[
              { value: "active", label: "Amaldagi" }, { value: "all", label: "Barchasi" },
            ]} />
            {canWrite && <Button variant="primary" icon={<TicketPlus className="size-4" />} onClick={() => setCreating(true)}>Ruxsatnoma berish</Button>}
          </div>
        </div>
        <Table columns={columns} rows={data?.results} rowKey={(v) => v.id} error={error}
          empty={view === "active" ? "Hozir amaldagi ruxsatnoma yo'q" : "Ruxsatnomalar yo'q"} />
        <Pager page={page} count={data?.count} pageSize={PAGE} onPage={setPage} />
      </Card>

      {creating && <CreateModal onClose={() => setCreating(false)} onDone={(v) => { mutate(); setCreated(v); }} />}
      {created && <QrModal v={created} onClose={() => setCreated(null)} />}
      {revoking && <RevokeModal v={revoking} onClose={() => setRevoking(null)} onDone={() => mutate()} />}
    </>
  );
}

function CreateModal({ onClose, onDone }: { onClose: () => void; onDone: (v: VisitorCreated) => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const { data: zones } = useSWR<Zone[]>("/access/zones");
  const [f, setF] = useState(() => {
    const now = new Date();
    return {
      full_name: "", organization: "", purpose: "", is_contractor: false, host: "",
      valid_from: isoToLocalInput(now), valid_to: isoToLocalInput(new Date(now.getTime() + 8 * 3600000)),
    };
  });
  const [zoneIds, setZoneIds] = useState<number[]>([]);
  const [localErr, setLocalErr] = useState("");
  const allowed = (zones ?? []).filter((z) => !z.hazardous && !z.is_perimeter);
  const perimeter = (zones ?? []).filter((z) => z.is_perimeter);
  const set = (k: "full_name" | "organization" | "purpose" | "valid_from" | "valid_to") =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const span = new Date(localInputToISO(f.valid_to)).getTime() - new Date(localInputToISO(f.valid_from)).getTime();
    const limit = (f.is_contractor ? 90 : 1) * 86400000;
    if (span <= 0) { setLocalErr("Tugash vaqti boshlanishdan keyin bo'lishi kerak."); return; }
    if (span > limit) { setLocalErr(f.is_contractor ? "Pudratchi ruxsatnomasi 90 kundan oshmasligi kerak." : "Mehmon ruxsatnomasi 1 kundan oshmasligi kerak."); return; }
    setLocalErr("");
    const r = await run("create", () => api<VisitorCreated>("/access/visitors", {
      body: { ...f, host: Number(f.host), zones: zoneIds, valid_from: localInputToISO(f.valid_from), valid_to: localInputToISO(f.valid_to) },
    }), "Ruxsatnoma berildi");
    if (r) { onClose(); onDone(r); }
  }

  return (
    <FormModal title="Ruxsatnoma berish" description="Mehmon yoki pudratchi uchun vaqtinchalik QR ruxsatnoma" wide
      onClose={onClose} onSubmit={submit} submitLabel="Ruxsatnoma berish" busy={busy === "create"} error={localErr || error}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label="F.I.Sh." required maxLength={150} value={f.full_name} onChange={set("full_name")} error={fieldErrors.full_name} />
        <Input label="Tashkilot" required maxLength={150} value={f.organization} onChange={set("organization")} error={fieldErrors.organization} />
      </div>
      <Textarea label="Tashrif maqsadi" required maxLength={200} value={f.purpose} onChange={set("purpose")} error={fieldErrors.purpose}
        className="[&_textarea]:min-h-16" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <EmployeeSelect label="Kutib oluvchi xodim" value={f.host} onChange={(v) => setF({ ...f, host: v })} error={fieldErrors.host} />
        <div className="pt-7">
          <Checkbox label="Pudratchi tashkilot xodimi" hint="Ruxsatnoma 90 kungacha beriladi (mehmon — 1 kun)"
            checked={f.is_contractor} onChange={(v) => setF({ ...f, is_contractor: v })} />
        </div>
        <Input label="Boshlanish" type="datetime-local" required value={f.valid_from} onChange={set("valid_from")} error={fieldErrors.valid_from} />
        <Input label="Tugash" type="datetime-local" required value={f.valid_to} min={f.valid_from} onChange={set("valid_to")}
          error={fieldErrors.valid_to} hint={f.is_contractor ? "Ko'pi bilan 90 kun" : "Ko'pi bilan 1 kun"} />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Ruxsat etilgan zonalar</legend>
        <p className="text-[12.5px] text-muted">
          {perimeter.length ? `${perimeter.map((z) => z.name).join(", ")} avtomatik qo'shiladi. ` : ""}
          Xavfli zonalar ro&apos;yxatda yo&apos;q — u yerga faqat kuzatuvchi xodim bilan kiriladi.
        </p>
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-line p-3 sm:grid-cols-2">
          {allowed.length === 0 && <span className="text-[13px] text-muted">{zones ? "Qo'shimcha zona yo'q" : "Yuklanmoqda…"}</span>}
          {allowed.map((z) => (
            <Checkbox key={z.id} label={z.name} checked={zoneIds.includes(z.id)}
              onChange={(on) => setZoneIds(on ? [...zoneIds, z.id] : zoneIds.filter((x) => x !== z.id))} />
          ))}
        </div>
        {fieldErrors.zones && <p className="text-[12.5px] text-bad">{fieldErrors.zones}</p>}
      </fieldset>
    </FormModal>
  );
}

const PRINT_CSS = `@media print {
  body * { visibility: hidden !important; }
  .gn-pass, .gn-pass * { visibility: visible !important; }
  .gn-pass { position: fixed; left: 0; top: 0; width: 100%; padding: 24px; }
  dialog::backdrop { background: transparent !important; }
}`;

function QrModal({ v, onClose }: { v: VisitorCreated; onClose: () => void }) {
  const src = `data:image/svg+xml;utf8,${encodeURIComponent(v.qr_svg)}`;
  return (
    <Modal open onClose={onClose} title="Ruxsatnoma tayyor" description={v.number}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Yopish</Button>
        <Button variant="primary" icon={<Printer className="size-4" />} onClick={() => window.print()}>Chop etish</Button>
      </>}>
      <style>{PRINT_CSS}</style>
      <Notice tone="warn" icon={<TriangleAlert className="size-4" />}>
        QR kod faqat hozir ko&apos;rsatiladi — bazada faqat uning xeshi saqlanadi, keyin qayta olib bo&apos;lmaydi. Uni chop eting yoki mehmonga topshiring.
      </Notice>
      <div className="gn-pass mt-4 flex flex-col items-center gap-3 rounded-xl border border-line p-5 text-center">
        <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
          {v.is_contractor ? "Pudratchi ruxsatnomasi" : "Mehmon ruxsatnomasi"}
        </div>
        <div className="font-mono text-[15px] font-semibold text-ink">{v.number}</div>
        {/* eslint-disable-next-line @next/next/no-img-element -- backend generatsiya qilgan SVG, data URL */}
        <img src={src} alt={`${v.number} QR kodi`} width={208} height={208} className="size-52" />
        <div>
          <div className="text-[16px] font-semibold text-ink">{v.full_name}</div>
          <div className="text-[13px] text-muted">{v.organization}</div>
        </div>
        <div className="w-full divide-y divide-line text-left text-[13px]">
          <div className="flex justify-between gap-3 py-1.5"><span className="text-muted">Amal qiladi</span><span className="tabular text-right">{dt(v.valid_from)} — {dt(v.valid_to)}</span></div>
          <div className="flex justify-between gap-3 py-1.5"><span className="text-muted">Kutib oluvchi</span><span className="text-right">{v.host_name}</span></div>
          <div className="flex justify-between gap-3 py-1.5"><span className="text-muted">Zonalar</span><span className="text-right">{v.zone_names.join(", ")}</span></div>
        </div>
      </div>
    </Modal>
  );
}

function RevokeModal({ v, onClose, onDone }: { v: Visitor; onClose: () => void; onDone: () => void }) {
  const { run, busy, error } = useAction();
  async function confirm() {
    const r = await run("revoke", () => api(`/access/visitors/${v.id}/revoke`, { body: {} }), `Ruxsatnoma ${v.number} bekor qilindi`);
    if (r) { onDone(); onClose(); }
  }
  return (
    <ConfirmModal title="Ruxsatnomani bekor qilish" description={`${v.number} · ${v.full_name}`} confirmLabel="Bekor qilish"
      onConfirm={confirm} onClose={onClose} busy={busy === "revoke"} error={error}>
      <p>QR kod darhol ishlamay qoladi va mehmon turniketdan o&apos;ta olmaydi. Bu amalni qaytarib bo&apos;lmaydi —
        kerak bo&apos;lsa yangi ruxsatnoma beriladi.</p>
    </ConfirmModal>
  );
}
