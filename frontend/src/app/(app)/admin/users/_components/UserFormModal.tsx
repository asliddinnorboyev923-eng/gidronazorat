"use client";

import { useState } from "react";
import { Button, Checkbox, FormError, Input, Modal, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { Roles, UserRow } from "./types";

type Form = { username: string; full_name: string; role: string; phone: string; is_active: boolean; password: string };

/** Foydalanuvchi qo'shish / tahrirlash. Parol faqat vaqtinchalik — birinchi kirishda almashtirish majburiy. */
export function UserFormModal({ open, user, roles, onClose, onSaved }: {
  open: boolean; user: UserRow | null; roles: Roles | undefined; onClose: () => void; onSaved: () => void;
}) {
  const isNew = !user;
  const [f, setF] = useState<Form>(() => ({
    username: user?.username ?? "", full_name: user?.full_name ?? "", role: user?.role ?? "",
    phone: user?.phone ?? "", is_active: user?.is_active ?? true, password: "",
  }));
  const [localErr, setLocalErr] = useState("");
  const { run, busy, fieldErrors, error } = useAction();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    setLocalErr("");
    if (f.password && f.password.length < 12) { setLocalErr("Parol kamida 12 belgidan iborat bo'lsin."); return; }
    if (isNew && !f.password) { setLocalErr("Vaqtinchalik parol kiritilishi shart."); return; }
    const body: Record<string, unknown> = { full_name: f.full_name.trim(), role: f.role, phone: f.phone.trim(), is_active: f.is_active };
    if (isNew) body.username = f.username.trim();
    if (f.password) body.password = f.password;
    const r = await run("save", () => api(isNew ? "/users" : `/users/${user!.id}`, { method: isNew ? "POST" : "PATCH", body }),
      isNew ? "Foydalanuvchi yaratildi. Vaqtinchalik parolni xavfsiz kanal orqali bering." : "O'zgarishlar saqlandi.");
    if (r) { onSaved(); onClose(); }
  };

  return (
    <Modal open={open} onClose={onClose} title={isNew ? "Foydalanuvchi qo'shish" : `Tahrirlash: ${user!.username}`}
      description="Barcha o'zgarishlar audit jurnaliga yoziladi."
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" loading={busy === "save"} onClick={submit}>{isNew ? "Yaratish" : "Saqlash"}</Button>
      </>}>
      <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }} autoComplete="off">
        {isNew && (
          <Input label="Login" required value={f.username} onChange={(e) => set("username", e.target.value)} maxLength={40}
            autoComplete="off" error={fieldErrors.username} hint="3–40 belgi: lotin harflari, raqam, . _ -" />
        )}
        <Input label="F.I.Sh." required value={f.full_name} onChange={(e) => set("full_name", e.target.value)} maxLength={150}
          error={fieldErrors.full_name} className={isNew ? "" : "sm:col-span-2"} />
        <Select label="Rol" required value={f.role} onChange={(e) => set("role", e.target.value)} placeholder="Tanlang"
          options={(roles?.roles ?? []).map((r) => ({ value: r.code, label: r.label }))} error={fieldErrors.role} />
        <Input label="Telefon" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} maxLength={20}
          placeholder="+998 90 123 45 67" error={fieldErrors.phone} />
        <Input label={isNew ? "Vaqtinchalik parol" : "Yangi vaqtinchalik parol (ixtiyoriy)"} type="password" required={isNew}
          className="sm:col-span-2" value={f.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password"
          minLength={12} maxLength={256} error={fieldErrors.password}
          hint="Kamida 12 belgi. Foydalanuvchi birinchi kirishda uni o'z paroliga almashtirishi shart." />
        {!isNew && (
          <div className="sm:col-span-2">
            <Checkbox label="Hisob faol" checked={f.is_active} onChange={(v) => set("is_active", v)}
              hint="Faolsizlantirilgan foydalanuvchi tizimga kira olmaydi; tarix va audit izi saqlanadi." />
          </div>
        )}
        <div className="sm:col-span-2"><FormError message={localErr || (Object.keys(fieldErrors).length ? "" : error)} /></div>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
