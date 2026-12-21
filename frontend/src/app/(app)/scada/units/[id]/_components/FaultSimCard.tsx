"use client";

import { FlaskConical } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardBody, CardHeader, FormError, Modal, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { useAction } from "@/lib/hooks";

type Fault = { id: number; unit: string; kind: string; kind_label: string; started_at: string; active: boolean };

const KINDS = [
  { value: "bearing", label: "Podshipnik eskirishi" },
  { value: "imbalance", label: "Rotor muvozanati buzilishi" },
  { value: "cooling", label: "Moy sovutish nosozligi" },
];

/**
 * DEMO: nosozlik simulyatsiyasi. Faqat administrator va faqat simulyatsiya rejimida ko'rinadi.
 * Stansiya bilan uchrashuvda modullararo ssenariyni (SCADA → AI → EAM → HRM → SKUD) ko'rsatish uchun.
 */
export function FaultSimCard({ unitId, unitCode }: { unitId: number; unitCode: string }) {
  const { data: faults, mutate } = useSWR<Fault[]>("/simulator/faults", { refreshInterval: 10000 });
  const [kind, setKind] = useState("bearing");
  const [confirm, setConfirm] = useState(false);
  const { run, busy, error, reset } = useAction();
  const active = (faults ?? []).filter((f) => f.active);
  const activeHere = active.find((f) => f.unit === unitCode);

  const start = async () => {
    const r = await run("start", () => api("/simulator/faults", { body: { unit: unitId, kind } }),
      "Simulyatsiya boshlandi. Parametrlar bir necha daqiqada o'zgara boshlaydi.");
    if (r) { setConfirm(false); mutate(); }
  };
  const stop = async (id: number) => {
    const r = await run(`stop-${id}`, () => api(`/simulator/faults/${id}/stop`, { body: {} }), "Simulyatsiya to'xtatildi.");
    if (r) mutate();
  };

  return (
    <Card className="border-dashed bg-subtle/40 shadow-none">
      <CardHeader
        title={<span className="flex items-center gap-2 text-ink-2"><FlaskConical className="size-4 text-faint" aria-hidden />Demo: nosozlik simulyatsiyasi</span>}
        subtitle="Stansiya bilan uchrashuvda modullararo ssenariyni ko'rsatish uchun (SCADA signali → AI tahlil → EAM naryad → HRM ijrochi → SKUD ruxsat). Faqat simulyatsiya rejimida va administratorga ko'rinadi." />
      <CardBody className="flex flex-col gap-4">
        {activeHere ? (
          <p className="text-[13px] text-ink-2">Bu agregatda simulyatsiya faol: <b>{activeHere.kind_label}</b> ({ago(activeHere.started_at)} boshlangan).</p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <Select label="Nosozlik turi" className="w-full sm:w-64" value={kind} onChange={(e) => setKind(e.target.value)} options={KINDS} />
            <Button variant="secondary" onClick={() => { reset(); setConfirm(true); }}>Simulyatsiyani boshlash</Button>
          </div>
        )}
        {active.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {active.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13.5px]">
                <span className="flex items-center gap-2">
                  <Badge tone="warn">Simulyatsiya</Badge>
                  <b className="text-ink">{f.unit}</b> · {f.kind_label}
                  <span className="text-muted">· {ago(f.started_at)}</span>
                </span>
                <Button size="sm" variant="secondary" loading={busy === `stop-${f.id}`} onClick={() => stop(f.id)}>To&apos;xtatish</Button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>

      <Modal open={confirm} onClose={() => setConfirm(false)} title={`${unitCode}: simulyatsiyani boshlaysizmi?`}
        description="Simulyatsiya qilingan ma'lumot bazada va interfeysda «simulyatsiya» deb belgilanadi."
        footer={<>
          <Button variant="ghost" onClick={() => setConfirm(false)}>Bekor qilish</Button>
          <Button variant="primary" loading={busy === "start"} onClick={start}>Boshlash</Button>
        </>}>
        <div className="flex flex-col gap-3 text-[13.5px] text-ink-2">
          <p>Tanlangan tur: <b className="text-ink">{KINDS.find((k) => k.value === kind)?.label}</b>.</p>
          <p>Parametrlar asta-sekin chegaradan chiqadi va haqiqiy zanjir ishga tushadi: SCADA avariya signali, Telegram/SMS xabarnoma,
            EAM da nuqson va naryad, ijrochi tayinlash va SKUD vaqtinchalik ruxsat. Ishchi stansiyada bu tugma ko&apos;rinmaydi.</p>
          <FormError message={error} />
        </div>
      </Modal>
    </Card>
  );
}
