"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, FormError, Input, Modal, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { useAction } from "@/lib/hooks";
import { type Equipment, EQUIPMENT_KINDS, EQUIPMENT_STATUS, opts } from "./shared";

type Units = { units: { id: number; code: string; name: string }[] };

/** Uskuna pasportini qo'shish yoki tahrirlash (ta'mir xizmati rahbarlari). */
export function EquipmentForm({ item, onClose, onDone }: { item?: Equipment; onClose: () => void; onDone: (e: Equipment) => void }) {
  const can = useCan();
  const { data: ov } = useSWR<Units>(can("scada") ? "/scada/overview" : null, { revalidateOnFocus: false });
  const { run, busy, error, fieldErrors } = useAction();
  const [f, setF] = useState({
    code: item?.code ?? "", name: item?.name ?? "", kind: item?.kind ?? "auxiliary", location: item?.location ?? "",
    scada_unit: item?.scada_unit ? String(item.scada_unit) : "", manufacturer: item?.manufacturer ?? "", model_name: item?.model_name ?? "",
    serial: item?.serial ?? "", commissioned_on: item?.commissioned_on ?? "", status: item?.status ?? "in_service", notes: item?.notes ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...f, code: f.code.trim(), name: f.name.trim(), location: f.location.trim(),
      scada_unit: f.scada_unit ? Number(f.scada_unit) : null, commissioned_on: f.commissioned_on || null };
    const r = await run("eq", () => item
      ? api<Equipment>(`/maintenance/equipment/${item.id}`, { method: "PATCH", body })
      : api<Equipment>("/maintenance/equipment", { body }), item ? "Uskuna pasporti yangilandi" : "Uskuna reyestrga qo'shildi");
    if (r) onDone(r);
  };

  return (
    <Modal open onClose={onClose} title={item ? `${item.code} pasportini tahrirlash` : "Uskuna qo'shish"} wide
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="eq-form" loading={busy === "eq"} disabled={!f.code.trim() || !f.name.trim() || !f.location.trim()}>Saqlash</Button>
      </>}>
      <form id="eq-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} /></div>
        <Input label="Inventar kodi" required maxLength={30} value={f.code} onChange={set("code")} placeholder="Masalan: TR-3" error={fieldErrors.code} />
        <Select label="Turi" value={f.kind} onChange={set("kind")} options={opts(EQUIPMENT_KINDS)} error={fieldErrors.kind} />
        <Input className="sm:col-span-2" label="Nomi" required maxLength={150} value={f.name} onChange={set("name")} error={fieldErrors.name} />
        <Input label="Joylashuvi" required maxLength={100} value={f.location} onChange={set("location")} placeholder="Masalan: Mashina zali" error={fieldErrors.location} />
        <Select label="SCADA agregati" value={f.scada_unit} onChange={set("scada_unit")} placeholder="Bog'lanmagan" error={fieldErrors.scada_unit}
          options={(ov?.units ?? []).map((u) => ({ value: u.id, label: `${u.code} — ${u.name}` }))}
          hint="Bog'langan uskunaning ishlagan soati va to'xtash yo'qotishi SCADA/ASKUYE dan hisoblanadi" />
        <Input label="Ishlab chiqaruvchi" maxLength={100} value={f.manufacturer} onChange={set("manufacturer")} error={fieldErrors.manufacturer} />
        <Input label="Modeli" maxLength={100} value={f.model_name} onChange={set("model_name")} error={fieldErrors.model_name} />
        <Input label="Zavod raqami" maxLength={60} value={f.serial} onChange={set("serial")} error={fieldErrors.serial} />
        <Input label="Foydalanishga topshirilgan" type="date" value={f.commissioned_on} onChange={set("commissioned_on")} error={fieldErrors.commissioned_on} />
        <Select label="Holati" value={f.status} onChange={set("status")} options={opts(EQUIPMENT_STATUS)} error={fieldErrors.status}
          hint="Uskuna o'chirilmaydi — kerak bo'lmasa «Hisobdan chiqarilgan» qiling" />
        <Textarea className="sm:col-span-2" label="Izoh" maxLength={2000} value={f.notes} onChange={set("notes")} error={fieldErrors.notes} />
      </form>
    </Modal>
  );
}
