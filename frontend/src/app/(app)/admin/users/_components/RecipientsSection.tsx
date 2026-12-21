"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardHeader, Checkbox, FormError, Input, Modal, Notice, Select, Table } from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { useAction } from "@/lib/hooks";
import { MODULE_LABEL, SEVERITY } from "@/lib/labels";
import { ALERT_MODULES, type Recipient } from "./types";

const CHANNELS = [{ value: "telegram", label: "Telegram" }, { value: "sms", label: "SMS" }];
const SEVERITIES = [
  { value: "critical", label: "Faqat avariya" },
  { value: "warning", label: "Ogohlantirish va yuqori" },
  { value: "info", label: "Barchasi (ma'lumot ham)" },
];

export function RecipientsSection() {
  const can = useCan();
  const writable = can("users", "write");
  const { data, error, mutate } = useSWR<Paged<Recipient>>("/alerts/recipients" + qs({ page_size: 200 }));
  const [form, setForm] = useState<{ r: Recipient | null } | null>(null);
  const [del, setDel] = useState<Recipient | null>(null);
  const { run, busy } = useAction();

  const remove = async () => {
    if (!del) return;
    const r = await run("del", () => api(`/alerts/recipients/${del.id}`, { method: "DELETE" }), "Qabul qiluvchi o'chirildi.");
    if (r !== undefined) { setDel(null); mutate(); }
  };

  return (
    <div className="flex flex-col gap-6">
      <Notice tone="brand">
        Telegram va SMS xabarnomalari serverda <code className="font-mono text-[12.5px]">TELEGRAM_BOT_TOKEN</code> va{" "}
        <code className="font-mono text-[12.5px]">SMS_GATEWAY_URL</code> sozlangan bo&apos;lsa yuboriladi. Aks holda har bir yetkazish
        «Sozlanmagan» deb qayd etiladi va signal baribir ekranda va ovozli signalda ko&apos;rsatiladi.
      </Notice>
      <Card>
        <CardHeader title="Xabar oluvchilar (Telegram/SMS)"
          subtitle="Signal moduli va darajasi mos kelsa, xabarnoma avtomatik yuboriladi. Manzil maskalangan holda ko'rsatiladi."
          actions={writable && <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setForm({ r: null })}>Qabul qiluvchi qo&apos;shish</Button>} />
        <Table rowKey={(r) => r.id} rows={data?.results} error={error && !data ? error : undefined}
          empty="Hali qabul qiluvchi qo'shilmagan — signallar faqat ekranda ko'rsatiladi"
          rowClassName={(r) => (r.active ? "" : "opacity-60")}
          columns={[
            { key: "n", header: "Ism", render: (r) => <span className="font-medium text-ink">{r.name}</span> },
            { key: "c", header: "Kanal", render: (r) => CHANNELS.find((c) => c.value === r.channel)?.label ?? r.channel },
            { key: "a", header: "Manzil", render: (r) => <span className="font-mono text-[12.5px] text-muted">{r.masked_address}</span> },
            { key: "m", header: "Modullar", render: (r) => (
              <span className="flex flex-wrap gap-1">{r.modules.map((m) => <Badge key={m}>{MODULE_LABEL[m] ?? m}</Badge>)}</span>
            ) },
            { key: "s", header: "Minimal daraja", render: (r) => {
              const s = SEVERITY[r.min_severity] ?? SEVERITY.info;
              return <Badge tone={s.tone}>{s.label}</Badge>;
            } },
            { key: "ac", header: "Holat", render: (r) => r.active ? <Badge tone="ok">Faol</Badge> : <Badge tone="idle">O&apos;chirilgan</Badge> },
            ...(writable ? [{ key: "x", header: <span className="sr-only">Amallar</span>, align: "right" as const, render: (r: Recipient) => (
              <span className="inline-flex gap-1">
                <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setForm({ r })}>Tahrirlash</Button>
                <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setDel(r)} aria-label={`${r.name} ni o'chirish`}>O&apos;chirish</Button>
              </span>
            ) }] : []),
          ]} />
      </Card>

      {form && <RecipientModal key={form.r?.id ?? "new"} r={form.r} onClose={() => setForm(null)} onSaved={() => mutate()} />}

      <Modal open={!!del} onClose={() => setDel(null)} title="Qabul qiluvchini o'chirish"
        description={del ? `${del.name} · ${del.masked_address}` : undefined}
        footer={<>
          <Button variant="ghost" onClick={() => setDel(null)}>Bekor qilish</Button>
          <Button variant="danger" loading={busy === "del"} onClick={remove}>O&apos;chirish</Button>
        </>}>
        <p className="text-[13.5px] text-ink-2">Bu qabul qiluvchiga boshqa xabarnoma yuborilmaydi. Avvalgi yetkazishlar tarixi signallarda saqlanib qoladi.
          Vaqtincha to&apos;xtatish uchun o&apos;chirish o&apos;rniga «Faol» belgisini olib tashlash mumkin.</p>
      </Modal>
    </div>
  );
}

function RecipientModal({ r, onClose, onSaved }: { r: Recipient | null; onClose: () => void; onSaved: () => void }) {
  const isNew = !r;
  const [name, setName] = useState(r?.name ?? "");
  const [channel, setChannel] = useState<string>(r?.channel ?? "telegram");
  const [address, setAddress] = useState("");
  const [modules, setModules] = useState<string[]>(r?.modules ?? ["scada"]);
  const [minSev, setMinSev] = useState(r?.min_severity ?? "critical");
  const [active, setActive] = useState(r?.active ?? true);
  const [localErr, setLocalErr] = useState("");
  const { run, busy, fieldErrors, error } = useAction();

  const toggle = (m: string, on: boolean) => setModules((xs) => (on ? [...xs, m] : xs.filter((x) => x !== m)));
  const submit = async () => {
    setLocalErr("");
    if (!modules.length) { setLocalErr("Kamida bitta modulni tanlang."); return; }
    if (isNew && !address.trim()) { setLocalErr("Manzil (chat ID yoki telefon) kiritilishi shart."); return; }
    const body: Record<string, unknown> = { name: name.trim(), channel, modules, min_severity: minSev, active };
    if (address.trim()) body.address = address.trim().replace(/\s+/g, "");
    const res = await run("save", () => api(isNew ? "/alerts/recipients" : `/alerts/recipients/${r!.id}`,
      { method: isNew ? "POST" : "PATCH", body }), isNew ? "Qabul qiluvchi qo'shildi." : "O'zgarishlar saqlandi.");
    if (res) { onSaved(); onClose(); }
  };

  return (
    <Modal open onClose={onClose} title={isNew ? "Qabul qiluvchi qo'shish" : `Tahrirlash: ${r!.name}`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" loading={busy === "save"} onClick={submit}>{isNew ? "Qo'shish" : "Saqlash"}</Button>
      </>}>
      <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Input label="Ism yoki guruh" required className="sm:col-span-2" value={name} maxLength={100}
          onChange={(e) => setName(e.target.value)} error={fieldErrors.name} placeholder="Masalan: Smena boshlig'i" />
        <Select label="Kanal" value={channel} onChange={(e) => setChannel(e.target.value)} options={CHANNELS} error={fieldErrors.channel} />
        <Input label={channel === "sms" ? "Telefon raqami" : "Telegram chat ID"} required={isNew} value={address} maxLength={64}
          inputMode={channel === "sms" ? "tel" : "numeric"} onChange={(e) => setAddress(e.target.value)} error={fieldErrors.address}
          placeholder={isNew ? (channel === "sms" ? "+998901234567" : "123456789") : `Joriy: ${r!.masked_address}`}
          hint={isNew ? undefined : "Bo'sh qoldirsangiz, joriy manzil saqlanadi."} />
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-[13px] font-medium text-ink-2">Modullar</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ALERT_MODULES.map((m) => (
              <Checkbox key={m} label={MODULE_LABEL[m]} checked={modules.includes(m)} onChange={(v) => toggle(m, v)} />
            ))}
          </div>
          {fieldErrors.modules && <p className="mt-1 text-[12.5px] text-bad">{fieldErrors.modules}</p>}
        </fieldset>
        <Select label="Minimal daraja" value={minSev} onChange={(e) => setMinSev(e.target.value)} options={SEVERITIES} error={fieldErrors.min_severity} />
        <div className="flex items-end pb-2"><Checkbox label="Faol" checked={active} onChange={setActive} /></div>
        <div className="sm:col-span-2"><FormError message={localErr || (Object.keys(fieldErrors).length ? "" : error)} /></div>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
