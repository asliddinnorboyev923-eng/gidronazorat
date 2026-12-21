"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId } from "react";
import useSWR from "swr";
import { Button, FormError, Modal, Select } from "@/components/ui";
import type { Paged } from "@/lib/api";
import type { Employee } from "./types";

/** Sahifalash: «1–50 / 1052» va oldingi/keyingi sahifa. */
export function Pager({ page, count, pageSize, onPage }: {
  page: number; count: number | undefined; pageSize: number; onPage: (p: number) => void;
}) {
  if (!count || count <= pageSize) return null;
  const pages = Math.ceil(count / pageSize);
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(count, page * pageSize);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-muted">
      <span className="tabular">{from}–{to} / {count}</span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}
          icon={<ChevronLeft className="size-4" />} aria-label="Oldingi sahifa">Oldingi</Button>
        <span className="tabular">{page} / {pages}</span>
        <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}
          aria-label="Keyingi sahifa">Keyingi <ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

/** Forma joylangan modal: Enter bilan yuboriladi, brauzer validatsiyasi (required, min, max) ishlaydi. */
export function FormModal({ title, description, onClose, onSubmit, submitLabel, busy, error, children, wide, danger,
  disabled }: {
  title: string; description?: React.ReactNode; onClose: () => void; onSubmit: () => void; submitLabel: string;
  busy?: boolean; error?: string; children: React.ReactNode; wide?: boolean; danger?: boolean; disabled?: boolean;
}) {
  const id = useId();
  return (
    <Modal open onClose={onClose} title={title} description={description} wide={wide}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Yopish</Button>
        <Button type="submit" form={id} variant={danger ? "danger" : "primary"} loading={busy} disabled={disabled}>{submitLabel}</Button>
      </>}>
      <form id={id} className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        <FormError message={error} />
        {children}
      </form>
    </Modal>
  );
}

/** Qaytarib bo'lmaydigan amal uchun tasdiqlash oynasi. */
export function ConfirmModal({ title, description, confirmLabel, onConfirm, onClose, busy, error, children }: {
  title: string; description?: React.ReactNode; confirmLabel: string; onConfirm: () => void; onClose: () => void;
  busy?: boolean; error?: string; children?: React.ReactNode;
}) {
  return (
    <Modal open onClose={onClose} title={title} description={description}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Yopish</Button>
        <Button variant="danger" loading={busy} onClick={onConfirm}>{confirmLabel}</Button>
      </>}>
      <div className="flex flex-col gap-3 text-[13.5px] text-ink-2">
        <FormError message={error} />
        {children}
      </div>
    </Modal>
  );
}

export const ACTIVE_EMPLOYEES = "/hr/employees?status=active&page_size=200";

/** Faol xodimni tanlash (HR o'qish huquqi kerak: admin, hr, qo'riqlash, rahbarlar). */
export function EmployeeSelect({ label = "Xodim", value, onChange, error, exclude = [], required = true, placeholder,
  className }: {
  label?: string; value: string; onChange: (v: string) => void; error?: string; exclude?: number[]; required?: boolean;
  placeholder?: string; className?: string;
}) {
  const { data, error: loadError } = useSWR<Paged<Employee>>(ACTIVE_EMPLOYEES);
  const opts = (data?.results ?? []).filter((e) => !exclude.includes(e.id))
    .map((e) => ({ value: e.id, label: `${e.full_name} · ${e.position}` }));
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)} required={required} className={className}
      error={error || (loadError ? "Xodimlar ro'yxatini yuklab bo'lmadi." : undefined)}
      placeholder={placeholder ?? (data ? "Xodimni tanlang" : "Yuklanmoqda…")} options={opts} />
  );
}

/** Kichik ko'rsatkich (karta ichida). */
export function Mini({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: "bad" | "warn" | "ok" }) {
  const color = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-muted">{label}</div>
      <div className={`mt-0.5 text-[17px] font-semibold tabular ${color}`}>{value}</div>
      {hint && <div className="truncate text-[12px] text-muted">{hint}</div>}
    </div>
  );
}
