"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, FormError, Input, Modal, Select, Textarea } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { localInputToISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { QUALIFICATIONS } from "@/lib/labels";
import { type Equipment, opts, PRIORITY, type WorkOrder, WO_KINDS } from "./shared";

/** Yangi naryad ochish (rahbar yoki dispetcher). */
export function WorkOrderForm({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (wo: WorkOrder) => void }) {
  const { data: eq } = useSWR<Paged<Equipment>>(open ? "/maintenance/equipment?page_size=200" : null);
  const { run, busy, fieldErrors, error, reset } = useAction();
  const empty = { title: "", equipment: "", kind: "corrective", priority: "normal", required_qualification: "", due_at: "", description: "" };
  const [f, setF] = useState(empty);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const close = () => { setF(empty); reset(); onClose(); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const wo = await run("create", () => api<WorkOrder>("/maintenance/work-orders", {
      body: {
        title: f.title.trim(), equipment: Number(f.equipment), kind: f.kind, priority: f.priority,
        required_qualification: f.required_qualification, description: f.description.trim(),
        due_at: f.due_at ? localInputToISO(f.due_at) : null,
      },
    }), "Naryad ochildi");
    if (wo) { setF(empty); onCreated(wo); }
  };

  return (
    <Modal open={open} onClose={close} title="Naryad ochish" wide
      description="Naryad ochilgach, ijrochi HRM dagi malaka va smena ma'lumotlari asosida tayinlanadi."
      footer={<>
        <Button variant="ghost" onClick={close}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="wo-form" loading={busy === "create"} disabled={!f.title.trim() || !f.equipment}>
          Naryad ochish
        </Button>
      </>}>
      <form id="wo-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} /></div>
        <Input className="sm:col-span-2" label="Ish nomi" required maxLength={200} value={f.title} onChange={set("title")}
          placeholder="Masalan: GA-2 podshipnigini almashtirish" error={fieldErrors.title} />
        <Select className="sm:col-span-2" label="Uskuna" required value={f.equipment} onChange={set("equipment")}
          placeholder={eq ? "Tanlang" : "Yuklanmoqda…"} error={fieldErrors.equipment}
          options={(eq?.results ?? []).filter((x) => x.status !== "decommissioned").map((x) => ({ value: x.id, label: `${x.code} — ${x.name}` }))} />
        <Select label="Turi" value={f.kind} onChange={set("kind")} options={opts(WO_KINDS)} error={fieldErrors.kind} />
        <Select label="Ustuvorlik" value={f.priority} onChange={set("priority")} options={opts(PRIORITY)} error={fieldErrors.priority} />
        <Select label="Talab qilinadigan malaka" value={f.required_qualification} onChange={set("required_qualification")}
          placeholder="Talab qilinmaydi" options={opts(QUALIFICATIONS)} error={fieldErrors.required_qualification}
          hint="Malakasi amalda bo'lmagan xodim tayinlanmaydi" />
        <Input label="Bajarish muddati" type="datetime-local" value={f.due_at} onChange={set("due_at")} error={fieldErrors.due_at} />
        <Textarea className="sm:col-span-2" label="Tavsif" maxLength={4000} value={f.description} onChange={set("description")}
          placeholder="Ish hajmi, xavfsizlik choralari, kerakli asbob-uskunalar" error={fieldErrors.description} />
      </form>
    </Modal>
  );
}
