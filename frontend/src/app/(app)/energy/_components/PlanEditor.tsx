"use client";

import { Check, Save } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardHeader, Input, Table, type Column, useToast } from "@/components/ui";
import { api, qs } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { monthISO, num, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { type Plan, type Report, daysOfMonth, monthLabel, monthRange, weekday } from "./lib";

type Draft = { plan: string; note: string };
type Row = { date: string; plan?: Plan; fact: number | null };

const cell =
  "h-8 w-full rounded-[8px] border border-line-strong bg-surface px-2.5 text-[13px] text-ink transition-colors focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15 aria-[invalid=true]:border-bad";

function parsePlan(v: string): number | null {
  const n = Number(v.replace(",", ".").replace(/\s/g, ""));
  return v.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null;
}

/** Ishlab chiqarish rejasi: tanlangan oy kunlari bo'yicha reja (MVt·soat) — reja-fakt hisobotlari shu jadvalga tayanadi. */
export function PlanEditor() {
  const [month, setMonth] = useState(() => monthISO());
  const valid = /^\d{4}-\d{2}$/.test(month);
  return (
    <Card className="mt-6 scroll-mt-6">
      <div id="reja" />
      <CardHeader title="Ishlab chiqarish rejasi"
        subtitle="Kunlik reja, MVt·soat · reja-fakt hisobotlari va bosh sahifadagi bajarilish foizi shu rejaga tayanadi"
        actions={<Input label="Oy" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44 [&>label]:sr-only" />} />
      {valid ? <MonthPlan key={month} month={month} /> : <p className="border-t border-line px-5 py-4 text-sm text-muted">Oyni tanlang.</p>}
    </Card>
  );
}

function MonthPlan({ month }: { month: string }) {
  const can = useCan()("energy", "write");
  const toast = useToast();
  const { run, busy } = useAction();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const { data: plans, error, mutate } = useSWR<Plan[]>("/energy/plans" + qs({ month }));
  const { data: report } = useSWR<Report>("/energy/report" + qs({ granularity: "day", ...monthRange(month) }));

  const today = todayISO();
  const byDate = new Map((plans ?? []).map((p) => [p.date, p]));
  const factBy = new Map((report?.rows ?? []).map((r) => [r.period.slice(0, 10), r.generation_mwh]));
  const rows: Row[] | undefined = plans && daysOfMonth(month).map((date) => ({ date, plan: byDate.get(date), fact: factBy.get(date) ?? null }));

  const value = (r: Row): Draft => drafts[r.date] ?? { plan: r.plan ? String(r.plan.plan_mwh) : "", note: r.plan?.note ?? "" };
  const isDirty = (r: Row) => {
    const d = drafts[r.date];
    if (!d) return false;
    return d.plan !== (r.plan ? String(r.plan.plan_mwh) : "") || d.note !== (r.plan?.note ?? "");
  };
  const edit = (r: Row, patch: Partial<Draft>) => setDrafts((x) => ({ ...x, [r.date]: { ...value(r), ...patch } }));
  const dirtyRows = (rows ?? []).filter(isDirty);
  const invalidDirty = dirtyRows.filter((r) => parsePlan(value(r).plan) === null);
  const total = (plans ?? []).reduce((s, p) => s + p.plan_mwh, 0);

  function save(r: Row) {
    const d = value(r);
    const plan_mwh = parsePlan(d.plan)!;
    const body = { date: r.date, plan_mwh, note: d.note.trim() };
    return r.plan ? api(`/energy/plans/${r.plan.id}`, { method: "PATCH", body: { plan_mwh, note: body.note } })
      : api("/energy/plans", { body });
  }

  async function saveOne(r: Row) {
    if (parsePlan(value(r).plan) === null) return;
    const ok = await run(`save-${r.date}`, () => save(r), `${r.date.slice(8)}.${r.date.slice(5, 7)} rejasi saqlandi`);
    if (ok !== undefined) {
      setDrafts((x) => { const n = { ...x }; delete n[r.date]; return n; });
      await mutate();
    }
  }

  async function saveAll() {
    let saved = 0;
    for (const r of dirtyRows) {
      if (parsePlan(value(r).plan) === null) continue;
      const ok = await run("save-all", () => save(r));
      if (ok === undefined) break;
      saved += 1;
      setDrafts((x) => { const n = { ...x }; delete n[r.date]; return n; });
    }
    await mutate();
    if (saved) toast(`${saved} kunlik reja saqlandi`, "ok");
  }

  const columns: Column<Row>[] = [
    { key: "d", header: "Sana", render: (r) => (
      <span className={`tabular ${r.date === today ? "font-semibold text-ink" : "text-ink-2"}`}>
        {r.date.slice(8)}.{r.date.slice(5, 7)} <span className="text-muted font-normal">{weekday(r.date)}</span>
      </span>
    ) },
    { key: "f", header: "Fakt", align: "right", render: (r) => r.fact === null ? <span className="text-faint">—</span> : num(r.fact, 1) },
    { key: "p", header: "Reja, MVt·soat", align: "right", className: "w-40", render: (r) => {
      if (!can) return r.plan ? <span className="font-medium text-ink">{num(r.plan.plan_mwh, 1)}</span> : <span className="text-faint">—</span>;
      const v = value(r).plan;
      const bad = v.trim() !== "" && parsePlan(v) === null;
      return <input className={`${cell} text-right tabular`} inputMode="decimal" value={v} aria-invalid={bad}
        aria-label={`${r.date} rejasi, MVt·soat`} placeholder="—" onChange={(e) => edit(r, { plan: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Enter" && isDirty(r)) void saveOne(r); }} />;
    } },
    { key: "dev", header: "Og'ish", align: "right", render: (r) => {
      const p = r.plan?.plan_mwh;
      if (r.fact === null || !p) return <span className="text-faint">—</span>;
      const dev = ((r.fact - p) / p) * 100;
      return <span className={dev >= 0 ? "text-ok" : dev < -5 ? "text-bad" : "text-warn"}>{dev > 0 ? "+" : ""}{num(dev, 1)}%</span>;
    } },
    { key: "n", header: "Izoh", className: "min-w-[200px]", render: (r) => can
      ? <input className={cell} maxLength={200} value={value(r).note} aria-label={`${r.date} izohi`} placeholder="Masalan: GA-2 rejali ta'mirda"
          onChange={(e) => edit(r, { note: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && isDirty(r)) void saveOne(r); }} />
      : <span className="text-muted">{r.plan?.note || "—"}</span> },
    ...(can ? [{ key: "s", header: <span className="sr-only">Holat</span>, align: "right" as const, className: "w-32", render: (r: Row) => {
      if (isDirty(r)) {
        return <Button size="sm" variant="primary" icon={<Save className="size-3.5" />} loading={busy === `save-${r.date}`}
          disabled={parsePlan(value(r).plan) === null || busy === "save-all"} onClick={() => saveOne(r)}>Saqlash</Button>;
      }
      return r.plan ? <span className="inline-flex items-center gap-1 text-[12.5px] text-ok"><Check className="size-3.5" aria-hidden />Saqlangan</span>
        : <Badge tone="idle">Kiritilmagan</Badge>;
    } }] : []),
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-[13px] text-muted">
        <span>
          {monthLabel(month)}: {plans ? <>rejasi bor kunlar <b className="text-ink tabular">{plans.length}</b> / {daysOfMonth(month).length} · oylik reja <b className="text-ink tabular">{num(total, 0)}</b> MVt·soat</> : "…"}
        </span>
        {can && dirtyRows.length > 0 && (
          <div className="flex items-center gap-2">
            {invalidDirty.length > 0 && <span className="text-bad">{invalidDirty.length} ta qiymat noto&apos;g&apos;ri (0–100 000)</span>}
            <Button size="sm" variant="ghost" onClick={() => setDrafts({})} disabled={busy === "save-all"}>O&apos;zgarishlarni bekor qilish</Button>
            <Button size="sm" variant="primary" icon={<Save className="size-3.5" />} loading={busy === "save-all"} onClick={saveAll}
              disabled={dirtyRows.length === invalidDirty.length}>
              Barchasini saqlash ({dirtyRows.length - invalidDirty.length})
            </Button>
          </div>
        )}
      </div>
      <div className="border-t border-line max-h-[640px] overflow-y-auto">
        <Table columns={columns} rows={rows} error={error} rowKey={(r) => r.date} dense
          rowClassName={(r) => (isDirty(r) ? "bg-warn-soft/40" : "")} />
      </div>
    </>
  );
}
