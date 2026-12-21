"use client";

import { Download, FileCheck2, PackagePlus } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardBody, CardHeader, FormError, Input, Notice, Table, type Column } from "@/components/ui";
import { type Paged, api, download, qs } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dt, localInputToISO, num, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { type DispatchExport, EXPORT_STATUS } from "../_components/lib";
import { Pager } from "../_components/Pager";

const MAX_MS = 31 * 86400000;

export default function ExportsPage() {
  const can = useCan()("energy", "write");
  const [page, setPage] = useState(1);
  const { data, error, mutate } = useSWR<Paged<DispatchExport>>("/energy/exports" + qs({ page: page > 1 ? page : undefined }));
  const { run, busy } = useAction();

  const columns: Column<DispatchExport>[] = [
    { key: "c", header: "Tayyorlangan", render: (e) => (
      <div><div className="tabular text-ink">{dt(e.created_at)}</div><div className="text-[12px] text-muted">{e.created_by_name ?? "Tizim"}</div></div>
    ) },
    { key: "p", header: "Davr", render: (e) => <span className="tabular whitespace-nowrap">{dt(e.period_start)} – {dt(e.period_end)}</span> },
    { key: "r", header: "Qatorlar", align: "right", render: (e) => num(e.rows, 0) },
    { key: "s", header: "Holat", render: (e) => (
      <div className="flex flex-col items-start gap-0.5">
        <Badge tone={EXPORT_STATUS[e.status]?.tone ?? "neutral"} dot>{EXPORT_STATUS[e.status]?.label ?? e.status}</Badge>
        {e.sent_at && <span className="text-[12px] text-muted tabular">{dt(e.sent_at)}</span>}
      </div>
    ) },
    { key: "d", header: "Izoh", render: (e) => <span className="block max-w-[260px] truncate text-muted" title={e.detail}>{e.detail || "—"}</span> },
    { key: "h", header: "SHA-256", render: (e) => (
      <span className="font-mono text-[12px] text-ink-2" title={e.checksum}>{e.checksum.slice(0, 12)}…{e.checksum.slice(-4)}</span>
    ) },
    { key: "a", header: <span className="sr-only">Amal</span>, align: "right", render: (e) => (
      <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} loading={busy === `dl-${e.id}`}
        onClick={() => run(`dl-${e.id}`, () => download(`/energy/exports/${e.id}/download`, `askuye-${e.id}.txt`))}>
        Yuklab olish
      </Button>
    ) },
  ];

  return (
    <>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="Markaziy dispetcherlikka uzatish"
            subtitle="Tijorat hisobi ma'lumotlarini paket ko'rinishida tayyorlash va yuborish" />
          <CardBody className="flex flex-col gap-3 text-[13.5px] leading-6 text-ink-2">
            <p>
              Paket tanlangan davrdagi barcha hisoblagichlarning 30 daqiqalik yozuvlarini o&apos;z ichiga oladi: hisoblagich kodi va seriya raqami,
              interval boshi, aktiv va reaktiv energiya hamda manba belgisi (avtomatik / qayta yuklangan / tuzatilgan).
            </p>
            <p>
              Har bir paketga <b className="font-semibold text-ink">SHA-256 nazorat yig&apos;indisi</b> hisoblanadi — qabul qiluvchi tomon faylning yo&apos;lda
              o&apos;zgarmaganini shu orqali tekshiradi. Har bir tayyorlash va yuklab olish audit jurnaliga yoziladi.
            </p>
            <Notice tone="brand" icon={<FileCheck2 className="size-4" />}>
              Uzatish formati markaziy dispetcherlik bilan keyin kelishiladi. Hozircha paket <span className="font-mono text-[12.5px]">GN-ASKUYE/1</span> formatida
              tayyorlanadi; qabul qiluvchi manzil sozlanmaguncha u «Tayyorlangan» holatida qoladi va yuklab olib topshirish mumkin.
            </Notice>
          </CardBody>
        </Card>
        <div className="xl:col-span-2">
          {can ? <PrepareForm onDone={() => { setPage(1); void mutate(); }} /> : (
            <Card className="h-full">
              <CardHeader title="Paket tayyorlash" />
              <CardBody><Notice tone="warn">Paket tayyorlash uchun ASKUYE moduliga yozish huquqi kerak. Tayyor paketlarni yuklab olishingiz mumkin.</Notice></CardBody>
            </Card>
          )}
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader title="Paketlar tarixi" subtitle={data ? `Jami ${data.count} ta paket` : undefined} />
        <div className="border-t border-line">
          <Table columns={columns} rows={data?.results} error={error} rowKey={(e) => e.id} empty="Hali paket tayyorlanmagan" />
        </div>
        <Pager page={page} count={data?.count} onChange={setPage} />
      </Card>
    </>
  );
}

function PrepareForm({ onDone }: { onDone: () => void }) {
  const { run, busy, error } = useAction();
  const [from, setFrom] = useState(() => `${todayISO(-1)}T00:00`);
  const [to, setTo] = useState(() => `${todayISO()}T00:00`);
  const [last, setLast] = useState<DispatchExport | null>(null);

  const fromISO = localInputToISO(from), toISO = localInputToISO(to);
  const span = from && to ? new Date(toISO).getTime() - new Date(fromISO).getTime() : NaN;
  const invalid = Number.isNaN(span) ? "Davrni to'liq kiriting."
    : span <= 0 ? "Tugash vaqti boshlanishdan keyin bo'lishi kerak."
      : span > MAX_MS ? "Bitta paket davri 31 kundan oshmasligi kerak." : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (invalid) return;
    const res = await run("prepare", () => api<DispatchExport>("/energy/exports", { body: { from: fromISO, to: toISO } }),
      "Paket tayyorlandi");
    if (res) { setLast(res); onDone(); }
  }

  return (
    <Card className="h-full">
      <CardHeader title="Paket tayyorlash" subtitle="Stansiya vaqti (Toshkent, UTC+5) · ko'pi bilan 31 kun" />
      <CardBody>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Boshlanish" type="datetime-local" step={1800} required value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input label="Tugash" type="datetime-local" step={1800} required value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          {invalid && <p className="text-[12.5px] text-bad" role="alert">{invalid}</p>}
          <FormError message={error} />
          <Button type="submit" variant="primary" icon={<PackagePlus className="size-4" />} loading={busy === "prepare"} disabled={!!invalid}>
            Paket tayyorlash
          </Button>
          {last && (
            <div className="rounded-xl border border-line bg-subtle/50 px-4 py-3 text-[13px] fade-in">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">#{last.id} · {num(last.rows, 0)} qator</span>
                <Badge tone={EXPORT_STATUS[last.status]?.tone ?? "neutral"}>{EXPORT_STATUS[last.status]?.label ?? last.status}</Badge>
              </div>
              <div className="mt-1 break-all font-mono text-[11.5px] text-muted">SHA-256: {last.checksum}</div>
              {last.detail && <div className="mt-1 text-muted">{last.detail}</div>}
            </div>
          )}
        </form>
      </CardBody>
    </Card>
  );
}
