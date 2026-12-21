"use client";

import { ChevronDown, ExternalLink } from "lucide-react";
import Link from "next/link";
import { forwardRef, useState } from "react";
import { Badge, Button, Dot } from "@/components/ui";
import { dt, duration } from "@/lib/format";
import { MODULE_LABEL, SEVERITY } from "@/lib/labels";
import { CHANNEL_LABEL, DELIVERY_STATUS, type Alert } from "./types";

/** Bitta signal qatori: daraja, modul, holat, kvitirovka va xabarnomalar (Telegram/SMS) tarixi. */
export const AlertRow = forwardRef<HTMLLIElement, { a: Alert; onAck: (a: Alert) => void; highlighted?: boolean }>(
  function AlertRow({ a, onAck, highlighted = false }, ref) {
    const [open, setOpen] = useState(false);
    const sev = SEVERITY[a.severity] ?? SEVERITY.info;
    const woId = typeof a.data?.work_order_id === "number" ? a.data.work_order_id : null;
    const unitId = a.module === "scada" && typeof a.data?.unit_id === "number" ? a.data.unit_id : null;
    const panelId = `alert-${a.id}-deliveries`;
    return (
      <li ref={ref} id={`alert-${a.id}`}
        className={`px-5 py-4 transition-colors ${highlighted ? "bg-brand-soft/60 ring-1 ring-inset ring-brand/30" : ""}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Dot tone={sev.tone} pulse={a.severity === "critical" && !a.acknowledged} className="mt-1.5 hidden shrink-0 sm:inline-block" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={sev.tone}>{sev.label}</Badge>
              <Badge>{MODULE_LABEL[a.module] ?? a.module}</Badge>
              <Badge tone={a.status === "active" ? "warn" : "ok"}>{a.status === "active" ? "Faol" : "Bartaraf bo'lgan"}</Badge>
              {a.acknowledged ? <Badge tone="ok">Tasdiqlangan</Badge> : <Badge tone="bad">Kvitirovka kutilmoqda</Badge>}
              {a.simulated && <Badge tone="idle">Simulyatsiya</Badge>}
              {a.occurrences > 1 && <Badge tone="neutral">{a.occurrences} marta takrorlandi</Badge>}
            </div>
            <div className="mt-1.5 text-[14px] font-semibold leading-5 text-ink">{a.title}</div>
            {a.message && <p className="mt-0.5 text-[13px] leading-5 text-ink-2">{a.message}</p>}
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
              <span className="tabular">Yuzaga keldi: {dt(a.created_at, { seconds: true })}</span>
              {a.occurrences > 1 && <span className="tabular">oxirgi: {dt(a.last_seen_at, { seconds: true })}</span>}
              {a.cleared_at && <span className="tabular">bartaraf: {dt(a.cleared_at, { seconds: true })}</span>}
              {a.acknowledged && (
                <span>
                  Tasdiqladi: <b className="font-medium text-ink-2">{a.ack_by_name ?? "—"}</b>, <span className="tabular">{dt(a.ack_at, { seconds: true })}</span>
                  {" "}· javob vaqti <b className="font-medium tabular text-ink-2">{duration(a.response_seconds)}</b>
                </span>
              )}
            </div>
            {a.ack_comment && <p className="mt-1 text-[12.5px] text-ink-2">Izoh: «{a.ack_comment}»</p>}
            {(woId || unitId) && (
              <div className="mt-2 flex flex-wrap gap-3 text-[13px]">
                {woId && (
                  <Link href={`/maintenance/work-orders/${woId}`} className="inline-flex items-center gap-1 font-medium text-brand hover:text-brand-ink">
                    Naryad {typeof a.data.work_order_number === "string" ? a.data.work_order_number : `#${woId}`}<ExternalLink className="size-3.5" aria-hidden />
                  </Link>
                )}
                {unitId && (
                  <Link href={`/scada/units/${unitId}`} className="inline-flex items-center gap-1 font-medium text-brand hover:text-brand-ink">
                    Agregat va AI tahlil<ExternalLink className="size-3.5" aria-hidden />
                  </Link>
                )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
            {a.can_ack && <Button size="sm" variant="primary" onClick={() => onAck(a)}>Kvitirovka</Button>}
            <Button size="sm" variant="ghost" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}
              icon={<ChevronDown className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />}>
              Xabarnomalar ({a.deliveries.length})
            </Button>
          </div>
        </div>
        {open && (
          <div id={panelId} className="mt-3 rounded-xl border border-line bg-surface sm:ml-5">
            {a.deliveries.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-muted">
                Telegram/SMS xabarnoma yuborilmagan: bu modul va daraja uchun faol qabul qiluvchi yo&apos;q.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-line text-[12px] text-muted">
                      <th scope="col" className="px-4 py-2 text-left font-medium">Kanal</th>
                      <th scope="col" className="px-4 py-2 text-left font-medium">Qabul qiluvchi</th>
                      <th scope="col" className="px-4 py-2 text-left font-medium">Manzil</th>
                      <th scope="col" className="px-4 py-2 text-left font-medium">Holat</th>
                      <th scope="col" className="px-4 py-2 text-left font-medium">Tafsilot</th>
                      <th scope="col" className="px-4 py-2 text-right font-medium">Vaqt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.deliveries.map((d, i) => {
                      const s = DELIVERY_STATUS[d.status] ?? { label: d.status, tone: "idle" as const };
                      return (
                        <tr key={i} className="border-b border-line last:border-0">
                          <td className="px-4 py-2 text-ink">{CHANNEL_LABEL[d.channel] ?? d.channel}</td>
                          <td className="px-4 py-2 text-ink-2">{d.recipient_name}</td>
                          <td className="px-4 py-2 font-mono text-[12px] text-muted">{d.address_masked}</td>
                          <td className="px-4 py-2"><Badge tone={s.tone}>{s.label}</Badge></td>
                          <td className="px-4 py-2 text-muted">{d.detail || "—"}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-right tabular text-muted">{dt(d.created_at, { seconds: true })}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </li>
    );
  });
