"use client";

import { Camera, ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Button, FormError, Input, Modal, Select, Textarea } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { DEFECT_SEVERITY, type Defect, type Equipment, MAX_FILE, opts } from "./shared";

const ACCEPT = "image/jpeg,image/png,image/webp";

/**
 * Nuqson qayd etish formasi (rasm bilan). Ta'mirchining mobil sahifasida ham, EAM jurnalida ham ishlatiladi.
 * Mobil qurilmada «Rasm olish» to'g'ridan-to'g'ri orqa kamerani ochadi.
 */
export function DefectForm({ open, onClose, onCreated, equipmentId }: {
  open: boolean; onClose: () => void; onCreated?: (d: Defect) => void; equipmentId?: number;
}) {
  const { data: eq } = useSWR<Paged<Equipment>>(open ? "/maintenance/equipment?page_size=200" : null);
  const { run, busy, fieldErrors, error, reset } = useAction();
  const [equipment, setEquipment] = useState(equipmentId ? String(equipmentId) : "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("medium");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!photo) { setPreview(null); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const clear = () => {
    setEquipment(equipmentId ? String(equipmentId) : ""); setTitle(""); setDescription(""); setSeverity("medium");
    setPhoto(null); setPhotoError(""); reset();
    if (fileRef.current) fileRef.current.value = "";
  };
  const close = () => { clear(); onClose(); };

  const pick = (f: File | undefined) => {
    setPhotoError("");
    if (!f) { setPhoto(null); return; }
    if (!ACCEPT.split(",").includes(f.type)) {
      setPhotoError("Faqat JPG, PNG yoki WEBP rasm yuklash mumkin."); setPhoto(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (f.size > MAX_FILE) {
      setPhotoError("Rasm hajmi 5 MB dan oshmasligi kerak."); setPhoto(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setPhoto(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append("equipment", equipment);
    fd.append("title", title.trim());
    fd.append("description", description.trim());
    fd.append("severity", severity);
    if (photo) fd.append("photo", photo);
    const d = await run("defect", () => api<Defect>("/maintenance/defects", { body: fd }), "Nuqson qayd etildi");
    if (d) { onCreated?.(d); close(); }
  };

  return (
    <Modal open={open} onClose={close} title="Nuqson qayd etish"
      description="Yuqori va kritik nuqsonlar darhol ogohlantirish markaziga tushadi."
      footer={<>
        <Button variant="ghost" onClick={close}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="defect-form" loading={busy === "defect"} disabled={!equipment || !title.trim()}>
          Qayd etish
        </Button>
      </>}>
      <form id="defect-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} />
        <Select label="Uskuna" required value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder={eq ? "Tanlang" : "Yuklanmoqda…"}
          options={(eq?.results ?? []).filter((x) => x.status !== "decommissioned").map((x) => ({ value: x.id, label: `${x.code} — ${x.name}` }))}
          error={fieldErrors.equipment} />
        <Input label="Nuqson qisqacha" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)}
          placeholder="Masalan: podshipnikdan moy oqishi" error={fieldErrors.title} />
        <Select label="Jiddiylik" value={severity} onChange={(e) => setSeverity(e.target.value)} options={opts(DEFECT_SEVERITY)}
          error={fieldErrors.severity} />
        <Textarea label="Tavsif" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000}
          placeholder="Qayerda, qachon, qanday belgilar kuzatildi" error={fieldErrors.description} />

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink-2">Rasm <span className="font-normal text-muted">(ixtiyoriy, 5 MB gacha)</span></span>
          <input ref={fileRef} type="file" accept={ACCEPT} capture="environment" className="sr-only" id="defect-photo"
            onChange={(e) => pick(e.target.files?.[0])} />
          {preview ? (
            <div className="relative w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element -- mahalliy blob oldindan ko'rish */}
              <img src={preview} alt="Tanlangan rasm" className="max-h-48 rounded-xl border border-line object-cover" />
              <button type="button" onClick={() => pick(undefined)} aria-label="Rasmni olib tashlash"
                className="absolute -right-2 -top-2 grid size-8 place-items-center rounded-full border border-line bg-surface text-ink-2 shadow-sm cursor-pointer hover:bg-subtle">
                <X className="size-4" />
              </button>
              <p className="mt-1 text-[12px] text-muted tabular">{photo?.name} · {((photo?.size ?? 0) / 1024 / 1024).toFixed(1)} MB</p>
            </div>
          ) : (
            <label htmlFor="defect-photo"
              className="flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-subtle/50 px-4 py-4 text-center text-[13px] text-muted hover:border-brand hover:text-brand">
              <span className="flex items-center gap-2 font-medium text-ink-2"><Camera className="size-4" aria-hidden /> Rasm olish
                <span className="text-faint">/</span><ImagePlus className="size-4" aria-hidden /> Fayl tanlash</span>
              <span>JPG, PNG yoki WEBP</span>
            </label>
          )}
          {(photoError || fieldErrors.photo) && <p className="text-[12.5px] text-bad">{photoError || fieldErrors.photo}</p>}
        </div>
      </form>
    </Modal>
  );
}
