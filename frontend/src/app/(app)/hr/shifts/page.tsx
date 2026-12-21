"use client";

import { ChevronLeft, ChevronRight, Plus, Repeat2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import {
  Button, Card, CardBody, CardHeader, Empty, ErrorState, Input, Loading, Notice, Segmented, Select, Textarea,
} from "@/components/ui";
import { api, qs } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dateOnly, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { CATEGORIES } from "@/lib/labels";
import { EmployeeSelect, FormModal } from "../_components/common";
import { addDays, mondayOf, type Assignment, type OnShift, type Shift } from "../_components/types";

const WD = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const CHIP: Record<string, { short: string; cls: string; label: string }> = {
  D: { short: "K", cls: "bg-brand-soft text-brand-ink", label: "Kunduzgi" },
  N: { short: "T", cls: "bg-ink text-white", label: "Tungi" },
};

type Row = { id: number; name: string; category: string; cells: Record<string, Assignment> };
type Target = { assignment: Assignment } | { employee?: { id: number; name: string }; date?: string };

export default function ShiftsPage() {
  const canWrite = useCan()("hr", "write");
  const today = todayISO();
  const [start, setStart] = useState(() => mondayOf(today));
  const end = addDays(start, 13);
  const dates = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(start, i)), [start]);
  const { data: rows0, error, mutate } = useSWR<Assignment[]>(`/hr/assignments${qs({ from: start, to: end })}`);
  const { data: shifts } = useSWR<Shift[]>("/hr/shifts");
  const { data: onShift, mutate: mutateOnShift } = useSWR<OnShift>("/hr/employees/on-shift", { refreshInterval: 60000 });
  const [target, setTarget] = useState<Target | null>(null);

  const groups = useMemo(() => {
    const map = new Map<number, Row>();
    for (const a of rows0 ?? []) {
      let r = map.get(a.employee);
      if (!r) { r = { id: a.employee, name: a.employee_name, category: a.employee_category, cells: {} }; map.set(a.employee, r); }
      r.cells[a.date] = a;
    }
    const all = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
    return Object.keys(CATEGORIES).map((c) => ({ category: c, rows: all.filter((r) => r.category === c) }))
      .filter((g) => g.rows.length > 0);
  }, [rows0]);

  const cover = useMemo(() => {
    const c: Record<string, { D: number; N: number }> = {};
    for (const d of dates) c[d] = { D: 0, N: 0 };
    for (const a of rows0 ?? []) if (c[a.date] && (a.shift_code === "D" || a.shift_code === "N")) c[a.date][a.shift_code] += 1;
    return c;
  }, [rows0, dates]);

  const refresh = () => { mutate(); mutateOnShift(); };
  const shiftName = (code: string) => shifts?.find((s) => s.code === code)?.name ?? CHIP[code]?.label ?? code;

  return (
    <>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-4">
        <Card className="xl:col-span-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">Smena jadvali · 24/7</h2>
              <p className="text-[13px] text-muted tabular">{dateOnly(start)} — {dateOnly(end)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" aria-label="Oldingi 2 hafta" icon={<ChevronLeft className="size-4" />} onClick={() => setStart(addDays(start, -14))} />
              <Button size="sm" onClick={() => setStart(mondayOf(today))} disabled={start === mondayOf(today)}>Bugun</Button>
              <Button size="sm" aria-label="Keyingi 2 hafta" icon={<ChevronRight className="size-4" />} onClick={() => setStart(addDays(start, 14))} />
              {canWrite && <Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setTarget({})}>Smenaga qo&apos;yish</Button>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 px-5 pb-3 text-[12.5px] text-muted">
            {(shifts ?? []).map((s) => CHIP[s.code] && (
              <span key={s.id} className="flex items-center gap-1.5">
                <span className={`grid size-5 place-items-center rounded-md text-[11px] font-semibold ${CHIP[s.code].cls}`}>{CHIP[s.code].short}</span>
                {s.name}
              </span>
            ))}
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-warn" aria-hidden /> almashtirilgan</span>
            {canWrite && <span>Katakni bosing: qo&apos;shish, almashtirish yoki o&apos;chirish</span>}
          </div>

          {error ? <ErrorState error={error} /> : !rows0 ? <Loading /> : groups.length === 0 ? (
            <Empty>Bu davr uchun smena jadvali tuzilmagan</Empty>
          ) : (
            <div className="overflow-x-auto border-t border-line">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className="sticky left-0 z-10 bg-surface px-4 py-2 text-left text-[12px] font-medium text-muted min-w-48">Xodim</th>
                    {dates.map((d, i) => (
                      <th key={d} scope="col" className={`px-1 py-2 text-center text-[11.5px] font-medium min-w-10 ${d === today ? "bg-brand-soft text-brand-ink" : "text-muted"}`}>
                        <div>{WD[i % 7]}</div><div className="tabular">{d.slice(8, 10)}.{d.slice(5, 7)}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <GroupRows key={g.category} label={CATEGORIES[g.category] ?? g.category} rows={g.rows} dates={dates} today={today}
                      canWrite={canWrite} onCell={(row, d) => setTarget(row.cells[d] ? { assignment: row.cells[d] } : { employee: { id: row.id, name: row.name }, date: d })} />
                  ))}
                </tbody>
                <tfoot>
                  {(["D", "N"] as const).map((code) => (
                    <tr key={code} className="border-t border-line bg-subtle/50">
                      <th scope="row" className="sticky left-0 z-10 bg-subtle px-4 py-1.5 text-left text-[12px] font-medium text-muted">{CHIP[code].label} smenada</th>
                      {dates.map((d) => {
                        const n = cover[d]?.[code] ?? 0;
                        return <td key={d} className={`px-1 py-1.5 text-center tabular text-[12px] ${n === 0 ? "font-semibold text-bad" : "text-ink-2"}`}
                          title={n === 0 ? "Smena qoplanmagan" : undefined}>{n}</td>;
                      })}
                    </tr>
                  ))}
                </tfoot>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Hozir smenada" subtitle={onShift ? `${dateOnly(onShift.date)} · ${shiftName(onShift.shift)}` : undefined} />
          <CardBody className="pt-0">
            {!onShift ? <Loading /> : onShift.employees.length === 0 ? (
              <Notice tone="warn">Hozirgi smenaga hech kim qo&apos;yilmagan</Notice>
            ) : (
              <ul className="divide-y divide-line">
                {onShift.employees.map((e) => (
                  <li key={e.id}>
                    <Link href={`/hr/employees/${e.id}`} className="-mx-2 block rounded-lg px-2 py-2.5 hover:bg-subtle/50">
                      <div className="text-[13.5px] font-medium text-ink">{e.full_name}</div>
                      <div className="text-[12px] text-muted">{e.position} · {CATEGORIES[e.category] ?? e.category}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      {target && shifts && ("assignment" in target
        ? <EditModal a={target.assignment} shiftName={shiftName(target.assignment.shift_code)} onClose={() => setTarget(null)} onDone={refresh} />
        : <AddModal employee={target.employee} date={target.date} shifts={shifts} onClose={() => setTarget(null)} onDone={refresh} />)}
    </>
  );
}

function GroupRows({ label, rows, dates, today, canWrite, onCell }: {
  label: string; rows: Row[]; dates: string[]; today: string; canWrite: boolean; onCell: (row: Row, d: string) => void;
}) {
  return (
    <>
      <tr className="bg-subtle/60">
        <th scope="rowgroup" colSpan={dates.length + 1} className="sticky left-0 px-4 py-1.5 text-left text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">{label}</th>
      </tr>
      {rows.map((r) => (
        <tr key={r.id} className="border-b border-line last:border-0">
          <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-1.5 text-left font-medium text-ink whitespace-nowrap">
            <Link href={`/hr/employees/${r.id}`} className="hover:text-brand">{r.name}</Link>
          </th>
          {dates.map((d) => {
            const a = r.cells[d];
            const chip = a ? CHIP[a.shift_code] : undefined;
            const title = a ? `${chip?.label ?? a.shift_code} smena${a.replaced_employee_name ? ` · ${a.replaced_employee_name} o'rniga: ${a.note}` : ""}` : "Smena yo'q";
            const inner = chip ? (
              <span className={`relative grid size-7 place-items-center rounded-md text-[12px] font-semibold ${chip.cls}`}>
                {chip.short}
                {a?.replaced_employee && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-warn ring-2 ring-surface" aria-hidden />}
              </span>
            ) : <span className="grid size-7 place-items-center text-faint">·</span>;
            return (
              <td key={d} className={`px-1 py-1 text-center ${d === today ? "bg-brand-soft/40" : ""}`}>
                {canWrite ? (
                  <button type="button" onClick={() => onCell(r, d)} title={title}
                    aria-label={`${r.name}, ${d}: ${title}`}
                    className="mx-auto grid cursor-pointer place-items-center rounded-md hover:ring-2 hover:ring-brand/30">{inner}</button>
                ) : <span className="mx-auto grid place-items-center" title={title}>{inner}</span>}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

function AddModal({ employee, date, shifts, onClose, onDone }: {
  employee?: { id: number; name: string }; date?: string; shifts: Shift[]; onClose: () => void; onDone: () => void;
}) {
  const { run, busy, fieldErrors, error } = useAction();
  const [emp, setEmp] = useState(employee ? String(employee.id) : "");
  const [day, setDay] = useState(date ?? todayISO());
  const [shift, setShift] = useState("");

  async function submit() {
    const r = await run("add", () => api("/hr/assignments", { body: { employee: Number(emp), date: day, shift: Number(shift) } }),
      "Smena belgilandi");
    if (r) { onDone(); onClose(); }
  }

  return (
    <FormModal title="Smenaga qo'yish" description={employee ? `${employee.name} · ${dateOnly(day)}` : "Xodimni smena jadvaliga qo'shish"}
      onClose={onClose} onSubmit={submit} submitLabel="Qo'yish" busy={busy === "add"} error={error}>
      {!employee && <EmployeeSelect value={emp} onChange={setEmp} error={fieldErrors.employee} />}
      {!date && <Input label="Sana" type="date" required value={day} onChange={(e) => setDay(e.target.value)} error={fieldErrors.date} />}
      <Select label="Smena" required value={shift} onChange={(e) => setShift(e.target.value)} error={fieldErrors.shift}
        placeholder="Tanlang" options={shifts.map((s) => ({ value: s.id, label: s.name }))}
        hint="Tungi smenadan keyin ertasi kuni kunduzgi smenaga qo'yilmaydi (dam olish)" />
    </FormModal>
  );
}

function EditModal({ a, shiftName, onClose, onDone }: { a: Assignment; shiftName: string; onClose: () => void; onDone: () => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const [mode, setMode] = useState<"replace" | "delete">("replace");
  const [emp, setEmp] = useState("");
  const [reason, setReason] = useState("");

  async function submit() {
    const r = mode === "replace"
      ? await run("replace", () => api(`/hr/assignments/${a.id}/replace`, { body: { employee: Number(emp), reason } }), "Smena almashtirildi")
      : await run("delete", () => api(`/hr/assignments/${a.id}`, { method: "DELETE" }).then(() => true), "Smena o'chirildi");
    if (r) { onDone(); onClose(); }
  }

  return (
    <FormModal title={`${shiftName} · ${dateOnly(a.date)}`} description={a.employee_name} onClose={onClose} onSubmit={submit}
      submitLabel={mode === "replace" ? "Almashtirish" : "Smenani o'chirish"} danger={mode === "delete"}
      busy={busy === "replace" || busy === "delete"} error={error}>
      {a.replaced_employee_name && (
        <Notice tone="warn">Avval almashtirilgan: {a.replaced_employee_name} o&apos;rniga. Sabab: {a.note || "—"}</Notice>
      )}
      <Segmented label="Amal" value={mode} onChange={setMode} options={[
        { value: "replace", label: "Almashtirish" }, { value: "delete", label: "O'chirish" },
      ]} />
      {mode === "replace" ? (
        <>
          <EmployeeSelect label="Yangi xodim" value={emp} onChange={setEmp} exclude={[a.employee]} error={fieldErrors.employee} />
          <Textarea label="Sabab" required minLength={5} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)}
            error={fieldErrors.reason} placeholder="Masalan: kasallik varaqasi, ta'til" />
          <p className="flex items-center gap-1.5 text-[12.5px] text-muted"><Repeat2 className="size-3.5" aria-hidden /> Almashtirish audit jurnaliga yoziladi.</p>
        </>
      ) : (
        <Notice tone="bad" icon={<Trash2 className="size-4" />}>
          {a.employee_name} ushbu smenadan olib tashlanadi. Smena qoplanmay qolmasligi uchun o&apos;rniga boshqa xodim qo&apos;yilganini tekshiring.
        </Notice>
      )}
    </FormModal>
  );
}
