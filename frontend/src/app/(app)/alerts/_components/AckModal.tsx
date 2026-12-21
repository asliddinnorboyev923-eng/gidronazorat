"use client";

import { useState } from "react";
import { Button, FormError, Modal, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { SEVERITY } from "@/lib/labels";
import type { Alert } from "./types";

/** Kvitirovka (signalni tasdiqlash) — izoh bilan; amal audit jurnaliga yoziladi. */
export function AckModal({ alert, onClose, onDone }: { alert: Alert | null; onClose: () => void; onDone: () => void }) {
  const [comment, setComment] = useState("");
  const { run, busy, error, reset } = useAction();
  const close = () => { setComment(""); reset(); onClose(); };
  const submit = async () => {
    if (!alert) return;
    const r = await run("ack", () => api(`/alerts/${alert.id}/acknowledge`, { body: { comment: comment.trim() } }),
      "Signal tasdiqlandi (kvitirovka).");
    if (r) { setComment(""); onDone(); onClose(); }
  };
  return (
    <Modal open={!!alert} onClose={close} title="Kvitirovka"
      description={alert ? <>{SEVERITY[alert.severity]?.label ?? alert.severity}: {alert.title}</> : undefined}
      footer={<>
        <Button variant="ghost" onClick={close}>Bekor qilish</Button>
        <Button variant="primary" loading={busy === "ack"} onClick={submit}>Tasdiqlash</Button>
      </>}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Textarea label="Izoh (ixtiyoriy)" value={comment} maxLength={300} onChange={(e) => setComment(e.target.value)}
          placeholder="Masalan: smena boshlig'iga xabar berildi, ko'rik tayinlandi"
          hint="Kvitirovka signal ko'rilganini bildiradi; sabab bartaraf bo'lmasa, signal «Faol» holatda qoladi." />
        <FormError message={error} />
      </form>
    </Modal>
  );
}
