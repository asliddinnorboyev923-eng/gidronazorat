"use client";

import { LineChart as LineIcon, Pencil, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardHeader, ErrorState, Loading, Notice, Table } from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { num } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { PARAM_STATE } from "@/lib/labels";
import { PARAM_STATE_LABEL, type Parameter } from "../_components/types";

const LIMITS = ["alarm_low", "warn_low", "warn_high", "alarm_high"] as const;
type LimitKey = (typeof LIMITS)[number];
type Draft = Record<LimitKey, string>;

const HEAD: Record<LimitKey, string> = {
  alarm_low: "Avariya ≤", warn_low: "Ogohl. ≤", warn_high: "Ogohl. ≥", alarm_high: "Avariya ≥",
};

export default function LimitsPage() {
  const can = useCan();
  const writable = can("scada", "write");
  const { data, error, mutate } = useSWR<Paged<Parameter>>("/scada/parameters" + qs({ page_size: 200 }), { refreshInterval: 10000 });
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>({ alarm_low: "", warn_low: "", warn_high: "", alarm_high: "" });
  const { run, busy, error: saveError, fieldErrors, reset } = useAction();
  const [localErr, setLocalErr] = useState("");

  const groups = useMemo(() => {
    const m = new Map<string, Parameter[]>();
    for (const p of data?.results ?? []) {
      const k = p.unit == null ? "GES (stansiya)" : p.unit_code;
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()];
  }, [data]);

  const startEdit = (p: Parameter) => {
    reset();
    setLocalErr("");
    setEditing(p.id);
    setDraft(Object.fromEntries(LIMITS.map((k) => [k, p[k] == null ? "" : String(p[k])])) as Draft);
  };
  const save = async (p: Parameter) => {
    const body: Record<string, number | null> = {};
    for (const k of LIMITS) {
      const v = draft[k].trim().replace(",", ".");
      body[k] = v === "" ? null : Number(v);
      if (body[k] !== null && !Number.isFinite(body[k])) {
        setLocalErr(`«${HEAD[k]}» maydoniga son kiriting.`);
        return;
      }
    }
    setLocalErr("");
    const r = await run("save", () => api(`/scada/parameters/${p.id}`, { method: "PATCH", body }),
      `${p.unit_code} · ${p.name}: chegaralar saqlandi.`);
    if (r) { setEditing(null); mutate(); }
  };

  if (error && !data) return <ErrorState error={error} />;
  if (!data) return <Loading />;

  const cell = (p: Parameter, k: LimitKey) => {
    if (editing === p.id) {
      return (
        <input aria-label={`${p.name}: ${HEAD[k]}`} inputMode="decimal" value={draft[k]}
          onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
          onKeyDown={(e) => { if (e.key === "Enter") save(p); if (e.key === "Escape") setEditing(null); }}
          aria-invalid={!!fieldErrors[k]}
          className="h-8 w-20 rounded-lg border border-line-strong bg-surface px-2 text-right text-[13px] tabular focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15 aria-[invalid=true]:border-bad" />
      );
    }
    const v = p[k];
    return v == null ? <span className="text-faint">—</span> : <span className={k.startsWith("alarm") ? "text-bad" : "text-warn"}>{num(v, p.decimals)}</span>;
  };

  return (
    <div className="flex flex-col gap-6">
      <Notice tone="brand" icon={<ShieldCheck className="size-4" />}>
        Ogohlantirish va avariya chegaralari signal hosil qilish uchun ishlatiladi. Har bir o&apos;zgarish (eski → yangi qiymat, kim va qachon)
        audit jurnaliga yoziladi. Chegaralar uskunani boshqarmaydi — tizim faqat kuzatish rejimida.
      </Notice>
      {editing != null && (localErr || saveError) && <Notice tone="bad">{localErr || saveError}</Notice>}

      {groups.map(([title, rows]) => (
        <Card key={title}>
          <CardHeader title={title} subtitle={`${rows.length} ta parametr`} />
          <Table dense rowKey={(p) => p.id} rows={rows}
            rowClassName={(p) => (editing === p.id ? "bg-brand-soft/40" : "")}
            columns={[
              { key: "n", header: "Parametr", render: (p) => (
                <Link href={`/scada/trends?parameter=${p.id}`} className="group inline-flex items-center gap-1.5 font-medium text-ink hover:text-brand"
                  title="Trendni ko'rish">
                  {p.name}<LineIcon className="size-3.5 text-faint group-hover:text-brand" aria-hidden />
                </Link>
              ) },
              { key: "u", header: "Birlik", render: (p) => <span className="text-muted">{p.uom}</span> },
              ...LIMITS.map((k) => ({ key: k, header: HEAD[k], align: "right" as const, render: (p: Parameter) => cell(p, k) })),
              { key: "v", header: "Joriy qiymat", align: "right", render: (p) => {
                const tone = PARAM_STATE[p.last_state] ?? "neutral";
                const alert = tone === "warn" || tone === "bad";
                return (
                  <span className="inline-flex items-center justify-end gap-2">
                    <span className={alert ? (tone === "bad" ? "text-bad font-medium" : "text-warn font-medium") : "text-ink"}>{num(p.last_value, p.decimals)}</span>
                    <Badge tone={alert ? tone : p.last_state === "no_data" ? "idle" : "neutral"}>{PARAM_STATE_LABEL[p.last_state] ?? p.last_state}</Badge>
                  </span>
                );
              } },
              { key: "s", header: "Shlyuz manzili", render: (p) => <span className="font-mono text-[12px] text-muted">{p.source_address || "—"}</span> },
              ...(writable ? [{ key: "a", header: <span className="sr-only">Amallar</span>, align: "right" as const, render: (p: Parameter) =>
                editing === p.id ? (
                  <span className="inline-flex gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(null); reset(); }}>Bekor</Button>
                    <Button size="sm" variant="primary" loading={busy === "save"} onClick={() => save(p)}>Saqlash</Button>
                  </span>
                ) : (
                  <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} disabled={editing !== null}
                    onClick={() => startEdit(p)} aria-label={`${p.name} chegaralarini tahrirlash`}>Tahrirlash</Button>
                ) }] : []),
            ]} />
        </Card>
      ))}
    </div>
  );
}
