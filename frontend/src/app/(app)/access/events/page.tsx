"use client";

import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, Input, Segmented, Select, Table, type Column } from "@/components/ui";
import { qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dt } from "@/lib/format";
import { Pager } from "../../hr/_components/common";
import { addDays } from "../../hr/_components/types";
import type { AccessEvent, Zone } from "../_components/types";

const PAGE = 50;
type G = "all" | "true" | "false";

export default function EventsPage() {
  const canHr = useCan()("hr", "read");
  const [granted, setGranted] = useState<G>("all");
  const [zone, setZone] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const { data: zones } = useSWR<Zone[]>("/access/zones");
  const { data, error } = useSWR<Paged<AccessEvent>>("/access/events" + qs({
    granted: granted === "all" ? undefined : granted, zone, from, to: to ? addDays(to, 1) : undefined, page, page_size: PAGE,
  }), { refreshInterval: page === 1 ? 10000 : 0 });
  const filtered = granted !== "all" || zone || from || to;
  const reset = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };

  const columns: Column<AccessEvent>[] = [
    { key: "ts", header: "Vaqt", render: (e) => <span className="tabular whitespace-nowrap">{dt(e.ts, { seconds: true })}</span> },
    { key: "zone", header: "Zona", render: (e) => <span className="font-medium text-ink">{e.zone_name}</span> },
    { key: "dev", header: "Terminal", render: (e) => <span className="font-mono text-[12px] text-muted">{e.device_code ?? "—"}</span> },
    { key: "dir", header: "Yo'nalish", render: (e) => e.direction === "in"
      ? <span className="inline-flex items-center gap-1 text-ink-2"><ArrowDownLeft className="size-3.5 text-brand" aria-hidden />Kirish</span>
      : <span className="inline-flex items-center gap-1 text-ink-2"><ArrowUpRight className="size-3.5 text-muted" aria-hidden />Chiqish</span> },
    { key: "who", header: "Shaxs", render: (e) => !e.person ? <span className="text-muted">Noma&apos;lum identifikator</span>
      : e.person.type === "employee" && canHr
        ? <Link href={`/hr/employees/${e.person.id}`} className="font-medium text-ink hover:text-brand">{e.person.name}</Link>
        : <span className="text-ink">{e.person.name}{e.person.type === "visitor" && <span className="ml-1.5 text-[12px] text-muted">mehmon</span>}</span> },
    { key: "cred", header: "Identifikator", render: (e) => <span className="font-mono text-[12px] text-muted">{e.credential_hint ? `…${e.credential_hint}` : "—"}</span> },
    { key: "res", header: "Natija", render: (e) => (
      <div className="flex flex-col items-start gap-0.5">
        <div className="flex items-center gap-1.5">
          {e.granted ? <Badge tone="ok" dot>Ruxsat</Badge> : <Badge tone="bad" dot>Rad etildi</Badge>}
          {e.simulated && <Badge tone="idle">Simulyatsiya</Badge>}
        </div>
        <span className="text-[12px] text-muted">{e.reason_text}</span>
      </div>
    ) },
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 px-5 pt-4 pb-4 border-b border-line">
        <Segmented label="Natija" value={granted} onChange={reset(setGranted)} options={[
          { value: "all", label: "Barchasi" }, { value: "true", label: "Ruxsat" }, { value: "false", label: "Rad etilgan" },
        ]} />
        <Select label="Zona" className="w-full sm:w-56" value={zone} onChange={(e) => reset(setZone)(e.target.value)}
          placeholder="Barcha zonalar" options={(zones ?? []).map((z) => ({ value: z.id, label: z.name }))} />
        <Input label="Sanadan" type="date" className="w-40" value={from} max={to || undefined} onChange={(e) => reset(setFrom)(e.target.value)} />
        <Input label="Sanagacha" type="date" className="w-40" value={to} min={from || undefined} onChange={(e) => reset(setTo)(e.target.value)} />
        {filtered && (
          <Button variant="ghost" onClick={() => { setGranted("all"); setZone(""); setFrom(""); setTo(""); setPage(1); }}>Filtrni tozalash</Button>
        )}
        <span className="ml-auto text-[13px] text-muted tabular">{data ? `${data.count} ta hodisa` : ""}{page === 1 ? " · jonli" : ""}</span>
      </div>
      <Table columns={columns} rows={data?.results} rowKey={(e) => e.id} error={error} dense
        empty={filtered ? "Filtr bo'yicha hodisa topilmadi" : "Hodisalar yo'q"}
        rowClassName={(e) => (e.granted ? "" : "bg-bad-soft/30")} />
      <Pager page={page} count={data?.count} pageSize={PAGE} onPage={setPage} />
    </Card>
  );
}
