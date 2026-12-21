"use client";

import { CheckCheck, ChevronDown, ChevronRight, Download, Info, Pencil, RefreshCw } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import useSWR from "swr";
import {
  Badge, Button, Card, Empty, ErrorState, Input, Loading, Notice, Segmented, Textarea, useToast,
} from "@/components/ui";
import { api, download, qs } from "@/lib/api";
import { useCan, useMe } from "@/lib/auth";
import { dateOnly, monthISO, num, timeOnly, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { FormModal, Mini } from "../_components/common";
import type { TimesheetEntry } from "../_components/types";

const APPROVERS = ["admin", "hr"];
type Filter = "all" | "issues" | "draft";

const isIssue = (r: TimesheetEntry) => r.absent || r.open_session || r.late_minutes > 0;
const selectable = (r: TimesheetEntry) => r.status === "draft" && !r.open_session;

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export default function TimesheetPage() {
  const me = useMe();
  const canWrite = useCan()("hr", "write");
  const canApprove = APPROVERS.includes(me.role);
  const toast = useToast();
  const { run, busy } = useAction();
  const exp = useAction();
  const [month, setMonth] = useState(monthISO());
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState<TimesheetEntry | null>(null);
  const { data, error, mutate } = useSWR<TimesheetEntry[]>(month ? `/hr/timesheet${qs({ month })}` : null);

  const today = todayISO();
  const from = `${month}-01`;
  const to = monthEnd(month) < today ? monthEnd(month) : today;
  const future = from > today;

  const groups = useMemo(() => {
    const map = new Map<number, { id: number; name: string; no: string; rows: TimesheetEntry[] }>();
    for (const r of data ?? []) {
      if (filter === "issues" && !isIssue(r)) continue;
      if (filter === "draft" && r.status !== "draft") continue;
      let g = map.get(r.employee);
      if (!g) { g = { id: r.employee, name: r.employee_name, no: r.personnel_no, rows: [] }; map.set(r.employee, g); }
      g.rows.push(r);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data, filter]);

  const totals = useMemo(() => {
    const t = { worked: 0, night: 0, holiday: 0, over: 0, drafts: 0, open: 0, absent: 0, late: 0, emps: new Set<number>() };
    for (const r of data ?? []) {
      t.worked += r.worked_hours; t.night += r.night_hours; t.holiday += r.holiday_hours; t.over += r.overtime_hours;
      if (r.status === "draft") t.drafts += 1;
      if (r.open_session) t.open += 1;
      if (r.absent) t.absent += 1;
      if (r.late_minutes > 0) t.late += 1;
      t.emps.add(r.employee);
    }
    return t;
  }, [data]);

  const visibleSelectable = groups.flatMap((g) => g.rows.filter(selectable).map((r) => r.id));
  const selCount = visibleSelectable.filter((id) => sel.has(id)).length;

  function toggleMany(ids: number[], on: boolean) {
    const n = new Set(sel);
    for (const id of ids) { if (on) n.add(id); else n.delete(id); }
    setSel(n);
  }
  function toggleOpen(id: number) {
    const n = new Set(open);
    if (n.has(id)) n.delete(id); else n.add(id);
    setOpen(n);
  }

  async function generate() {
    const r = await run("gen", () => api<{ generated: number }>("/hr/timesheet/generate", { body: { from, to } }));
    if (r) { toast(`SKUD ma'lumotidan ${r.generated} ta yozuv shakllantirildi`, "ok"); mutate(); }
  }
  async function approve() {
    const ids = visibleSelectable.filter((id) => sel.has(id));
    const r = await run("approve", () => api<{ approved: number }>("/hr/timesheet/approve", { body: { ids } }));
    if (r) { toast(`${r.approved} ta yozuv tasdiqlandi`, "ok"); setSel(new Set()); mutate(); }
  }
  async function exportCsv() {
    await exp.run("export", () => download(`/hr/timesheet/payroll-export${qs({ month })}`, `maosh-${month}.csv`).then(() => true),
      "Maosh uchun fayl yuklab olindi");
  }

  return (
    <>
      <Notice icon={<Info className="size-4" />}>
        Tabel SKUD (turniket) kirish-chiqish hodisalaridan avtomatik shakllanadi: ishlangan, tungi (22:00–06:00) va bayram soatlari,
        kechikish va kelmaslik hisoblanadi. Kadrlar bo&apos;limi tekshirib tasdiqlaydi; faqat tasdiqlangan tabel buxgalteriyaga eksport qilinadi.
      </Notice>

      <Card className="mt-6">
        <div className="flex flex-wrap items-end gap-3 px-5 pt-4 pb-4 border-b border-line">
          <Input label="Oy" type="month" className="w-44" value={month} max={today.slice(0, 7)} required
            onChange={(e) => { if (e.target.value) { setMonth(e.target.value); setSel(new Set()); setOpen(new Set()); exp.reset(); } }} />
          <Segmented label="Ko'rinish" value={filter} onChange={setFilter} options={[
            { value: "all", label: "Barchasi" }, { value: "issues", label: "Muammoli" }, { value: "draft", label: "Tasdiqlanmagan" },
          ]} />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {canWrite && (
              <Button icon={<RefreshCw className="size-4" />} loading={busy === "gen"} disabled={future} onClick={generate}
                title={`${dateOnly(from)} — ${dateOnly(to)} davri uchun`}>SKUD dan shakllantirish</Button>
            )}
            {canApprove && (
              <Button variant="primary" icon={<CheckCheck className="size-4" />} loading={busy === "approve"} disabled={selCount === 0}
                onClick={approve}>Tasdiqlash{selCount ? ` (${selCount})` : ""}</Button>
            )}
            <Button icon={<Download className="size-4" />} loading={exp.busy === "export"} onClick={exportCsv}>Maosh uchun eksport (CSV)</Button>
          </div>
        </div>

        {exp.error && (
          <div className="px-5 pt-4">
            <Notice tone="warn">
              {exp.error} Eksportdan oldin barcha kun yozuvlarini tekshirib tasdiqlang («Tasdiqlanmagan» ko&apos;rinishi).
            </Notice>
          </div>
        )}

        {data && data.length > 0 && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-b border-line px-5 py-4 md:grid-cols-4 xl:grid-cols-7">
            <Mini label="Xodimlar" value={totals.emps.size} hint={`${data.length} kun yozuvi`} />
            <Mini label="Ishlangan" value={num(totals.worked, 0)} hint="soat" />
            <Mini label="Tungi" value={num(totals.night, 0)} hint="soat" />
            <Mini label="Bayram" value={num(totals.holiday, 0)} hint="soat" />
            <Mini label="Ortiqcha ish" value={num(totals.over, 0)} hint="soat" />
            <Mini label="Tasdiqlanmagan" value={totals.drafts} tone={totals.drafts ? "warn" : "ok"} hint="yozuv" />
            <Mini label="Chiqish yo'q" value={totals.open} tone={totals.open ? "bad" : undefined} hint="tuzatish kerak" />
          </div>
        )}

        {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.length === 0 ? (
          <Empty>
            Bu oy uchun tabel yo&apos;q.{canWrite && !future ? " «SKUD dan shakllantirish» tugmasi bilan yarating." : ""}
          </Empty>
        ) : groups.length === 0 ? <Empty>Filtr bo&apos;yicha yozuv yo&apos;q</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-line text-[12px] text-muted">
                  <th scope="col" className="w-10 px-4 py-2.5 text-left">
                    {canApprove && (
                      <TriCheckbox label="Barcha tasdiqlanmagan yozuvlarni belgilash" total={visibleSelectable.length} count={selCount}
                        onChange={(on) => toggleMany(visibleSelectable, on)} />
                    )}
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-left font-medium">Xodim / sana</th>
                  <th scope="col" className="px-2 py-2.5 text-left font-medium">Kirish</th>
                  <th scope="col" className="px-2 py-2.5 text-left font-medium">Chiqish</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Ishlangan</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Tungi</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Bayram</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Ortiqcha</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Kechikish</th>
                  <th scope="col" className="px-2 py-2.5 text-left font-medium">Holat</th>
                  <th scope="col" className="px-4 py-2.5"><span className="sr-only">Amal</span></th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const isOpen = open.has(g.id);
                  const s = g.rows.reduce((a, r) => ({
                    w: a.w + r.worked_hours, n: a.n + r.night_hours, h: a.h + r.holiday_hours, o: a.o + r.overtime_hours,
                    late: a.late + (r.late_minutes > 0 ? 1 : 0), abs: a.abs + (r.absent ? 1 : 0), op: a.op + (r.open_session ? 1 : 0),
                    dr: a.dr + (r.status === "draft" ? 1 : 0),
                  }), { w: 0, n: 0, h: 0, o: 0, late: 0, abs: 0, op: 0, dr: 0 });
                  const ids = g.rows.filter(selectable).map((r) => r.id);
                  return (
                    <Fragment key={g.id}>
                      <tr className="border-b border-line bg-subtle/40 hover:bg-subtle/70 cursor-pointer" onClick={() => toggleOpen(g.id)}>
                        <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                          {canApprove && ids.length > 0 && (
                            <TriCheckbox label={`${g.name}: barcha tasdiqlanmagan kunlar`} total={ids.length}
                              count={ids.filter((id) => sel.has(id)).length} onChange={(on) => toggleMany(ids, on)} />
                          )}
                        </td>
                        <td className="px-2 py-2.5">
                          <button type="button" className="flex items-center gap-1.5 text-left cursor-pointer" aria-expanded={isOpen}
                            onClick={(e) => { e.stopPropagation(); toggleOpen(g.id); }}>
                            {isOpen ? <ChevronDown className="size-4 text-muted" aria-hidden /> : <ChevronRight className="size-4 text-muted" aria-hidden />}
                            <span className="font-medium text-ink">{g.name}</span>
                            <span className="font-mono text-[11.5px] text-muted">{g.no}</span>
                          </button>
                        </td>
                        <td colSpan={2} className="px-2 py-2.5 text-muted tabular">{g.rows.length} kun</td>
                        <td className="px-2 py-2.5 text-right tabular font-medium text-ink">{num(s.w, 1)}</td>
                        <td className="px-2 py-2.5 text-right tabular">{num(s.n, 1)}</td>
                        <td className="px-2 py-2.5 text-right tabular">{num(s.h, 1)}</td>
                        <td className="px-2 py-2.5 text-right tabular">{num(s.o, 1)}</td>
                        <td className={`px-2 py-2.5 text-right tabular ${s.late ? "text-warn font-medium" : "text-muted"}`}>{s.late ? `${s.late} kun` : "—"}</td>
                        <td className="px-2 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {s.abs > 0 && <Badge tone="bad">{s.abs} kelmagan</Badge>}
                            {s.op > 0 && <Badge tone="bad">{s.op} chiqish yo&apos;q</Badge>}
                            {s.dr > 0 ? <Badge tone="neutral">{s.dr} qoralama</Badge> : <Badge tone="ok" dot>Tasdiqlangan</Badge>}
                          </div>
                        </td>
                        <td />
                      </tr>
                      {isOpen && g.rows.map((r) => (
                        <tr key={r.id} className={`border-b border-line ${r.absent || r.open_session ? "bg-bad-soft/30" : ""}`}>
                          <td className="px-4 py-2">
                            {canApprove && r.status === "draft" && (
                              <input type="checkbox" className="size-4 accent-[var(--color-brand)] cursor-pointer disabled:cursor-not-allowed"
                                aria-label={`${g.name}, ${r.date}`} checked={sel.has(r.id)} disabled={!selectable(r)}
                                title={r.open_session ? "Chiqish qayd etilmagan — avval tuzating" : undefined}
                                onChange={(e) => toggleMany([r.id], e.target.checked)} />
                            )}
                          </td>
                          <td className="px-2 py-2 pl-8 tabular text-ink-2">
                            {dateOnly(r.date)}
                            {r.note && <div className="text-[11.5px] text-muted" title={r.note}>Tuzatilgan: {r.note}</div>}
                          </td>
                          <td className="px-2 py-2 tabular">{r.first_in ? timeOnly(r.first_in) : "—"}</td>
                          <td className="px-2 py-2 tabular">{r.last_out ? timeOnly(r.last_out) : "—"}</td>
                          <td className="px-2 py-2 text-right tabular">{num(r.worked_hours, 2)}</td>
                          <td className="px-2 py-2 text-right tabular">{num(r.night_hours, 2)}</td>
                          <td className="px-2 py-2 text-right tabular">{num(r.holiday_hours, 2)}</td>
                          <td className="px-2 py-2 text-right tabular">{num(r.overtime_hours, 2)}</td>
                          <td className={`px-2 py-2 text-right tabular ${r.late_minutes ? "text-warn font-medium" : "text-muted"}`}>
                            {r.late_minutes ? `${r.late_minutes} daq` : "—"}
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex flex-wrap gap-1.5">
                              {r.absent && <Badge tone="bad">Kelmagan</Badge>}
                              {r.open_session && <Badge tone="bad">Chiqish yo&apos;q</Badge>}
                              {r.status === "approved"
                                ? <Badge tone="ok" dot>Tasdiqlangan</Badge>
                                : <Badge tone="neutral">Qoralama</Badge>}
                            </div>
                          </td>
                          <td className="px-4 py-2 text-right">
                            {canWrite && r.status === "draft" && (
                              <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(r)}>Tuzatish</Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && <EditModal r={editing} onClose={() => setEditing(null)} onDone={() => mutate()} />}
    </>
  );
}

function TriCheckbox({ label, total, count, onChange }: { label: string; total: number; count: number; onChange: (on: boolean) => void }) {
  return (
    <input type="checkbox" aria-label={label} disabled={total === 0}
      className="size-4 accent-[var(--color-brand)] cursor-pointer disabled:cursor-not-allowed"
      checked={total > 0 && count === total}
      ref={(el) => { if (el) el.indeterminate = count > 0 && count < total; }}
      onChange={(e) => onChange(e.target.checked)} />
  );
}

function EditModal({ r, onClose, onDone }: { r: TimesheetEntry; onClose: () => void; onDone: () => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState({
    worked_hours: String(r.worked_hours), night_hours: String(r.night_hours), holiday_hours: String(r.holiday_hours), note: "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const r2 = await run("save", () => api(`/hr/timesheet/${r.id}`, {
      method: "PATCH",
      body: { worked_hours: Number(f.worked_hours), night_hours: Number(f.night_hours), holiday_hours: Number(f.holiday_hours), note: f.note.trim() },
    }), "Tabel yozuvi tuzatildi");
    if (r2) { onDone(); onClose(); }
  }

  return (
    <FormModal title="Tabelni qo'lda tuzatish" description={`${r.employee_name} · ${dateOnly(r.date)}`} onClose={onClose}
      onSubmit={submit} submitLabel="Saqlash" busy={busy === "save"} error={error}>
      <div className="grid grid-cols-2 gap-x-6 rounded-xl bg-subtle px-4 py-3 text-[13px]">
        <span className="text-muted">SKUD bo&apos;yicha kirish</span><span className="tabular text-right">{r.first_in ? timeOnly(r.first_in) : "—"}</span>
        <span className="text-muted">SKUD bo&apos;yicha chiqish</span><span className="tabular text-right">{r.last_out ? timeOnly(r.last_out) : "qayd etilmagan"}</span>
      </div>
      {r.open_session && <Notice tone="warn">Chiqish turniketda qayd etilmagan. Smena boshlig&apos;i bilan aniqlab, haqiqiy ishlangan soatni kiriting.</Notice>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input label="Ishlangan, soat" type="number" min={0} max={24} step="0.01" required value={f.worked_hours} onChange={set("worked_hours")} error={fieldErrors.worked_hours} />
        <Input label="Tungi, soat" type="number" min={0} max={24} step="0.01" required value={f.night_hours} onChange={set("night_hours")} error={fieldErrors.night_hours} />
        <Input label="Bayram, soat" type="number" min={0} max={24} step="0.01" required value={f.holiday_hours} onChange={set("holiday_hours")} error={fieldErrors.holiday_hours} />
      </div>
      <Textarea label="Tuzatish sababi" required maxLength={200} value={f.note} onChange={set("note")} error={fieldErrors.note}
        hint="Majburiy. Audit jurnaliga yoziladi." />
    </FormModal>
  );
}
