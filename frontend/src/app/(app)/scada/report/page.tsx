"use client";

import { Download, Printer } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardHeader, ErrorState, Grid, Input, Loading, Segmented, Stat, Table } from "@/components/ui";
import { download, qs } from "@/lib/api";
import { dateOnly, dt, duration, num, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { SEVERITY } from "@/lib/labels";

type Shift = "day" | "night";
type Report = {
  date: string; shift: Shift; from: string; to: string;
  units: { unit: string; generation_mwh: number; avg_power_mw: number; state_changes: number }[];
  total_generation_mwh: number;
  alarms: { time: string; severity: string; title: string; acknowledged_by: string | null; ack_at: string | null;
    response_seconds: number | null; comment: string }[];
  alarms_total: number; alarms_critical: number; unacknowledged: number; avg_response_seconds: number | null;
};

/** Joriy smena (Toshkent vaqti): kunduzgi 08:00–20:00, tungi 20:00–08:00. */
function currentShift(): { date: string; shift: Shift } {
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", hour12: false }));
  if (hour >= 8 && hour < 20) return { date: todayISO(), shift: "day" };
  return { date: hour < 8 ? todayISO(-1) : todayISO(), shift: "night" };
}

export default function ShiftReportPage() {
  const [sel, setSel] = useState(currentShift);
  const key = "/scada/shift-report" + qs({ date: sel.date, shift: sel.shift });
  const { data: r, error } = useSWR<Report>(sel.date ? key : null, { refreshInterval: 60000 });
  const { run, busy } = useAction();

  const exportCsv = () => run("csv", () => download("/scada/shift-report" + qs({ date: sel.date, shift: sel.shift, export: "csv" }),
    `smena-${sel.date}-${sel.shift}.csv`));

  return (
    <div className="flex flex-col gap-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <Input label="Sana" type="date" className="w-44" value={sel.date} max={todayISO()}
            onChange={(e) => setSel((s) => ({ ...s, date: e.target.value }))} />
          <Segmented label="Smena" value={sel.shift} onChange={(shift) => setSel((s) => ({ ...s, shift }))}
            options={[{ value: "day", label: "Kunduzgi 08–20" }, { value: "night", label: "Tungi 20–08" }]} />
        </div>
        <div className="flex gap-2">
          <Button icon={<Download className="size-4" />} loading={busy === "csv"} disabled={!r} onClick={exportCsv}>CSV yuklab olish</Button>
          <Button icon={<Printer className="size-4" />} disabled={!r} onClick={() => window.print()}>Chop etish</Button>
        </div>
      </div>

      {error && !r ? <ErrorState error={error} /> : !r ? <Loading /> : (
        <>
          <div>
            <h2 className="text-[17px] font-semibold text-ink">
              Smena hisoboti · {dateOnly(r.date)} · {r.shift === "day" ? "kunduzgi" : "tungi"} smena
            </h2>
            <p className="text-[13px] text-muted">{dt(r.from)} — {dt(r.to)}{new Date(r.to) > new Date() && " · smena davom etmoqda, qiymatlar hozirgacha"}</p>
          </div>
          <Grid cols={4}>
            <Stat label="Ishlab chiqarildi" value={num(r.total_generation_mwh, 1)} unit="MVt·soat" hint="SCADA quvvat o'lchovlari bo'yicha" />
            <Stat label="Signallar" value={r.alarms_total} tone={r.alarms_critical ? "bad" : "neutral"}
              hint={`${r.alarms_critical} avariya · ${r.alarms_total - r.alarms_critical} boshqa`} />
            <Stat label="Tasdiqlanmagan" value={r.unacknowledged} tone={r.unacknowledged ? "warn" : "ok"}
              hint={r.unacknowledged ? "Kvitirovka kutilmoqda" : "Barcha signallar ko'rilgan"} />
            <Stat label="O'rtacha javob vaqti" value={duration(r.avg_response_seconds)} hint="Signaldan kvitirovkagacha" />
          </Grid>

          <Card>
            <CardHeader title="Agregatlar bo'yicha" />
            <Table rowKey={(u) => u.unit} rows={r.units} columns={[
              { key: "u", header: "Agregat", render: (u) => <span className="font-medium text-ink">{u.unit}</span> },
              { key: "g", header: "Ishlab chiqarish, MVt·soat", align: "right", render: (u) => num(u.generation_mwh, 2) },
              { key: "p", header: "O'rtacha quvvat, MVt", align: "right", render: (u) => num(u.avg_power_mw, 2) },
              { key: "s", header: "Holat o'zgarishlari", align: "right", render: (u) => u.state_changes },
            ]} />
            <div className="flex justify-between border-t border-line px-4 py-3 text-[13.5px] font-semibold text-ink">
              <span>Jami</span><span className="tabular">{num(r.total_generation_mwh, 2)} MVt·soat</span>
            </div>
          </Card>

          <Card>
            <CardHeader title="Signallar jurnali" subtitle="SCADA signallari va kvitirovka" />
            <Table rowKey={(a) => a.time + a.title} rows={r.alarms} empty="Bu smenada SCADA signali bo'lmagan" columns={[
              { key: "t", header: "Vaqt", className: "whitespace-nowrap tabular", render: (a) => dt(a.time, { seconds: true }) },
              { key: "s", header: "Daraja", render: (a) => {
                const s = SEVERITY[a.severity] ?? SEVERITY.info;
                return <Badge tone={s.tone}>{s.label}</Badge>;
              } },
              { key: "ti", header: "Signal", render: (a) => <span className="text-ink">{a.title}</span> },
              { key: "b", header: "Tasdiqladi", render: (a) => a.acknowledged_by ?? <Badge tone="warn">Kutilmoqda</Badge> },
              { key: "r", header: "Javob vaqti", align: "right", className: "whitespace-nowrap", render: (a) => duration(a.response_seconds) },
              { key: "c", header: "Izoh", render: (a) => a.comment || <span className="text-faint">—</span> },
            ]} />
          </Card>
        </>
      )}
    </div>
  );
}
