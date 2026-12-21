"use client";

import { ClipboardCheck, PackagePlus, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, type Column, ErrorState, FormError, Input, Loading, Modal, Segmented, Table } from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { dt, money } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { qty } from "../_components/WorkOrderActions";
import { Pager, type Part, SearchBox, toNum, useEamRole } from "../_components/shared";

const PAGE = 50;
type Movement = { ts: string; delta: number; kind: string; kind_label: string; note: string; user: string | null; work_order: string | null };

export default function PartsPage() {
  return <Suspense fallback={<Loading />}><PartsInner /></Suspense>;
}

function PartsInner() {
  const sp = useSearchParams();
  const { manager } = useEamRole();
  const [q, setQ] = useState("");
  const [low, setLow] = useState<"all" | "low">(sp.get("low") === "true" ? "low" : "all");
  const [page, setPage] = useState(1);
  const [stock, setStock] = useState<{ part: Part; kind: "receipt" | "adjust" } | null>(null);
  const [history, setHistory] = useState<Part | null>(null);
  const [adding, setAdding] = useState(false);
  const { data, error, isLoading, mutate } = useSWR<Paged<Part>>("/maintenance/parts" + qs({ q: q.trim(), low: low === "low" ? "true" : "", page, page_size: PAGE }));

  const columns: Column<Part>[] = [
    { key: "code", header: "Kod", render: (p) => <span className="font-mono text-[12.5px] text-ink">{p.code}</span> },
    { key: "name", header: "Nomi", render: (p) => (
      <div className="min-w-[200px]"><div className="font-medium text-ink">{p.name}</div>
        {p.below_min && <Badge tone="warn" className="mt-1">Buyurtma bering · ~{p.lead_time_days} kun</Badge>}</div>
    ) },
    { key: "qty", header: "Qoldiq", align: "right", render: (p) => <span className={p.below_min ? "font-semibold text-warn" : "font-medium text-ink"}>{qty(p.quantity)} {p.uom}</span> },
    { key: "res", header: "Rezerv", align: "right", render: (p) => (toNum(p.reserved) ? qty(p.reserved) : <span className="text-faint">0</span>) },
    { key: "av", header: "Mavjud", align: "right", render: (p) => <span className={toNum(p.available) < 0 ? "font-medium text-bad" : ""}>{qty(p.available)}</span> },
    { key: "min", header: "Minimal", align: "right", render: (p) => qty(p.min_quantity) },
    { key: "cost", header: "Narxi", align: "right", render: (p) => <span className="whitespace-nowrap">{money(p.unit_cost)}</span> },
    { key: "lead", header: "Yetkazish", align: "right", render: (p) => `${p.lead_time_days} kun` },
    { key: "loc", header: "Joyi", render: (p) => p.location || <span className="text-faint">—</span> },
    ...(manager ? [{ key: "act", header: <span className="sr-only">Amallar</span>, align: "right" as const, render: (p: Part) => (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <Button size="sm" icon={<PackagePlus className="size-3.5" />} onClick={() => setStock({ part: p, kind: "receipt" })}>Kirim</Button>
        <Button size="sm" variant="ghost" icon={<ClipboardCheck className="size-3.5" />} onClick={() => setStock({ part: p, kind: "adjust" })}
          aria-label={`${p.name} — inventarizatsiya`}>Inventarizatsiya</Button>
      </div>
    ) }] : []),
  ];

  return (
    <>
      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Kod, nom yoki kalit so'z" />
            <Segmented label="Zaxira filtri" value={low} onChange={(v) => { setLow(v); setPage(1); }} options={[
              { value: "all", label: "Barchasi" }, { value: "low", label: "Zaxirasi kam" },
            ]} />
          </div>
          {manager && <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Qism qo&apos;shish</Button>}
        </div>
        <Table columns={columns} rows={data?.results} loading={isLoading} error={error} rowKey={(p) => p.id}
          onRowClick={(p) => setHistory(p)} rowClassName={(p) => (p.below_min ? "bg-warn-soft/30" : "")}
          empty={low === "low" ? "Barcha qismlar zaxirasi yetarli" : q ? "Qism topilmadi" : "Ombor bo'sh"} />
        {data && <Pager page={page} count={data.count} pageSize={PAGE} onPage={setPage} />}
      </Card>
      <p className="mt-3 text-[12.5px] text-muted">Qatorni bosing — qism harakatlari (kirim, naryad bo&apos;yicha chiqim, inventarizatsiya) ochiladi.
        «Rezerv» — ochiq naryadlarga ajratilgan miqdor.</p>

      {stock && <StockModal part={stock.part} kind={stock.kind} onClose={() => setStock(null)} onDone={() => { setStock(null); mutate(); }} />}
      {history && <MovementsModal part={history} onClose={() => setHistory(null)} />}
      {adding && <NewPartModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); mutate(); }} />}
    </>
  );
}

function StockModal({ part, kind, onClose, onDone }: { part: Part; kind: "receipt" | "adjust"; onClose: () => void; onDone: () => void }) {
  const { run, busy, error, fieldErrors } = useAction();
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const n = toNum(quantity);
  const after = toNum(part.quantity) + n;
  const ok = quantity !== "" && (kind === "receipt" ? n > 0 : n !== 0 && note.trim().length > 0) && after >= 0;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await run("stock", () => api(`/maintenance/parts/${part.id}/receipt`, { body: { kind, quantity: n, note: note.trim() } }),
      kind === "receipt" ? "Kirim qayd etildi" : "Inventarizatsiya qayd etildi");
    if (r) onDone();
  };
  return (
    <Modal open onClose={onClose} title={kind === "receipt" ? "Omborga kirim" : "Inventarizatsiya tuzatishi"} description={`${part.code} · ${part.name}`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="stock-form" loading={busy === "stock"} disabled={!ok}>Saqlash</Button>
      </>}>
      <form id="stock-form" onSubmit={submit} className="flex flex-col gap-4">
        <FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} />
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-subtle px-4 py-3 text-[13px]">
          <div><div className="text-muted">Hozirgi qoldiq</div><div className="font-semibold tabular text-ink">{qty(part.quantity)} {part.uom}</div></div>
          <div><div className="text-muted">Saqlangandan keyin</div>
            <div className={`font-semibold tabular ${after < 0 ? "text-bad" : "text-ink"}`}>{quantity === "" ? "—" : `${qty(after)} ${part.uom}`}</div></div>
        </div>
        <Input label={kind === "receipt" ? `Kirim miqdori, ${part.uom}` : `Farq (+ ortiqcha / − kamomad), ${part.uom}`} type="number" inputMode="decimal"
          step="any" min={kind === "receipt" ? 0 : undefined} required value={quantity} onChange={(e) => setQuantity(e.target.value)} error={fieldErrors.quantity}
          hint={kind === "adjust" ? "Masalan: sanoqda 2 ta kam chiqsa −2 kiriting" : undefined} />
        <Input label={kind === "receipt" ? "Izoh (yetkazib beruvchi, hujjat raqami)" : "Sabab"} required={kind === "adjust"} maxLength={200}
          value={note} onChange={(e) => setNote(e.target.value)} error={fieldErrors.note} />
      </form>
    </Modal>
  );
}

function MovementsModal({ part, onClose }: { part: Part; onClose: () => void }) {
  const { data, error } = useSWR<Movement[]>(`/maintenance/parts/${part.id}/movements`);
  const cols: Column<Movement>[] = [
    { key: "ts", header: "Vaqt", render: (m) => <span className="whitespace-nowrap tabular">{dt(m.ts)}</span> },
    { key: "k", header: "Turi", render: (m) => <Badge tone={m.kind === "receipt" ? "ok" : m.kind === "issue" ? "brand" : "neutral"}>{m.kind_label}</Badge> },
    { key: "d", header: "Miqdor", align: "right", render: (m) => <span className={`font-medium ${m.delta < 0 ? "text-ink" : "text-ok"}`}>{m.delta > 0 ? "+" : ""}{qty(m.delta)}</span> },
    { key: "n", header: "Izoh", render: (m) => (
      <div className="min-w-[160px]">{m.work_order ? <span className="font-mono text-[12.5px]">{m.work_order}</span> : null}
        {m.note && <div className="text-[12.5px] text-muted">{m.note}</div>}</div>
    ) },
    { key: "u", header: "Xodim", render: (m) => m.user ?? <span className="text-faint">Tizim</span> },
  ];
  return (
    <Modal open onClose={onClose} wide title={`${part.code} · ${part.name}`}
      description={<>Qoldiq <b className="font-medium text-ink tabular">{qty(part.quantity)} {part.uom}</b> · minimal {qty(part.min_quantity)} · oxirgi 200 ta harakat</>}>
      {error ? <ErrorState error={error} /> : (
        <div className="-mx-2"><Table columns={cols} rows={data} rowKey={(m) => `${m.ts}-${m.delta}-${m.kind}-${m.note}`} dense empty="Harakat yo'q" /></div>
      )}
      <p className="mt-3 text-[12.5px] text-muted">Naryad bo&apos;yicha chiqim naryad yopilganda avtomatik yoziladi.</p>
    </Modal>
  );
}

function NewPartModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { run, busy, error, fieldErrors } = useAction();
  const [f, setF] = useState({ code: "", name: "", uom: "dona", min_quantity: "0", unit_cost: "0", lead_time_days: "14", location: "", tags: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await run("new", () => api("/maintenance/parts", { body: {
      ...f, code: f.code.trim(), name: f.name.trim(), uom: f.uom.trim() || "dona", min_quantity: toNum(f.min_quantity), unit_cost: toNum(f.unit_cost),
      lead_time_days: Math.max(0, Math.round(toNum(f.lead_time_days))),
    } }), "Qism nomenklaturaga qo'shildi");
    if (r) onDone();
  };
  return (
    <Modal open onClose={onClose} wide title="Qism qo'shish" description="Boshlang'ich qoldiq qo'shilgandan keyin «Kirim» orqali kiritiladi (harakat tarixida qoladi)."
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="part-form" loading={busy === "new"} disabled={!f.code.trim() || !f.name.trim()}>Saqlash</Button>
      </>}>
      <form id="part-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} /></div>
        <Input label="Kod" required maxLength={30} value={f.code} onChange={set("code")} placeholder="Masalan: PDSH-23140" error={fieldErrors.code} />
        <Input label="O'lchov birligi" maxLength={10} value={f.uom} onChange={set("uom")} placeholder="dona, kg, l, m" error={fieldErrors.uom} />
        <Input className="sm:col-span-2" label="Nomi" required maxLength={150} value={f.name} onChange={set("name")} error={fieldErrors.name} />
        <Input label="Minimal zaxira" type="number" min={0} step="any" value={f.min_quantity} onChange={set("min_quantity")} error={fieldErrors.min_quantity}
          hint="Qoldiq shu miqdorga tushsa ogohlantirish beriladi" />
        <Input label="Narxi, so'm" type="number" min={0} step="any" value={f.unit_cost} onChange={set("unit_cost")} error={fieldErrors.unit_cost} />
        <Input label="Yetkazib berish muddati, kun" type="number" min={0} step={1} value={f.lead_time_days} onChange={set("lead_time_days")} error={fieldErrors.lead_time_days} />
        <Input label="Saqlash joyi" maxLength={60} value={f.location} onChange={set("location")} placeholder="Ombor, A-qator" error={fieldErrors.location} />
        <Input className="sm:col-span-2" label="Kalit so'zlar" maxLength={120} value={f.tags} onChange={set("tags")} placeholder="podshipnik, moy filtri" error={fieldErrors.tags} />
      </form>
    </Modal>
  );
}
