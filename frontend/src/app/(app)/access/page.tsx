"use client";

import { DoorOpen, Download, Printer, Search, ShieldAlert, ShieldX, Siren, UserRound, Wifi } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, Grid, Input, Stat, Table, type Column } from "@/components/ui";
import { download } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { ago, dt, timeOnly } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import type { AccessSummary, OnSite, OnSitePerson } from "./_components/types";

export default function OnSitePage() {
  const canHr = useCan()("hr", "read");
  const { run, busy } = useAction();
  const [q, setQ] = useState("");
  const [zone, setZone] = useState<string | null>(null);
  const { data, error } = useSWR<OnSite>("/access/on-site", { refreshInterval: 10000 });
  const { data: sum } = useSWR<AccessSummary>("/access/summary", { refreshInterval: 10000 });

  const hazardous = data?.people.filter((p) => p.zone_hazardous).length ?? 0;
  const needle = q.trim().toLowerCase();
  const rows = data?.people.filter((p) => (!zone || p.zone === zone)
    && (!needle || p.full_name.toLowerCase().includes(needle) || p.detail.toLowerCase().includes(needle)));

  const columns: Column<OnSitePerson>[] = [
    { key: "n", header: "№", className: "w-10 text-muted", render: (p) => <span className="tabular">{(rows?.indexOf(p) ?? 0) + 1}</span> },
    { key: "name", header: "F.I.Sh.", render: (p) => (
      p.type === "employee" && canHr
        ? <Link href={`/hr/employees/${p.id}`} className="font-medium text-ink hover:text-brand">{p.full_name}</Link>
        : <span className="font-medium text-ink">{p.full_name}</span>
    ) },
    { key: "type", header: "Turi", render: (p) => p.type === "employee" ? <Badge tone="neutral">Xodim</Badge> : <Badge tone="warn">Mehmon</Badge> },
    { key: "detail", header: "Lavozim / tashkilot", render: (p) => <span className="text-ink-2">{p.detail}</span> },
    { key: "dep", header: "Bo'lim", render: (p) => p.department ?? <span className="text-faint">—</span> },
    { key: "zone", header: "Joylashuv", render: (p) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-ink">{p.zone}</span>
        {p.zone_hazardous && <Badge tone="bad" dot>Xavfli zona</Badge>}
      </div>
    ) },
    { key: "in", header: "Kirgan", render: (p) => (
      <div className="tabular">{timeOnly(p.entered_at)}<span className="ml-1.5 text-[12px] text-muted no-print">{ago(p.entered_at)}</span></div>
    ) },
  ];

  return (
    <>
      <div className="hidden print:block mb-4">
        <h1 className="text-xl font-semibold">Evakuatsiya ro&apos;yxati</h1>
        <p className="text-sm">Holat: {data ? dt(data.generated_at, { seconds: true }) : "—"} · Jami {data?.total ?? 0} kishi
          ({data?.employees ?? 0} xodim, {data?.visitors ?? 0} mehmon)</p>
      </div>

      <div className="no-print">
        <Grid cols={5}>
          <Stat label="Hozir hududda" value={data ? data.total : "—"} unit="kishi" icon={<DoorOpen className="size-4" />}
            hint={data ? `${data.employees} xodim · ${data.visitors} mehmon` : undefined} />
          <Stat label="Xavfli zonalarda" value={data ? hazardous : "—"} unit="kishi" icon={<ShieldAlert className="size-4" />}
            tone={hazardous ? "warn" : "neutral"} hint="Mashina zali, podstansiya va h.k." />
          <Stat label="Rad etilgan (24 soat)" value={sum ? sum.denied_24h : "—"} icon={<ShieldX className="size-4" />}
            tone={sum?.denied_hazardous_24h ? "bad" : sum?.denied_24h ? "warn" : "ok"}
            hint={sum ? `${sum.denied_hazardous_24h} tasi xavfli zonaga` : undefined} />
          <Stat label="Faol mehmon ruxsatnomalari" value={sum ? sum.visitors_active : "—"} icon={<UserRound className="size-4" />}
            hint="Mehmon va pudratchilar" />
          <Stat label="Oflayn terminallar" value={sum ? sum.devices_offline : "—"} icon={<Wifi className="size-4" />}
            tone={sum?.devices_offline ? "bad" : "ok"} hint={sum?.devices_offline ? "10 daqiqadan ortiq aloqa yo'q" : "Hammasi aloqada"} />
        </Grid>
      </div>

      <Card className="mt-6 print:mt-0 print:border-0 print:shadow-none">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Siren className="size-4 text-bad" aria-hidden />Hozir hududda kim bor</h2>
            <p className="text-[13px] text-muted">Turniket hodisalari bo&apos;yicha · har 10 soniyada yangilanadi{data ? ` · ${ago(data.generated_at)}` : ""}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Download className="size-4" />} loading={busy === "csv"}
              onClick={() => run("csv", () => download("/access/on-site?export=csv", "evakuatsiya.csv").then(() => true), "Evakuatsiya ro'yxati yuklab olindi")}>
              Evakuatsiya ro&apos;yxati (CSV)
            </Button>
            <Button icon={<Printer className="size-4" />} onClick={() => window.print()} disabled={!data}>Chop etish</Button>
          </div>
        </div>

        {data && (
          <div className="no-print flex flex-wrap items-end gap-3 border-y border-line px-5 py-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Zona bo'yicha filtr">
              <ZoneChip active={zone === null} onClick={() => setZone(null)} label="Barchasi" n={data.total} />
              {Object.entries(data.by_zone).map(([z, n]) => (
                <ZoneChip key={z} active={zone === z} onClick={() => setZone(zone === z ? null : z)} label={z} n={n}
                  hazardous={data.people.some((p) => p.zone === z && p.zone_hazardous)} />
              ))}
            </div>
            <div className="relative ml-auto w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 bottom-3 size-4 text-faint" aria-hidden />
              <Input label="Ism yoki lavozim" value={q} onChange={(e) => setQ(e.target.value)} className="[&_input]:pl-9" maxLength={100} />
            </div>
          </div>
        )}

        <Table columns={columns} rows={rows} rowKey={(p) => `${p.type}-${p.id}`} error={error} dense
          empty={needle || zone ? "Filtr bo'yicha hech kim topilmadi" : "Hozir hududda hech kim yo'q"}
          rowClassName={(p) => (p.zone_hazardous ? "bg-bad-soft/30" : "")} />
      </Card>
    </>
  );
}

function ZoneChip({ label, n, active, onClick, hazardous }: { label: string; n: number; active: boolean; onClick: () => void; hazardous?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition-colors cursor-pointer ${active
        ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink-2 hover:bg-subtle"}`}>
      {hazardous && <span className="size-1.5 rounded-full bg-bad" aria-label="xavfli zona" />}
      {label}
      <span className={`tabular ${active ? "text-white/80" : "text-muted"}`}>{n}</span>
    </button>
  );
}
