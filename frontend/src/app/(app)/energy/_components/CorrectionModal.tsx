"use client";

import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button, FormError, Input, KV, Modal, Notice, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { dt, num } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { type Reading, SOURCE } from "./lib";

const MIN_REASON = 10;

/** Interval ko'rsatkichini tuzatish: asl qiymat saqlanadi, amal audit jurnaliga yoziladi. */
export function CorrectionModal({ reading, meterCode, onClose, onDone }: {
  reading: Reading; meterCode: string; onClose: () => void; onDone: () => void;
}) {
  const { run, busy, fieldErrors, error } = useAction();
  const [value, setValue] = useState(String(reading.active_kwh));
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);

  const n = Number(value.replace(",", "."));
  const valueErr = value.trim() === "" || !Number.isFinite(n) ? "Qiymatni kiriting."
    : n < 0 ? "Qiymat manfiy bo'lishi mumkin emas." : n > 10_000_000 ? "Qiymat juda katta." : "";
  const reasonErr = reason.trim().length < MIN_REASON ? `Sabab kamida ${MIN_REASON} belgi bo'lishi kerak (${reason.trim().length}/${MIN_REASON}).` : "";
  const unchanged = !valueErr && n === reading.active_kwh;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (valueErr || reasonErr || unchanged) return;
    const ok = await run("correct", () => api(`/energy/readings/${reading.id}/correct`, { body: { active_kwh: n, reason: reason.trim() } }),
      "Ko'rsatkich tuzatildi va audit jurnaliga yozildi");
    if (ok) onDone();
  }

  return (
    <Modal open onClose={onClose} title="Ko'rsatkichni tuzatish"
      description={`${meterCode} · ${dt(reading.period_start)} dan boshlangan 30 daqiqalik interval`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="correct-form" loading={busy === "correct"} disabled={unchanged}>Tuzatishni saqlash</Button>
      </>}>
      <form id="correct-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div className="rounded-xl border border-line px-4 py-2">
          <KV label="Joriy qiymat" value={`${num(reading.active_kwh, 3)} kVt·soat`} />
          <KV label="Manba" value={SOURCE[reading.source]?.label ?? reading.source} />
        </div>
        <Input label="Yangi qiymat, kVt·soat" type="number" inputMode="decimal" step="0.001" min={0} required value={value}
          onChange={(e) => setValue(e.target.value)}
          error={(touched && valueErr) || (unchanged && touched ? "Yangi qiymat joriy qiymatdan farq qilishi kerak." : "") || fieldErrors.active_kwh} />
        <Textarea label="Tuzatish sababi" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="Masalan: aloqa uzilishi paytida hisoblagich xotirasidan qo'lda o'qilgan qiymat, akt №…"
          error={(touched && reasonErr) || fieldErrors.reason}
          hint={`${reason.trim().length}/300 · kamida ${MIN_REASON} belgi`} />
        <Notice tone="brand" icon={<ShieldCheck className="size-4" />}>
          Asl qiymat o&apos;chirilmaydi — tuzatish alohida yozuv sifatida saqlanadi (eski va yangi qiymat, sabab, foydalanuvchi)
          va audit jurnaliga yoziladi. Interval «Tuzatilgan» deb belgilanadi va dispetcherlik paketida shu belgi bilan uzatiladi.
        </Notice>
        <FormError message={error && !fieldErrors.active_kwh && !fieldErrors.reason ? error : undefined} />
      </form>
    </Modal>
  );
}
