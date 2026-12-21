"use client";

import { useState } from "react";
import useSWR from "swr";
import { Badge, Card, CardHeader, Table, type Column } from "@/components/ui";
import { type Paged, qs } from "@/lib/api";
import { ago, dateOnly, dt, todayISO } from "@/lib/format";
import { type Meter, KIND, daysBetween } from "../_components/lib";
import { MeterDetail } from "../_components/MeterDetail";
import { Pager } from "../_components/Pager";

function Verification({ due }: { due: string | null }) {
  if (!due) return <span className="text-faint">—</span>;
  const left = daysBetween(todayISO(), due);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="tabular">{dateOnly(due)}</span>
      {left < 0 ? <Badge tone="bad">Muddati o&apos;tgan</Badge>
        : left <= 60 ? <Badge tone="warn">{left} kun qoldi</Badge> : null}
    </div>
  );
}

export default function MetersPage() {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const { data, error, mutate } = useSWR<Paged<Meter>>("/energy/meters" + qs({ page: page > 1 ? page : undefined }),
    { refreshInterval: 60000 });
  const meter = data?.results.find((m) => m.id === selected) ?? null;

  const columns: Column<Meter>[] = [
    { key: "code", header: "Hisoblagich", render: (m) => (
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-medium text-ink">{m.code}</span>
          {m.is_simulated && <Badge tone="idle">Simulyatsiya</Badge>}
        </div>
        <div className="text-[12px] text-muted truncate max-w-[260px]">{m.name}</div>
      </div>
    ) },
    { key: "kind", header: "Turi", render: (m) => <Badge tone={KIND[m.kind]?.tone ?? "neutral"}>{KIND[m.kind]?.label ?? m.kind_label}</Badge> },
    { key: "unit", header: "Agregat", render: (m) => m.unit_code ?? <span className="text-faint">—</span> },
    { key: "serial", header: "Seriya · sinf", render: (m) => (
      <div><div className="font-mono text-[12.5px] text-ink">{m.serial}</div><div className="text-[12px] text-muted">aniqlik {m.accuracy_class}</div></div>
    ) },
    { key: "cert", header: "Sertifikat", render: (m) => m.certified ? <Badge tone="ok">Bor</Badge> : <Badge tone="bad">Yo&apos;q</Badge> },
    { key: "ver", header: "Qiyoslash", render: (m) => <Verification due={m.verification_due} /> },
    { key: "online", header: "Aloqa", render: (m) => m.online
      ? <Badge tone="ok" dot>Aloqada</Badge> : <Badge tone="bad" dot>Aloqa yo&apos;q</Badge> },
    { key: "gaps", header: "Bo'shliqlar (24 s)", align: "right", render: (m) => m.missing_24h > 0
      ? <Badge tone="warn">{m.missing_24h} interval</Badge> : <span className="text-muted">0</span> },
    { key: "last", header: "Oxirgi yozuv", align: "right", render: (m) => m.last_reading_at
      ? <span title={dt(m.last_reading_at)}>{ago(m.last_reading_at)}</span> : <span className="text-faint">—</span> },
  ];

  const offline = data?.results.filter((m) => !m.online).length ?? 0;
  const withGaps = data?.results.filter((m) => m.missing_24h > 0).length ?? 0;

  return (
    <>
      <Card>
        <CardHeader title="Tijorat hisoblagichlari"
          subtitle={data ? `${data.count} ta hisoblagich · 30 daqiqalik avtomatik yig'ish · batafsil ko'rish uchun qatorni tanlang` : "30 daqiqalik avtomatik yig'ish"}
          actions={data && (offline > 0 || withGaps > 0) ? (
            <div className="flex gap-2">
              {offline > 0 && <Badge tone="bad">{offline} ta aloqasiz</Badge>}
              {withGaps > 0 && <Badge tone="warn">{withGaps} tasida bo&apos;shliq</Badge>}
            </div>
          ) : undefined} />
        <div className="border-t border-line">
          <Table columns={columns} rows={data?.results} error={error} rowKey={(m) => m.id}
            onRowClick={(m) => setSelected((s) => (s === m.id ? null : m.id))}
            rowClassName={(m) => (m.id === selected ? "bg-brand-soft/50" : "")} empty="Hisoblagichlar ro'yxatga olinmagan" />
        </div>
        <Pager page={page} count={data?.count} onChange={(p) => { setPage(p); setSelected(null); }} />
      </Card>

      {meter && <MeterDetail key={meter.id} meter={meter} onClose={() => setSelected(null)} onChanged={() => mutate()} />}
    </>
  );
}
