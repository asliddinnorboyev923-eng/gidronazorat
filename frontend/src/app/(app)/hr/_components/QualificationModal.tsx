"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { QUALIFICATIONS } from "@/lib/labels";
import { FormModal } from "./common";
import { options, type Qualification } from "./types";

/** Ruxsatnoma/attestatsiya qo'shish yoki yangilash (qayta attestatsiyadan keyin yangi muddat). */
export function QualificationModal({ employeeId, employeeName, item, onClose, onDone }: {
  employeeId: number; employeeName: string; item?: Qualification; onClose: () => void; onDone: () => void;
}) {
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState({
    kind: item?.kind ?? "", number: item?.number ?? "", issued_on: item?.issued_on ?? todayISO(), expires_on: item?.expires_on ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const r = await run("save", () => item
      ? api(`/hr/qualifications/${item.id}`, { method: "PATCH", body: f })
      : api("/hr/qualifications", { body: { ...f, employee: employeeId } }),
    item ? "Ruxsatnoma yangilandi" : "Ruxsatnoma qo'shildi");
    if (r) { onDone(); onClose(); }
  }

  return (
    <FormModal title={item ? "Ruxsatnomani yangilash" : "Ruxsatnoma qo'shish"} description={employeeName}
      onClose={onClose} onSubmit={submit} submitLabel="Saqlash" busy={busy === "save"} error={error}>
      <Select label="Turi" required value={f.kind} onChange={set("kind")} error={fieldErrors.kind}
        placeholder="Tanlang" options={options(QUALIFICATIONS)} />
      <Input label="Guvohnoma raqami" value={f.number} onChange={set("number")} maxLength={40} error={fieldErrors.number} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label="Berilgan sana" type="date" required value={f.issued_on} onChange={set("issued_on")} error={fieldErrors.issued_on} />
        <Input label="Amal qilish muddati" type="date" required min={f.issued_on || undefined} value={f.expires_on}
          onChange={set("expires_on")} error={fieldErrors.expires_on} hint="Muddat o'tsa, xodim xavfli zonaga kira olmaydi" />
      </div>
    </FormModal>
  );
}
