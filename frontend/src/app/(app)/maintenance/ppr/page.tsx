"use client";

import { ClipboardPlus, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, type Column, FormError, Input, Modal, Segmented, Select, Table } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { dateOnly, num } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { PPR_STATUS, QUALIFICATIONS } from "@/lib/labels";
import { type Equipment, opts, type Plan, useEamRole } from "../_components/shared";

const ORDER: Record<string, number> = { overdue: 0, due_soon: 1, ok: 2 };

function remaining(p: Plan) {
  const d = p.due;
  if (d.hours_left != null) {
    return d.hours_left <= 0 ? `${num(-d.hours_left, 0)} soat o'tib ketgan` : `${num(d.hours_left, 0)} soat qoldi`;
  }
  if (d.days_left != null) {
    return d.days_left < 0 ? `${num(-d.days_left, 0)} kun o'tib ketgan` : `${num(d.days_left, 0)} kun qoldi`;
  }
  return "—";
}

export default function PprPage() {
  const router = useRouter();
  const { manager } = useEamRole();
  const { data, error, isLoading, mutate } = useSWR<Plan[]>("/maintenance/plans");
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<"all" | "attention">("all");
  const { run, busy } = useAction();

  const rows = useMemo(() => {
    if (!data) return undefined;
    const r = [...data].filter((p) => p.active && (filter === "all" || p.due.status !== "ok"));
    return r.sort((a, b) => (ORDER[a.due.status] ?? 3) - (ORDER[b.due.status] ?? 3)
      || (a.due.next_due_date ?? "9").localeCompare(b.due.next_due_date ?? "9"));
  }, [data, filter]);

  const createWO = async (p: Plan) => {
    const r = await run(`wo-${p.id}`, () => api<{ id: number; number: string }>(`/maintenance/plans/${p.id}/create-work-order`, { body: {} }),
      "PPR bo'yicha naryad yaratildi");
    if (r) { mutate(); router.push(`/maintenance/work-orders/${r.id}`); }
  };

  const counts = { overdue: data?.filter((p) => p.due.status === "overdue").length ?? 0, soon: data?.filter((p) => p.due.status === "due_soon").length ?? 0 };

  const columns: Column<Plan>[] = [
    { key: "eq", header: "Uskuna", render: (p) => (
      <Link href={`/maintenance/equipment/${p.equipment}`} className="font-medium text-ink hover:text-brand" title={p.equipment_name}>{p.equipment_code}</Link>
    ) },
    { key: "title", header: "Ish", render: (p) => (
      <div className="min-w-[180px]"><div className="font-medium text-ink">{p.title}</div>
        <div className="text-[12px] text-muted">{p.trigger_label}{p.required_qualification && ` · ${QUALIFICATIONS[p.required_qualification] ?? ""}`}</div></div>
    ) },
    { key: "interval", header: "Oraliq", align: "right", render: (p) => p.trigger === "hours" ? `${num(p.interval_hours, 0)} soat` : `${num(p.interval_days, 0)} kun` },
    { key: "last", header: "Oxirgi bajarilgan", align: "right", render: (p) => (
      <div className="whitespace-nowrap">{p.last_done_at ? dateOnly(p.last_done_at) : <span className="text-faint">bajarilmagan</span>}
        {p.trigger === "hours" && <div className="text-[12px] text-muted">{num(p.last_done_hours, 0)} soatda</div>}</div>
    ) },
    { key: "next", header: "Keyingi muddat", align: "right", render: (p) => (
      <div className="whitespace-nowrap">
        <div>{p.trigger === "hours" && p.due.next_due_hours != null ? `${num(p.due.next_due_hours, 0)} soat` : dateOnly(p.due.next_due_date)}</div>
        {p.trigger === "hours" && <div className="text-[12px] text-muted">≈ {dateOnly(p.due.next_due_date)}</div>}
      </div>
    ) },
    { key: "left", header: "Qoldi", align: "right", render: (p) => (
      <span className={p.due.status === "overdue" ? "font-medium text-bad" : p.due.status === "due_soon" ? "font-medium text-warn" : ""}>{remaining(p)}</span>
    ) },
    { key: "status", header: "Holat", render: (p) => {
      const s = PPR_STATUS[p.due.status] ?? PPR_STATUS.ok; return <Badge tone={s.tone} dot>{s.label}</Badge>;
    } },
    { key: "wo", header: "Naryad", align: "right", render: (p) => p.open_work_order ? (
      <Link href={`/maintenance/work-orders/${p.open_work_order.id}`} className="font-mono text-[12.5px] font-medium text-brand hover:text-brand-ink">{p.open_work_order.number}</Link>
    ) : manager ? (
      <Button size="sm" variant={p.due.status === "ok" ? "secondary" : "primary"} icon={<ClipboardPlus className="size-3.5" />}
        loading={busy === `wo-${p.id}`} disabled={!!busy} onClick={() => createWO(p)}>Naryad yaratish</Button>
    ) : <span className="text-faint">—</span> },
  ];

  return (
    <>
      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label="PPR filtri" value={filter} onChange={setFilter} options={[
              { value: "all", label: "Barcha rejalar" }, { value: "attention", label: "E'tibor talab qiladi" },
            ]} />
            <span className="text-[13px] text-muted tabular">
              <span className={counts.overdue ? "font-medium text-bad" : ""}>{counts.overdue} muddati o&apos;tgan</span> ·{" "}
              <span className={counts.soon ? "font-medium text-warn" : ""}>{counts.soon} yaqinlashmoqda</span>
            </span>
          </div>
          {manager && <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>PPR rejasi qo&apos;shish</Button>}
        </div>
        <Table columns={columns} rows={rows} loading={isLoading} error={error} rowKey={(p) => p.id}
          rowClassName={(p) => (p.due.status === "overdue" ? "bg-bad-soft/30" : "")}
          empty={filter === "attention" ? "Barcha rejalar muddatida" : "PPR rejasi kiritilmagan"} />
      </Card>
      <p className="mt-3 text-[12.5px] text-muted">
        Ishlagan soat bo&apos;yicha rejalarda sana taxminiy (o&apos;rtacha yuklama ~20 soat/kun). Muddat yaqinlashganda ogohlantirish markaziga eslatma tushadi.
      </p>

      {adding && <PlanModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); mutate(); }} />}
    </>
  );
}

function PlanModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { data: eq } = useSWR<Paged<Equipment>>("/maintenance/equipment?page_size=200");
  const { run, busy, error, fieldErrors } = useAction();
  const [f, setF] = useState({ equipment: "", title: "", trigger: "hours", interval_hours: "", interval_days: "", required_qualification: "", estimated_hours: "4" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const intervalOk = f.trigger === "hours" ? Number(f.interval_hours) > 0 : Number(f.interval_days) > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await run("plan", () => api("/maintenance/plans", { body: {
      equipment: Number(f.equipment), title: f.title.trim(), trigger: f.trigger,
      interval_hours: f.trigger === "hours" ? Number(f.interval_hours) : null,
      interval_days: f.trigger === "calendar" ? Number(f.interval_days) : null,
      required_qualification: f.required_qualification, estimated_hours: Number(f.estimated_hours) || 0, active: true,
    } }), "PPR rejasi qo'shildi");
    if (r) onDone();
  };

  return (
    <Modal open onClose={onClose} title="PPR rejasi qo'shish" wide
      description="Rejali profilaktik ta'mir: uskunaning ishlagan soati yoki kalendar oralig'i bo'yicha."
      footer={<>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button variant="primary" type="submit" form="plan-form" loading={busy === "plan"} disabled={!f.equipment || !f.title.trim() || !intervalOk}>Saqlash</Button>
      </>}>
      <form id="plan-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError message={error && !Object.keys(fieldErrors).length ? error : undefined} /></div>
        <Select className="sm:col-span-2" label="Uskuna" required value={f.equipment} onChange={set("equipment")} placeholder={eq ? "Tanlang" : "Yuklanmoqda…"}
          error={fieldErrors.equipment} options={(eq?.results ?? []).filter((x) => x.status !== "decommissioned")
            .map((x) => ({ value: x.id, label: `${x.code} — ${x.name} (${num(x.operating_hours, 0)} soat)` }))} />
        <Input className="sm:col-span-2" label="Ish nomi" required maxLength={150} value={f.title} onChange={set("title")}
          placeholder="Masalan: Podshipniklarni ko'rik va moylash" error={fieldErrors.title} />
        <Select label="Asos" value={f.trigger} onChange={set("trigger")} error={fieldErrors.trigger}
          options={[{ value: "hours", label: "Ishlagan soat bo'yicha" }, { value: "calendar", label: "Kalendar bo'yicha" }]} />
        {f.trigger === "hours" ? (
          <Input label="Oraliq, ishlagan soat" type="number" min={1} step={1} required value={f.interval_hours} onChange={set("interval_hours")}
            error={fieldErrors.interval_hours} hint="Hisob oxirgi bajarilgandagi ishlagan soatdan boshlanadi" />
        ) : (
          <Input label="Oraliq, kun" type="number" min={1} step={1} required value={f.interval_days} onChange={set("interval_days")}
            error={fieldErrors.interval_days} hint="Eslatma muddatdan 7 kun oldin tushadi" />
        )}
        <Select label="Talab qilinadigan malaka" value={f.required_qualification} onChange={set("required_qualification")}
          placeholder="Talab qilinmaydi" options={opts(QUALIFICATIONS)} error={fieldErrors.required_qualification} />
        <Input label="Taxminiy mehnat sarfi, soat" type="number" min={0} step={0.5} value={f.estimated_hours} onChange={set("estimated_hours")}
          error={fieldErrors.estimated_hours} />
      </form>
    </Modal>
  );
}
