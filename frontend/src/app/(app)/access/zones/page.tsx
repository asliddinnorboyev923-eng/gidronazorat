"use client";

import { Copy, CreditCard, KeyRound, Plus, ShieldPlus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import {
  Badge, Button, Card, CardHeader, Checkbox, Input, Modal, Notice, Select, Table, Textarea, useToast, type Column,
} from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { ago, dt, isoToLocalInput, localInputToISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { CATEGORIES, QUALIFICATIONS } from "@/lib/labels";
import { ConfirmModal, EmployeeSelect, FormModal, Pager } from "../../hr/_components/common";
import { options } from "../../hr/_components/types";
import { CREDENTIAL_KINDS, DEVICE_KINDS, type Credential, type Device, type Grant, type Zone } from "../_components/types";

export default function ZonesPage() {
  const canWrite = useCan()("access", "write");
  const { data: zones, error: zErr, mutate: mutateZones } = useSWR<Zone[]>("/access/zones");
  const [rulesFor, setRulesFor] = useState<Zone | null>(null);
  const [addZone, setAddZone] = useState(false);

  const columns: Column<Zone>[] = [
    { key: "name", header: "Zona", render: (z) => (
      <div><div className="font-medium text-ink">{z.name}</div><div className="font-mono text-[11.5px] text-muted">{z.code}</div></div>
    ) },
    { key: "type", header: "Turi", render: (z) => (
      <div className="flex flex-wrap items-center gap-1.5">
        {z.is_perimeter && <Badge tone="brand">Perimetr (tabel)</Badge>}
        {z.hazardous ? <Badge tone="bad" dot>Xavfli zona</Badge> : !z.is_perimeter && <Badge tone="neutral">Oddiy</Badge>}
      </div>
    ) },
    { key: "qual", header: "Talab qilinadigan ruxsatnoma", render: (z) => z.hazardous
      ? <span className="text-ink-2">{z.required_qualification_label || QUALIFICATIONS[z.required_qualification]}</span>
      : <span className="text-faint">—</span> },
    { key: "rules", header: "Doimiy ruxsat (toifalar)", render: (z) => z.is_perimeter
      ? <span className="text-[12.5px] text-muted">Barcha faol xodimlar</span>
      : z.rules.length === 0 ? <span className="text-[12.5px] text-muted">Faqat individual ruxsat bilan</span> : (
        <div className="flex max-w-md flex-wrap gap-1">{z.rules.map((c) => <Badge key={c} tone="neutral">{CATEGORIES[c] ?? c}</Badge>)}</div>
      ) },
    ...(canWrite ? [{ key: "act", header: "", align: "right" as const, render: (z: Zone) => !z.is_perimeter && (
      <Button size="sm" variant="ghost" onClick={() => setRulesFor(z)}>Ruxsatlar</Button>
    ) }] : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Zonalar va toifaviy ruxsatlar"
          subtitle="Xavfli zonaga kirishda amaldagi attestatsiya ham tekshiriladi; muddati o'tgan xodim kira olmaydi"
          actions={canWrite && <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setAddZone(true)}>Zona qo&apos;shish</Button>} />
        <Table columns={columns} rows={zones} rowKey={(z) => z.id} error={zErr} empty="Zonalar yo'q" />
      </Card>

      <DevicesCard zones={zones ?? []} canWrite={canWrite} />

      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
        <GrantsCard zones={zones ?? []} canWrite={canWrite} />
        <CredentialsCard canWrite={canWrite} />
      </div>

      {rulesFor && <RulesModal zone={rulesFor} onClose={() => setRulesFor(null)} onDone={() => mutateZones()} />}
      {addZone && <ZoneModal onClose={() => setAddZone(false)} onDone={() => mutateZones()} />}
    </div>
  );
}

/* ---------- Zonalar ---------- */

function RulesModal({ zone, onClose, onDone }: { zone: Zone; onClose: () => void; onDone: () => void }) {
  const { run, busy, error } = useAction();
  const [cats, setCats] = useState<string[]>(zone.rules);
  async function submit() {
    const r = await run("rules", () => api(`/access/zones/${zone.id}/rules`, { body: { categories: cats } }), "Zona ruxsatlari saqlandi");
    if (r) { onDone(); onClose(); }
  }
  return (
    <FormModal title="Zonaga doimiy ruxsat" description={zone.name} onClose={onClose} onSubmit={submit} submitLabel="Saqlash"
      busy={busy === "rules"} error={error}>
      <p className="text-[13px] text-muted">Belgilangan toifadagi barcha faol xodimlar ushbu zonaga kira oladi. Boshqalarga individual ruxsat beriladi.</p>
      <div className="flex flex-col gap-2.5 rounded-xl border border-line p-3">
        {Object.entries(CATEGORIES).map(([c, label]) => (
          <Checkbox key={c} label={label} checked={cats.includes(c)} onChange={(on) => setCats(on ? [...cats, c] : cats.filter((x) => x !== c))} />
        ))}
      </div>
      {zone.hazardous && (
        <Notice tone="warn">Xavfli zona: toifa ruxsatiga qaramay, xodimda «{zone.required_qualification_label}» ruxsatnomasi amalda bo&apos;lishi shart.</Notice>
      )}
    </FormModal>
  );
}

function ZoneModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState({ code: "", name: "", is_perimeter: false, hazardous: false, required_qualification: "", capacity: "" });
  async function submit() {
    const r = await run("zone", () => api("/access/zones", { body: {
      ...f, required_qualification: f.hazardous ? f.required_qualification : "", capacity: f.capacity ? Number(f.capacity) : null,
    } }), "Zona qo'shildi");
    if (r) { onDone(); onClose(); }
  }
  return (
    <FormModal title="Zona qo'shish" onClose={onClose} onSubmit={submit} submitLabel="Qo'shish" busy={busy === "zone"} error={error}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input label="Kod" required maxLength={20} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })}
          error={fieldErrors.code} placeholder="MASH-ZAL" />
        <Input label="Nomi" required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })}
          error={fieldErrors.name} className="sm:col-span-2" />
      </div>
      <Input label="Sig'imi (kishi)" type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })}
        error={fieldErrors.capacity} hint="Ixtiyoriy" />
      <Checkbox label="Hudud chegarasi (perimetr)" hint="Bu zonadagi kirish-chiqish tabel uchun ish vaqti sifatida hisoblanadi"
        checked={f.is_perimeter} onChange={(v) => setF({ ...f, is_perimeter: v })} />
      <Checkbox label="Xavfli zona" hint="Kirish uchun amaldagi ruxsatnoma (attestatsiya) talab qilinadi; mehmonlarga ruxsat berilmaydi"
        checked={f.hazardous} onChange={(v) => setF({ ...f, hazardous: v })} />
      {f.hazardous && (
        <Select label="Talab qilinadigan ruxsatnoma" required value={f.required_qualification}
          onChange={(e) => setF({ ...f, required_qualification: e.target.value })} error={fieldErrors.required_qualification}
          placeholder="Tanlang" options={options(QUALIFICATIONS)} />
      )}
    </FormModal>
  );
}

/* ---------- Terminallar ---------- */

function DevicesCard({ zones, canWrite }: { zones: Zone[]; canWrite: boolean }) {
  const { data, error, mutate } = useSWR<Device[]>("/access/devices", { refreshInterval: 30000 });
  const [adding, setAdding] = useState(false);
  const [rotating, setRotating] = useState<Device | null>(null);
  const [key, setKey] = useState<{ title: string; key: string } | null>(null);

  const columns: Column<Device>[] = [
    { key: "code", header: "Terminal", render: (d) => (
      <div><div className="font-mono text-[12.5px] font-medium text-ink">{d.code}</div><div className="text-[12px] text-muted">{d.name}</div></div>
    ) },
    { key: "zone", header: "Zona", render: (d) => d.zone_name },
    { key: "kind", header: "Turi", render: (d) => d.kind_label },
    { key: "key", header: "Kalit prefiksi", render: (d) => <span className="font-mono text-[12px] text-muted">{d.key_prefix}…</span> },
    { key: "online", header: "Aloqa", render: (d) => !d.active ? <Badge tone="idle">O&apos;chirilgan</Badge>
      : d.online ? <Badge tone="ok" dot>Onlayn</Badge> : <Badge tone="bad" dot>Oflayn</Badge> },
    { key: "seen", header: "Oxirgi aloqa", render: (d) => (
      <span className="tabular text-[12.5px]" title={dt(d.last_seen, { seconds: true })}>{d.last_seen ? ago(d.last_seen) : "Hech qachon"}</span>
    ) },
    ...(canWrite ? [{ key: "act", header: "", align: "right" as const, render: (d: Device) => (
      <Button size="sm" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => setRotating(d)}>Kalitni yangilash</Button>
    ) }] : []),
  ];

  return (
    <Card>
      <CardHeader title="Terminallar" subtitle="Turniket, karta o'quvchi, QR va Face ID. Har bir terminal o'z kaliti bilan autentifikatsiyadan o'tadi"
        actions={canWrite && <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Terminal qo&apos;shish</Button>} />
      <Table columns={columns} rows={data} rowKey={(d) => d.id} error={error} empty="Terminallar ro'yxatga olinmagan"
        rowClassName={(d) => (d.active && !d.online ? "bg-bad-soft/30" : "")} />
      {adding && <DeviceModal zones={zones} onClose={() => setAdding(false)}
        onDone={(d) => { mutate(); setKey({ title: `${d.code} terminali qo'shildi`, key: d.api_key }); }} />}
      {rotating && <RotateModal d={rotating} onClose={() => setRotating(null)}
        onDone={(k) => { mutate(); setKey({ title: `${rotating.code}: yangi kalit`, key: k }); }} />}
      {key && <KeyModal title={key.title} apiKey={key.key} onClose={() => setKey(null)} />}
    </Card>
  );
}

function DeviceModal({ zones, onClose, onDone }: { zones: Zone[]; onClose: () => void; onDone: (d: Device & { api_key: string }) => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState({ code: "", name: "", zone: "", kind: "" });
  async function submit() {
    const r = await run("dev", () => api<Device & { api_key: string }>("/access/devices", { body: { ...f, zone: Number(f.zone) } }), "Terminal qo'shildi");
    if (r) { onClose(); onDone(r); }
  }
  return (
    <FormModal title="Terminal qo'shish" onClose={onClose} onSubmit={submit} submitLabel="Qo'shish va kalit olish" busy={busy === "dev"} error={error}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input label="Kod" required maxLength={20} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} error={fieldErrors.code} placeholder="T-KPP-2" />
        <Input label="Nomi" required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} error={fieldErrors.name} className="sm:col-span-2" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select label="Zona" required value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })} error={fieldErrors.zone}
          placeholder="Tanlang" options={zones.map((z) => ({ value: z.id, label: z.name }))} />
        <Select label="Turi" required value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} error={fieldErrors.kind}
          placeholder="Tanlang" options={options(DEVICE_KINDS)} />
      </div>
    </FormModal>
  );
}

function RotateModal({ d, onClose, onDone }: { d: Device; onClose: () => void; onDone: (key: string) => void }) {
  const { run, busy, error } = useAction();
  async function confirm() {
    const r = await run("rot", () => api<{ api_key: string }>(`/access/devices/${d.id}/rotate-key`, { body: {} }), "Kalit yangilandi");
    if (r) { onClose(); onDone(r.api_key); }
  }
  return (
    <ConfirmModal title="Terminal kalitini yangilash" description={`${d.code} · ${d.name}`} confirmLabel="Kalitni yangilash"
      onConfirm={confirm} onClose={onClose} busy={busy === "rot"} error={error}>
      <p>Eski kalit darhol ishlamay qoladi — yangi kalit terminal sozlamasiga kiritilmaguncha terminal so&apos;rovlari rad etiladi.
        Kalit sizib chiqqan yoki terminal almashtirilgan bo&apos;lsa ishlating.</p>
    </ConfirmModal>
  );
}

function KeyModal({ title, apiKey, onClose }: { title: string; apiKey: string; onClose: () => void }) {
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(apiKey);
      toast("Kalit nusxalandi", "ok");
    } catch {
      toast("Nusxalab bo'lmadi — kalitni qo'lda belgilang", "bad");
    }
  }
  return (
    <Modal open onClose={onClose} title={title}
      footer={<Button variant="primary" onClick={onClose}>Saqladim, yopish</Button>}>
      <div className="flex flex-col gap-4">
        <Notice tone="warn" icon={<TriangleAlert className="size-4" />}>
          Kalit faqat hozir ko&apos;rsatiladi — bazada faqat uning xeshi saqlanadi. Uni terminal sozlamasiga kiriting; yo&apos;qolsa, yangilash kerak bo&apos;ladi.
        </Notice>
        <div className="flex items-center gap-2 rounded-xl border border-line bg-subtle p-3">
          <code className="min-w-0 flex-1 break-all font-mono text-[13px] text-ink select-all">{apiKey}</code>
          <Button size="sm" icon={<Copy className="size-3.5" />} onClick={copy}>Nusxalash</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Individual ruxsatlar ---------- */

function GrantsCard({ zones, canWrite }: { zones: Zone[]; canWrite: boolean }) {
  const [page, setPage] = useState(1);
  const { data, error, mutate } = useSWR<Paged<Grant>>(`/access/grants${qs({ active: "true", page, page_size: 20 })}`, { refreshInterval: 30000 });
  const [adding, setAdding] = useState(false);
  const [revoking, setRevoking] = useState<Grant | null>(null);

  const columns: Column<Grant>[] = [
    { key: "emp", header: "Xodim", render: (g) => <span className="font-medium text-ink">{g.employee_name}</span> },
    { key: "zone", header: "Zona", render: (g) => g.zone_name },
    { key: "to", header: "Amal qiladi", render: (g) => <span className="tabular text-[12.5px] whitespace-nowrap">{dt(g.valid_to)} gacha</span> },
    { key: "src", header: "Asos", render: (g) => (
      <div className="min-w-0">
        {g.source === "work_order" && g.work_order
          ? <Link href={`/maintenance/work-orders/${g.work_order}`} className="text-[13px] font-medium text-brand hover:text-brand-ink">Naryad {g.work_order_number}</Link>
          : <Badge tone="neutral">Qo&apos;lda</Badge>}
        <div className="max-w-64 truncate text-[12px] text-muted" title={g.reason}>{g.reason}</div>
      </div>
    ) },
    ...(canWrite ? [{ key: "act", header: "", align: "right" as const, render: (g: Grant) => (
      <Button size="sm" variant="ghost" className="text-bad" onClick={() => setRevoking(g)}>Bekor qilish</Button>
    ) }] : []),
  ];

  return (
    <Card>
      <CardHeader title="Amaldagi individual ruxsatlar" subtitle="Vaqtinchalik ruxsat, jumladan naryad bo'yicha avtomatik berilganlar"
        actions={canWrite && <Button size="sm" icon={<ShieldPlus className="size-4" />} onClick={() => setAdding(true)}>Ruxsat berish</Button>} />
      <Table columns={columns} rows={data?.results} rowKey={(g) => g.id} error={error} empty="Amaldagi individual ruxsat yo'q" />
      <Pager page={page} count={data?.count} pageSize={20} onPage={setPage} />
      {adding && <GrantModal zones={zones} onClose={() => setAdding(false)} onDone={() => mutate()} />}
      {revoking && <RevokeGrantModal g={revoking} onClose={() => setRevoking(null)} onDone={() => mutate()} />}
    </Card>
  );
}

function GrantModal({ zones, onClose, onDone }: { zones: Zone[]; onClose: () => void; onDone: () => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState(() => {
    const now = new Date();
    return { zone: "", employee: "", valid_from: isoToLocalInput(now), valid_to: isoToLocalInput(new Date(now.getTime() + 12 * 3600000)), reason: "" };
  });
  const selectable = zones.filter((z) => !z.is_perimeter);
  const zone = zones.find((z) => String(z.id) === f.zone);
  async function submit() {
    const r = await run("grant", () => api("/access/grants", { body: {
      zone: Number(f.zone), employee: Number(f.employee), reason: f.reason.trim(),
      valid_from: localInputToISO(f.valid_from), valid_to: localInputToISO(f.valid_to),
    } }), "Ruxsat berildi");
    if (r) { onDone(); onClose(); }
  }
  return (
    <FormModal title="Individual ruxsat berish" onClose={onClose} onSubmit={submit} submitLabel="Ruxsat berish" busy={busy === "grant"} error={error}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <EmployeeSelect value={f.employee} onChange={(v) => setF({ ...f, employee: v })} error={fieldErrors.employee} />
        <Select label="Zona" required value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })} error={fieldErrors.zone}
          placeholder="Tanlang" options={selectable.map((z) => ({ value: z.id, label: z.hazardous ? `${z.name} (xavfli)` : z.name }))} />
        <Input label="Boshlanish" type="datetime-local" required value={f.valid_from} onChange={(e) => setF({ ...f, valid_from: e.target.value })} error={fieldErrors.valid_from} />
        <Input label="Tugash" type="datetime-local" required min={f.valid_from} value={f.valid_to} onChange={(e) => setF({ ...f, valid_to: e.target.value })}
          error={fieldErrors.valid_to} hint="Ko'pi bilan 1 yil" />
      </div>
      <Textarea label="Asos" required maxLength={200} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} error={fieldErrors.reason}
        placeholder="Masalan: GA-2 podshipnigini almashtirish ishlari" className="[&_textarea]:min-h-16" />
      {zone?.hazardous && (
        <Notice tone="warn">Xavfli zona: kirish paytida xodimning «{zone.required_qualification_label}» ruxsatnomasi baribir tekshiriladi.
          Muddati o&apos;tgan bo&apos;lsa, turniket ochilmaydi.</Notice>
      )}
    </FormModal>
  );
}

function RevokeGrantModal({ g, onClose, onDone }: { g: Grant; onClose: () => void; onDone: () => void }) {
  const { run, busy, error } = useAction();
  async function confirm() {
    const r = await run("rev", () => api(`/access/grants/${g.id}/revoke`, { body: {} }), "Ruxsat bekor qilindi");
    if (r) { onDone(); onClose(); }
  }
  return (
    <ConfirmModal title="Ruxsatni bekor qilish" description={`${g.employee_name} · ${g.zone_name}`} confirmLabel="Bekor qilish"
      onConfirm={confirm} onClose={onClose} busy={busy === "rev"} error={error}>
      <p>Xodim ushbu zonaga individual ruxsat bilan kira olmaydi (toifaviy ruxsat bo&apos;lsa, u amalda qoladi).</p>
    </ConfirmModal>
  );
}

/* ---------- Kartalar ---------- */

function CredentialsCard({ canWrite }: { canWrite: boolean }) {
  const [page, setPage] = useState(1);
  const [emp, setEmp] = useState("");
  const { data, error, mutate } = useSWR<Paged<Credential>>(`/access/credentials${qs({ employee: emp, page, page_size: 20 })}`);
  const [adding, setAdding] = useState(false);
  const [blocking, setBlocking] = useState<Credential | null>(null);

  const columns: Column<Credential>[] = [
    { key: "emp", header: "Xodim", render: (c) => <span className="font-medium text-ink">{c.employee_name ?? "—"}</span> },
    { key: "kind", header: "Turi", render: (c) => CREDENTIAL_KINDS[c.kind] ?? c.kind },
    { key: "hint", header: "Identifikator", render: (c) => <span className="font-mono text-[12px] text-muted">…{c.hint}</span> },
    { key: "st", header: "Holat", render: (c) => c.active ? <Badge tone="ok" dot>Faol</Badge> : <Badge tone="bad">Bloklangan</Badge> },
    ...(canWrite ? [{ key: "act", header: "", align: "right" as const, render: (c: Credential) => c.active && (
      <Button size="sm" variant="ghost" className="text-bad" onClick={() => setBlocking(c)}>Bloklash</Button>
    ) }] : []),
  ];

  return (
    <Card>
      <CardHeader title="Xodimlar kartalari va identifikatorlari" subtitle="Bazada faqat xesh saqlanadi; oxirgi 4 belgi ko'rsatiladi"
        actions={canWrite && <Button size="sm" icon={<CreditCard className="size-4" />} onClick={() => setAdding(true)}>Karta biriktirish</Button>} />
      <div className="px-5 pb-3">
        <EmployeeSelect label="Xodim bo'yicha" required={false} placeholder="Barcha xodimlar" value={emp}
          onChange={(v) => { setEmp(v); setPage(1); }} className="sm:max-w-sm" />
      </div>
      <Table columns={columns} rows={data?.results} rowKey={(c) => c.id} error={error} empty="Identifikator biriktirilmagan" />
      <Pager page={page} count={data?.count} pageSize={20} onPage={setPage} />
      {adding && <CredentialModal onClose={() => setAdding(false)} onDone={() => mutate()} />}
      {blocking && <BlockModal c={blocking} onClose={() => setBlocking(null)} onDone={() => mutate()} />}
    </Card>
  );
}

function CredentialModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState({ employee: "", kind: "card", identifier: "" });
  async function submit() {
    const r = await run("cred", () => api("/access/credentials", { body: { ...f, employee: Number(f.employee), identifier: f.identifier.trim() } }),
      "Identifikator biriktirildi");
    if (r) { onDone(); onClose(); }
  }
  return (
    <FormModal title="Karta biriktirish" onClose={onClose} onSubmit={submit} submitLabel="Biriktirish" busy={busy === "cred"} error={error}>
      <EmployeeSelect value={f.employee} onChange={(v) => setF({ ...f, employee: v })} error={fieldErrors.employee} />
      <Select label="Turi" required value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} error={fieldErrors.kind}
        options={options(CREDENTIAL_KINDS)} />
      <Input label={f.kind === "card" ? "Karta UID" : f.kind === "qr" ? "QR token" : "Yuz shabloni identifikatori"} required minLength={4} maxLength={64}
        autoComplete="off" spellCheck={false} value={f.identifier} onChange={(e) => setF({ ...f, identifier: e.target.value })}
        error={fieldErrors.identifier} hint="O'quvchidan skanerlang yoki kiriting. Saqlangandan keyin to'liq qiymat ko'rsatilmaydi." />
    </FormModal>
  );
}

function BlockModal({ c, onClose, onDone }: { c: Credential; onClose: () => void; onDone: () => void }) {
  const { run, busy, error } = useAction();
  async function confirm() {
    const r = await run("block", () => api(`/access/credentials/${c.id}/block`, { body: {} }), "Identifikator bloklandi");
    if (r) { onDone(); onClose(); }
  }
  return (
    <ConfirmModal title="Kartani bloklash" description={`${c.employee_name ?? ""} · ${CREDENTIAL_KINDS[c.kind]} …${c.hint}`} confirmLabel="Bloklash"
      onConfirm={confirm} onClose={onClose} busy={busy === "block"} error={error}>
      <p>Karta yo&apos;qolgan yoki o&apos;g&apos;irlangan bo&apos;lsa ishlating. Bloklangandan keyin u bilan kirishga urinish rad etiladi va ogohlantirish chiqadi.
        Blokni qaytarib bo&apos;lmaydi — xodimga yangi karta biriktiriladi.</p>
    </ConfirmModal>
  );
}
