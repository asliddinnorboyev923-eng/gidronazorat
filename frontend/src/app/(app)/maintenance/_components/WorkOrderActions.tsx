"use client";

import { CheckCircle2, CircleSlash, Play, ShieldCheck, UserPlus, XCircle } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Checkbox, ErrorState, FormError, Input, Loading, Modal, Notice, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { num } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { QUALIFICATIONS } from "@/lib/labels";
import { toNum, type WorkOrderDetail } from "./shared";

type Candidate = { id: number; full_name: string; position: string; on_shift: boolean; qualified: boolean; load: number };
type Kind = "assign" | "start" | "complete" | "close" | "cancel" | null;

export const qty = (v: string | number | null | undefined) => {
  const n = toNum(v);
  return num(n, Number.isInteger(n) ? 0 : 2);
};

/** Naryad holatini o'zgartiruvchi amallar — faqat backend `can` bayrog'i ruxsat berganlari ko'rsatiladi. */
export function WorkOrderActions({ wo, onDone }: { wo: WorkOrderDetail; onDone: (wo: WorkOrderDetail) => void }) {
  const [open, setOpen] = useState<Kind>(null);
  const c = wo.can;
  const any = c.assign || c.start || c.complete || c.close || c.cancel;
  const close = () => setOpen(null);
  const done = (r: WorkOrderDetail) => { setOpen(null); onDone(r); };

  return (
    <>
      {any ? (
        <div className="flex flex-col gap-2">
          {c.close && <Button variant="primary" icon={<ShieldCheck className="size-4" />} onClick={() => setOpen("close")}>Yopish</Button>}
          {c.complete && <Button variant="primary" icon={<CheckCircle2 className="size-4" />} onClick={() => setOpen("complete")}>Bajarildi</Button>}
          {c.start && <Button variant="primary" icon={<Play className="size-4" />} onClick={() => setOpen("start")}>Ishni boshlash</Button>}
          {c.assign && (
            <Button variant={wo.status === "open" ? "primary" : "secondary"} icon={<UserPlus className="size-4" />} onClick={() => setOpen("assign")}>
              {wo.assignee ? "Ijrochini almashtirish" : "Ijrochi tayinlash"}
            </Button>
          )}
          {c.cancel && <Button variant="ghost" className="text-bad hover:bg-bad-soft" icon={<XCircle className="size-4" />} onClick={() => setOpen("cancel")}>Bekor qilish</Button>}
        </div>
      ) : (
        <p className="text-[13px] text-muted">{STATUS_HINT[wo.status] ?? "Bu naryad bo'yicha sizga ruxsat etilgan amal yo'q."}</p>
      )}

      {open === "assign" && <AssignModal wo={wo} onClose={close} onDone={done} />}
      {open === "start" && <StartModal wo={wo} onClose={close} onDone={done} />}
      {open === "complete" && <CompleteModal wo={wo} onClose={close} onDone={done} />}
      {open === "close" && <CloseModal wo={wo} onClose={close} onDone={done} />}
      {open === "cancel" && <CancelModal wo={wo} onClose={close} onDone={done} />}
    </>
  );
}

const STATUS_HINT: Record<string, string> = {
  closed: "Naryad yopilgan: qismlar hisobdan chiqarilgan, xarajat va yo'qotish hisoblangan.",
  cancelled: "Naryad bekor qilingan.",
  done: "Ish bajarilgan — ta'mir xizmati rahbari tasdiqlab yopishi kutilmoqda.",
  open: "Ijrochi tayinlanishi kutilmoqda.",
  assigned: "Tayinlangan ijrochi ishni boshlashi kutilmoqda.",
  in_progress: "Ish bajarilmoqda.",
};

type MP = { wo: WorkOrderDetail; onClose: () => void; onDone: (wo: WorkOrderDetail) => void };

function AssignModal({ wo, onClose, onDone }: MP) {
  const { data, error } = useSWR<Candidate[]>(`/maintenance/work-orders/${wo.id}/suggest-assignee`);
  const { run, busy, error: err } = useAction();
  const [sel, setSel] = useState<number | null>(wo.assignee);
  const qual = wo.required_qualification ? QUALIFICATIONS[wo.required_qualification] ?? wo.required_qualification : null;
  const submit = async () => {
    if (!sel) return;
    const r = await run("assign", () => api<WorkOrderDetail>(`/maintenance/work-orders/${wo.id}/assign`, { body: { employee: sel } }),
      "Ijrochi tayinlandi");
    if (r) onDone(r);
  };
  return (
    <Modal open onClose={onClose} title="Ijrochi tayinlash" wide
      description={<>HRM ma&apos;lumoti: ta&apos;mir xizmati xodimlari. Avval smenadagi va malakali, keyin yuklamasi kam xodimlar.
        {qual && <> Talab qilinadigan malaka: <b className="font-medium text-ink">{qual}</b>.</>}</>}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" onClick={submit} loading={busy === "assign"} disabled={!sel || sel === wo.assignee}>Tayinlash</Button>
      </>}>
      <FormError message={err} />
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Ta&apos;mir xizmatida faol xodim topilmadi.</p>
      ) : (
        <div role="radiogroup" aria-label="Ijrochi" className="mt-1 flex flex-col divide-y divide-line rounded-xl border border-line">
          {data.map((e) => {
            const active = sel === e.id;
            return (
              <label key={e.id}
                className={`flex items-center gap-3 px-4 py-3 ${e.qualified ? "cursor-pointer hover:bg-subtle/60" : "cursor-not-allowed opacity-60"} ${active ? "bg-brand-soft/60" : ""}`}>
                <input type="radio" name="assignee" className="size-4 accent-[var(--color-brand)]" disabled={!e.qualified}
                  checked={active} onChange={() => setSel(e.id)} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-ink">{e.full_name}</span>
                    {e.on_shift && <Badge tone="ok" dot>Smenada</Badge>}
                    {e.qualified ? (qual && <Badge tone="brand">Malakali</Badge>) : <Badge tone="bad">Malaka yo&apos;q</Badge>}
                    {wo.assignee === e.id && <Badge>Joriy ijrochi</Badge>}
                  </div>
                  <div className="text-[12.5px] text-muted">
                    {e.position}
                    {!e.qualified && qual && <> · «{qual}» ruxsatnomasi amalda emas — tayinlab bo&apos;lmaydi</>}
                  </div>
                </div>
                <div className="text-right text-[12.5px] shrink-0">
                  <div className={`font-semibold tabular ${e.load >= 3 ? "text-warn" : "text-ink"}`}>{e.load}</div>
                  <div className="text-muted">faol naryad</div>
                </div>
              </label>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

function StartModal({ wo, onClose, onDone }: MP) {
  const { run, busy, error } = useAction();
  const [out, setOut] = useState(wo.kind === "emergency");
  const submit = async () => {
    const r = await run("start", () => api<WorkOrderDetail>(`/maintenance/work-orders/${wo.id}/start`, { body: { take_out_of_service: out } }),
      "Ish boshlandi");
    if (r) onDone(r);
  };
  return (
    <Modal open onClose={onClose} title="Ishni boshlash" description={`${wo.number} · ${wo.equipment_code}`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" icon={<Play className="size-4" />} onClick={submit} loading={busy === "start"}>Boshlash</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <FormError message={error} />
        <Checkbox label="Uskunani ta'mirga chiqarish (to'xtash vaqti hisoblanadi)" checked={out} onChange={setOut}
          hint="Uskuna holati «Ta'mirda» bo'ladi. Naryad yopilganda ASKUYE to'xtash davridagi ishlab chiqarish yo'qotishini hisoblaydi." />
        {wo.parts.some((p) => toNum(p.in_stock) < toNum(p.quantity_planned)) && (
          <Notice tone="warn">Rejalashtirilgan ayrim qismlar omborda yetarli emas — naryadni yopishdan oldin kirim qilish kerak.</Notice>
        )}
      </div>
    </Modal>
  );
}

function CompleteModal({ wo, onClose, onDone }: MP) {
  const { run, busy, error, fieldErrors } = useAction();
  const [hours, setHours] = useState("");
  const [notes, setNotes] = useState("");
  const [used, setUsed] = useState<Record<number, string>>(
    Object.fromEntries(wo.parts.map((p) => [p.part, String(toNum(p.quantity_used ?? p.quantity_planned))])));
  const valid = toNum(hours) > 0 && toNum(hours) <= 1000 && notes.trim().length >= 5
    && Object.values(used).every((v) => v !== "" && toNum(v) >= 0);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parts_used = Object.fromEntries(Object.entries(used).map(([k, v]) => [k, toNum(v)]));
    const r = await run("complete", () => api<WorkOrderDetail>(`/maintenance/work-orders/${wo.id}/complete`, {
      body: { labor_hours: toNum(hours), notes: notes.trim(), parts_used },
    }), "Ish bajarildi deb belgilandi");
    if (r) onDone(r);
  };
  return (
    <Modal open onClose={onClose} title="Ishni yakunlash" wide
      description="Bajarilgan ishni va haqiqatda sarflangan qismlarni kiriting. Naryadni rahbar tasdiqlab yopadi."
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="complete-form" icon={<CheckCircle2 className="size-4" />} loading={busy === "complete"} disabled={!valid}>
          Bajarildi
        </Button>
      </>}>
      <form id="complete-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} />
        <Input label="Mehnat sarfi, soat" type="number" inputMode="decimal" min={0.25} max={1000} step={0.25} required
          value={hours} onChange={(e) => setHours(e.target.value)} className="sm:w-56" error={fieldErrors.labor_hours} />
        <Textarea label="Bajarilgan ish" required maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="Nima bajarildi, nima almashtirildi, o'lchov natijalari" error={fieldErrors.notes}
          hint="Kamida 5 ta belgi" />
        {wo.parts.length > 0 && (
          <div>
            <div className="mb-2 text-[13px] font-medium text-ink-2">Sarflangan qismlar</div>
            <div className="divide-y divide-line rounded-xl border border-line">
              {wo.parts.map((p) => (
                <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium text-ink">{p.part_name}</div>
                    <div className="text-[12px] text-muted">{p.part_code} · rejada {qty(p.quantity_planned)} {p.uom}</div>
                  </div>
                  <input type="number" inputMode="decimal" min={0} step="any" aria-label={`${p.part_name} sarflangan miqdori`}
                    value={used[p.part] ?? ""} onChange={(e) => setUsed((u) => ({ ...u, [p.part]: e.target.value }))}
                    className="h-10 w-24 rounded-[10px] border border-line-strong bg-surface px-3 text-right text-sm tabular focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15" />
                  <span className="w-10 text-[12.5px] text-muted">{p.uom}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}

function CloseModal({ wo, onClose, onDone }: MP) {
  const { run, busy, error } = useAction();
  const lines = wo.parts.map((p) => ({ ...p, q: toNum(p.quantity_used ?? p.quantity_planned) })).filter((p) => p.q > 0);
  const short = lines.filter((p) => toNum(p.in_stock) < p.q);
  const submit = async () => {
    const r = await run("close", () => api<WorkOrderDetail>(`/maintenance/work-orders/${wo.id}/close`, { body: {} }), "Naryad yopildi");
    if (r) onDone(r);
  };
  return (
    <Modal open onClose={onClose} title="Naryadni yopish" description={`${wo.number} · ${wo.title}`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" icon={<ShieldCheck className="size-4" />} onClick={submit} loading={busy === "close"} disabled={short.length > 0}>
          Tasdiqlash va yopish
        </Button>
      </>}>
      <div className="flex flex-col gap-4 text-[13.5px]">
        <FormError message={error} />
        <p className="text-ink-2">Yopish qaytarib bo&apos;lmaydigan amal. Tizim avtomatik ravishda:</p>
        <ol className="flex flex-col gap-2.5">
          <Consequence n={1} title="Ombordan hisobdan chiqaradi">
            {lines.length ? lines.map((p) => `${p.part_name} — ${qty(p.q)} ${p.uom}`).join("; ") : "Naryadda qism yo'q."}
          </Consequence>
          <Consequence n={2} title="SKUD vaqtinchalik ruxsatlarini bekor qiladi">Naryad bo&apos;yicha berilgan zonaga kirish ruxsatlari yopiladi.</Consequence>
          <Consequence n={3} title="ASKUYE yo'qotishni hisoblaydi">
            {wo.downtime_start ? "To'xtash davridagi ishlab chiqarish yo'qotishi (MVt·soat va so'm) hisoblanadi." : "Uskuna ta'mirga chiqarilmagan — to'xtash yo'qotishi yo'q."}
          </Consequence>
          <Consequence n={4} title="Xarajatni qayd etadi">Qismlar narxi va mehnat haqi naryad hamda uskuna xarajatiga yoziladi.</Consequence>
        </ol>
        {short.length > 0 && (
          <Notice tone="bad">Omborda yetarli emas: {short.map((p) => `${p.part_name} (bor ${qty(p.in_stock)}, kerak ${qty(p.q)})`).join("; ")}.
            Avval «Ombor» bo&apos;limida kirim qiling.</Notice>
        )}
      </div>
    </Modal>
  );
}

function Consequence({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-subtle text-[12px] font-semibold tabular text-ink-2">{n}</span>
      <div><div className="font-medium text-ink">{title}</div><div className="text-muted">{children}</div></div>
    </li>
  );
}

function CancelModal({ wo, onClose, onDone }: MP) {
  const { run, busy, error, fieldErrors } = useAction();
  const [reason, setReason] = useState("");
  const submit = async () => {
    const r = await run("cancel", () => api<WorkOrderDetail>(`/maintenance/work-orders/${wo.id}/cancel`, { body: { reason: reason.trim() } }),
      "Naryad bekor qilindi");
    if (r) onDone(r);
  };
  return (
    <Modal open onClose={onClose} title="Naryadni bekor qilish" description={`${wo.number} · ${wo.title}`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Ortga</Button>
        <Button variant="danger" icon={<CircleSlash className="size-4" />} onClick={submit} loading={busy === "cancel"} disabled={reason.trim().length < 5}>
          Bekor qilish
        </Button>
      </>}>
      <div className="flex flex-col gap-4">
        <FormError message={error && !fieldErrors.reason ? error : undefined} />
        <Notice tone="warn">Qism rezervlari bo&apos;shatiladi, vaqtinchalik SKUD ruxsatlari bekor qilinadi, uskuna «Ishda» holatiga qaytadi.
          Sabab audit jurnaliga yoziladi.</Notice>
        <Textarea label="Sabab" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="Masalan: takroriy naryad, ish boshqa naryad doirasida bajariladi" error={fieldErrors.reason} hint="Kamida 5 ta belgi" />
      </div>
    </Modal>
  );
}
