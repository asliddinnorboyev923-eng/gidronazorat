"use client";

import { AlertTriangle, BellRing, Clock, Search, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Button, Card, CardBody, Empty, ErrorState, Grid, Loading, Notice, PageHeader, Segmented, Select, Stat } from "@/components/ui";
import { qs, type Paged } from "@/lib/api";
import { duration } from "@/lib/format";
import { MODULE_LABEL } from "@/lib/labels";
import { AckModal } from "./_components/AckModal";
import { AlertRow } from "./_components/AlertRow";
import type { Alert } from "./_components/types";

type Summary = {
  unacknowledged: number; critical: number; warning: number; active: number; by_module: Record<string, number>;
  avg_response_seconds_30d: number | null;
};
type View = "open" | "active" | "all";

const MODULES = ["scada", "energy", "maintenance", "hr", "access"];
const PAGE_SIZE = 25;

export default function AlertsPage() {
  return <Suspense fallback={<Loading />}><AlertCenter /></Suspense>;
}

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function AlertCenter() {
  const sp = useSearchParams();
  const router = useRouter();
  const focusId = Number(sp.get("id")) || null;
  const [view, setView] = useState<View>("open");
  const [module, setModule] = useState(() => (MODULES.includes(sp.get("module") ?? "") ? sp.get("module")! : ""));
  const [severity, setSeverity] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [ack, setAck] = useState<Alert | null>(null);
  const search = useDebounced(q.trim());

  useEffect(() => { setPage(1); }, [view, module, severity, search]);

  const listKey = "/alerts" + qs({
    open: view === "open" ? "true" : undefined, status: view === "active" ? "active" : undefined,
    module, severity, q: search, page, page_size: PAGE_SIZE,
  });
  const { data, error, mutate } = useSWR<Paged<Alert>>(listKey, { refreshInterval: 5000 });
  const { data: sum, mutate: mutateSum } = useSWR<Summary>("/alerts/summary", { refreshInterval: 5000 });
  const { data: focus, error: focusErr, mutate: mutateFocus } = useSWR<Alert>(focusId ? `/alerts/${focusId}` : null, { refreshInterval: 5000 });

  const focusRef = useRef<HTMLLIElement>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (focus && focusRef.current && !scrolled.current) {
      scrolled.current = true;
      focusRef.current.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }, [focus]);

  const refresh = () => { mutate(); mutateSum(); mutateFocus(); };
  const pages = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1;
  const filtered = module || severity || search;
  const clearFocus = () => router.replace(module ? `/alerts?module=${module}` : "/alerts");

  return (
    <>
      <PageHeader title="Ogohlantirishlar markazi"
        subtitle="Barcha modullar (SCADA, ASKUYE, EAM, HRM, SKUD) uchun yagona markaz: signal, kvitirovka va Telegram/SMS xabarnomalari." />

      <Grid cols={4}>
        <Stat label="Kvitirovka kutmoqda" value={sum?.unacknowledged ?? "—"} icon={<BellRing className="size-4" />}
          tone={sum?.critical ? "bad" : sum?.unacknowledged ? "warn" : "ok"}
          hint={sum ? `${sum.critical} avariya · ${sum.warning} ogohlantirish` : undefined} />
        <Stat label="Tasdiqlanmagan avariyalar" value={sum?.critical ?? "—"} icon={<AlertTriangle className="size-4" />}
          tone={sum?.critical ? "bad" : "ok"} hint={sum?.critical ? "Darhol ko'rib chiqing" : "Avariya signali yo'q"} />
        <Stat label="Faol signallar" value={sum?.active ?? "—"} tone={sum?.active ? "warn" : "neutral"} hint="Sababi hali bartaraf bo'lmagan" />
        <Stat label="O'rtacha javob vaqti" value={duration(sum?.avg_response_seconds_30d)} icon={<Clock className="size-4" />}
          hint="Avariya signallari, oxirgi 30 kun" />
      </Grid>

      {sum && Object.keys(sum.by_module).length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-muted">Kvitirovka kutayotganlar modullar bo&apos;yicha:</span>
          {Object.entries(sum.by_module).map(([m, n]) => (
            <button key={m} type="button" onClick={() => { setModule(m); setView("open"); }} aria-pressed={module === m}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium transition-colors ${module === m ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink-2 hover:bg-subtle"}`}>
              {MODULE_LABEL[m] ?? m}<span className="tabular opacity-80">{n}</span>
            </button>
          ))}
        </div>
      )}

      {focusId && (
        <section className="mt-6" aria-label="Tanlangan signal">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">Tanlangan signal</h2>
            <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={clearFocus}>Yopish</Button>
          </div>
          {focusErr && !focus ? <Notice tone="bad">Signal topilmadi yoki uni ko&apos;rish huquqingiz yo&apos;q.</Notice>
            : !focus ? <Loading /> : (
              <Card><ul><AlertRow ref={focusRef} a={focus} onAck={setAck} highlighted /></ul></Card>
            )}
        </section>
      )}

      <Card className="mt-6">
        <CardBody className="flex flex-col gap-3 pt-4 lg:flex-row lg:items-end">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink-2">Ko&apos;rinish</span>
            <Segmented label="Ko'rinish" value={view} onChange={setView} options={[
              { value: "open", label: "Kvitirovka kutayotgan" }, { value: "active", label: "Faol" }, { value: "all", label: "Barchasi" },
            ]} />
          </div>
          <Select label="Modul" className="lg:w-44" value={module} onChange={(e) => setModule(e.target.value)} placeholder="Barcha modullar"
            options={MODULES.map((m) => ({ value: m, label: MODULE_LABEL[m] }))} />
          <Select label="Daraja" className="lg:w-44" value={severity} onChange={(e) => setSeverity(e.target.value)} placeholder="Barcha darajalar"
            options={[{ value: "critical", label: "Avariya" }, { value: "warning", label: "Ogohlantirish" }, { value: "info", label: "Ma'lumot" }]} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor="alert-q" className="text-[13px] font-medium text-ink-2">Qidiruv</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
              <input id="alert-q" type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder="Sarlavha bo'yicha"
                className="h-10 w-full rounded-[10px] border border-line-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-faint focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15" />
            </div>
          </div>
          {filtered && (
            <Button variant="ghost" onClick={() => { setModule(""); setSeverity(""); setQ(""); }}>Filtrlarni tozalash</Button>
          )}
        </CardBody>
        <div className="border-t border-line">
          {error && !data ? <ErrorState error={error} /> : !data ? <Loading /> : data.results.length === 0 ? (
            <Empty>{view === "open" && !filtered ? "Kvitirovka kutayotgan signal yo'q — hammasi ko'rib chiqilgan." : "Tanlangan filtr bo'yicha signal topilmadi."}</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {data.results.map((a) => <AlertRow key={a.id} a={a} onAck={setAck} highlighted={a.id === focusId} />)}
            </ul>
          )}
        </div>
        {data && data.count > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[13px] text-muted">
            <span className="tabular">{data.count} ta signal · {page}/{pages} sahifa</span>
            <div className="flex gap-2">
              <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Oldingi</Button>
              <Button size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Keyingi</Button>
            </div>
          </div>
        )}
      </Card>

      <AckModal alert={ack} onClose={() => setAck(null)} onDone={refresh} />
    </>
  );
}
