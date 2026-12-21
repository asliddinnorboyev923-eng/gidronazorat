"use client";

import { CheckCircle2, Pencil, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Badge, Button, Card, CardBody, CardHeader, Empty, ErrorState, Input, KV, Loading, Table, type Column, useToast } from "@/components/ui";
import { api, qs } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dateOnly, dt, num, timeOnly, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { CorrectionModal } from "./CorrectionModal";
import { type GapRange, type Meter, type Reading, SOURCE, dayRange, validDate } from "./lib";

const INTERVAL_MS = 30 * 60 * 1000;

export function MeterDetail({ meter, onClose, onChanged }: { meter: Meter; onClose: () => void; onChanged: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, []);

  return (
    <div ref={ref} className="mt-6 scroll-mt-6 fade-in">
      <Card>
        <CardHeader
          title={<span className="flex items-center gap-2">{meter.code}{meter.is_simulated && <Badge tone="idle">Simulyatsiya</Badge>}</span>}
          subtitle={meter.name}
          actions={<Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={onClose}>Yopish</Button>} />
        <CardBody className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-4 border-t border-line pt-3">
          <KV label="Model" value={meter.model_name || "—"} />
          <KV label="Seriya raqami" value={meter.serial} mono />
          <KV label="Aniqlik sinfi" value={meter.accuracy_class} />
          <KV label="Interval" value={`${meter.interval_min} daqiqa`} />
          <KV label="Agregat" value={meter.unit_code ?? "—"} />
          <KV label="Navbatdagi qiyoslash" value={dateOnly(meter.verification_due)} />
          <KV label="Oxirgi yozuv" value={dt(meter.last_reading_at)} />
          <KV label="Aloqa" value={meter.online ? <Badge tone="ok" dot>Aloqada</Badge> : <Badge tone="bad" dot>Aloqa yo&apos;q</Badge>} />
        </CardBody>
      </Card>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="xl:col-span-2"><Gaps meter={meter} onChanged={onChanged} /></div>
        <div className="xl:col-span-3"><Readings meter={meter} /></div>
      </div>
    </div>
  );
}

function Gaps({ meter, onChanged }: { meter: Meter; onChanged: () => void }) {
  const can = useCan();
  const toast = useToast();
  const { run, busy } = useAction();
  const [range] = useState(() => dayRange(todayISO(-6), todayISO()));
  const { data, error, mutate } = useSWR<{ meter: string; ranges: GapRange[] }>(`/energy/meters/${meter.id}/gaps` + qs(range));
  const { mutate: mutateKeys } = useSWRConfig();
  const total = data?.ranges.reduce((s, r) => s + r.intervals, 0) ?? 0;

  async function backfill() {
    const res = await run("backfill", () => api<{ loaded: number; remaining: number }>(`/energy/meters/${meter.id}/backfill`, { body: range }));
    if (!res) return;
    toast(res.remaining > 0
      ? `${res.loaded} ta interval qayta yuklandi, ${res.remaining} tasi hisoblagich xotirasida ham topilmadi`
      : `${res.loaded} ta interval qayta yuklandi`, res.remaining > 0 && res.loaded === 0 ? "bad" : "ok");
    await mutate();
    // Qayta yuklangan intervallar ko'rsatkichlar jadvalida ham ko'rinsin
    void mutateKeys((k) => typeof k === "string" && k.startsWith(`/energy/meters/${meter.id}/readings`));
    onChanged();
  }

  return (
    <Card className="h-full">
      <CardHeader title="Bo'shliqlar" subtitle="Oxirgi 7 kun · aloqa uzilgan intervallar"
        actions={can("energy", "write") && total > 0 ? (
          <Button size="sm" variant="primary" icon={<RefreshCw className="size-4" />} loading={busy === "backfill"} onClick={backfill}>
            Qayta yuklash
          </Button>
        ) : undefined} />
      <div className="border-t border-line">
        {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.ranges.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted">
            <CheckCircle2 className="size-5 text-ok" aria-hidden />
            Oxirgi 7 kunda bo&apos;shliq yo&apos;q — barcha intervallar qabul qilingan
          </div>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {data.ranges.map((r) => (
                <li key={r.from} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13.5px]">
                  <span className="tabular text-ink-2">{dt(r.from)} – {timeOnly(r.to)}</span>
                  <Badge tone="warn">{r.intervals} interval</Badge>
                </li>
              ))}
            </ul>
            <p className="border-t border-line px-5 py-3 text-[12.5px] leading-5 text-muted">
              Jami {total} ta 30 daqiqalik interval yo&apos;q. «Qayta yuklash» aloqa tiklangach hisoblagich xotirasidagi profildan
              faqat yetishmayotgan intervallarni yuklaydi; mavjud yozuvlar o&apos;zgarmaydi, amal audit jurnaliga yoziladi.
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

function Readings({ meter }: { meter: Meter }) {
  const can = useCan()("energy", "write");
  const [day, setDay] = useState(() => todayISO());
  const [editing, setEditing] = useState<Reading | null>(null);
  const key = validDate(day) ? `/energy/meters/${meter.id}/readings` + qs(dayRange(day, day)) : null;
  const { data, error, mutate } = useSWR<Reading[]>(key);
  const sumMwh = (data ?? []).reduce((s, r) => s + r.active_kwh, 0) / 1000;
  const corrected = (data ?? []).filter((r) => r.source === "corrected").length;

  const columns: Column<Reading>[] = [
    { key: "t", header: "Interval", render: (r) => (
      <span className="tabular text-ink">{timeOnly(r.period_start)}–{timeOnly(new Date(new Date(r.period_start).getTime() + INTERVAL_MS).toISOString())}</span>
    ) },
    { key: "a", header: "Aktiv, kVt·soat", align: "right", render: (r) => <span className="font-medium text-ink">{num(r.active_kwh, 1)}</span> },
    { key: "r", header: "Reaktiv, kvar·soat", align: "right", render: (r) => num(r.reactive_kvarh, 1) },
    { key: "s", header: "Manba", render: (r) => <Badge tone={SOURCE[r.source]?.tone ?? "neutral"}>{SOURCE[r.source]?.label ?? r.source}</Badge> },
    ...(can ? [{ key: "act", header: <span className="sr-only">Amal</span>, align: "right" as const, render: (r: Reading) => (
      <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(r)}
        aria-label={`${timeOnly(r.period_start)} intervalini tuzatish`}>Tuzatish</Button>
    ) }] : []),
  ];

  return (
    <Card className="h-full">
      <CardHeader title="Interval ko'rsatkichlari"
        subtitle={data ? `${data.length} / 48 interval · jami ${num(sumMwh, 2)} MVt·soat${corrected ? ` · ${corrected} ta tuzatilgan` : ""}` : "30 daqiqalik yozuvlar"}
        actions={<Input label="Kun" type="date" value={day} max={todayISO()} onChange={(e) => setDay(e.target.value)} className="w-40 [&>label]:sr-only" />} />
      <div className="border-t border-line max-h-[520px] overflow-y-auto">
        {!key ? <Empty>Kunni tanlang</Empty> : (
          <Table columns={columns} rows={data} error={error} rowKey={(r) => r.id} dense empty="Bu kun uchun yozuv yo'q" />
        )}
      </div>
      {editing && (
        <CorrectionModal reading={editing} meterCode={meter.code} onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); void mutate(); }} />
      )}
    </Card>
  );
}
