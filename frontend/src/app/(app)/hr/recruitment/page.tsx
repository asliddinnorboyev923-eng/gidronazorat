"use client";

import { BriefcaseBusiness, CheckCircle2, Phone, Plus, UserCheck, UserPlus } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import {
  Badge, Button, ButtonLink, Card, CardHeader, ErrorState, Input, Loading, Notice, Select, Table, Textarea,
  useToast, type Column,
} from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dateOnly, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { CATEGORIES } from "@/lib/labels";
import { FormModal, Pager } from "../_components/common";
import { STAGES, options, type Candidate, type Department, type Vacancy } from "../_components/types";

const PAGE = 20;

export default function RecruitmentPage() {
  const canWrite = useCan()("hr", "write");
  const [page, setPage] = useState(1);
  const [selId, setSelId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, error, mutate } = useSWR<Paged<Vacancy>>(`/hr/vacancies${qs({ page, page_size: PAGE })}`);
  const selected = data?.results.find((v) => v.id === selId) ?? null;

  const columns: Column<Vacancy>[] = [
    { key: "title", header: "Lavozim", render: (v) => <span className="font-medium text-ink">{v.title}</span> },
    { key: "dep", header: "Bo'lim", render: (v) => v.department_name },
    { key: "cat", header: "Toifa", render: (v) => <span className="text-muted">{CATEGORIES[v.category] ?? v.category}</span> },
    { key: "opened", header: "Ochilgan", render: (v) => dateOnly(v.opened_on) },
    { key: "cand", header: "Nomzodlar", align: "right", render: (v) => v.candidates_count },
    { key: "st", header: "Holat", render: (v) => v.is_open ? <Badge tone="ok" dot>Ochiq</Badge> : <Badge tone="idle">Yopilgan</Badge> },
  ];

  return (
    <>
      <Card>
        <CardHeader title="Vakansiyalar" subtitle="Nomzodlar bosqichini ko'rish uchun vakansiyani tanlang"
          actions={canWrite && <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Vakansiya ochish</Button>} />
        <Table columns={columns} rows={data?.results} rowKey={(v) => v.id} error={error} empty="Vakansiyalar yo'q"
          onRowClick={(v) => setSelId(v.id === selId ? null : v.id)}
          rowClassName={(v) => (v.id === selId ? "bg-brand-soft/60" : "")} />
        <Pager page={page} count={data?.count} pageSize={PAGE} onPage={setPage} />
      </Card>

      {selected && <Pipeline key={selected.id} vacancy={selected} canWrite={canWrite} onVacancyChange={() => mutate()} />}

      {creating && <VacancyModal onClose={() => setCreating(false)} onDone={(v) => { mutate(); setSelId(v.id); }} />}
    </>
  );
}

function Pipeline({ vacancy, canWrite, onVacancyChange }: { vacancy: Vacancy; canWrite: boolean; onVacancyChange: () => void }) {
  const toast = useToast();
  const { run, busy } = useAction();
  const { data, error, mutate } = useSWR<Paged<Candidate>>(`/hr/candidates${qs({ vacancy: vacancy.id, page_size: 500 })}`);
  const [adding, setAdding] = useState(false);
  const [hiring, setHiring] = useState<Candidate | null>(null);
  const [hired, setHired] = useState<{ order: string; employee_id: number; name: string } | null>(null);

  async function setStage(c: Candidate, stage: string) {
    const r = await run(`stage-${c.id}`, () => api(`/hr/candidates/${c.id}`, { method: "PATCH", body: { stage } }));
    if (r) { toast(`${c.full_name}: «${STAGES.find((s) => s.value === stage)?.label}» bosqichi`, "ok"); mutate(); }
  }
  async function toggleOpen() {
    const r = await run("toggle", () => api(`/hr/vacancies/${vacancy.id}`, { method: "PATCH", body: { is_open: !vacancy.is_open } }),
      vacancy.is_open ? "Vakansiya yopildi" : "Vakansiya qayta ochildi");
    if (r) onVacancyChange();
  }

  return (
    <Card className="mt-6">
      <CardHeader
        title={<span className="flex items-center gap-2"><BriefcaseBusiness className="size-4 text-brand" aria-hidden />{vacancy.title}</span>}
        subtitle={`${vacancy.department_name} · ${CATEGORIES[vacancy.category] ?? vacancy.category}${vacancy.requirements ? ` · Talablar: ${vacancy.requirements}` : ""}`}
        actions={canWrite && <>
          <Button size="sm" loading={busy === "toggle"} onClick={toggleOpen}>{vacancy.is_open ? "Vakansiyani yopish" : "Qayta ochish"}</Button>
          {vacancy.is_open && <Button size="sm" variant="primary" icon={<UserPlus className="size-4" />} onClick={() => setAdding(true)}>Nomzod qo&apos;shish</Button>}
        </>} />

      {hired && (
        <div className="px-5 pb-4">
          <Notice tone="ok" icon={<CheckCircle2 className="size-4" />}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>{hired.name} ishga qabul qilindi. Buyruq <b className="font-mono">{hired.order}</b> yaratildi.</span>
              <ButtonLink size="sm" href={`/hr/employees/${hired.employee_id}`}>Xodim kartochkasi</ButtonLink>
            </div>
          </Notice>
        </div>
      )}

      {error ? <ErrorState error={error} /> : !data ? <Loading /> : (
        <div className="overflow-x-auto border-t border-line">
          <div className="grid min-w-[960px] grid-cols-5 divide-x divide-line">
            {STAGES.map((s) => {
              const items = data.results.filter((c) => c.stage === s.value);
              return (
                <div key={s.value} className="flex min-h-48 flex-col">
                  <div className="flex items-center justify-between px-3 py-2.5 border-b border-line bg-subtle/50">
                    <Badge tone={s.tone}>{s.label}</Badge>
                    <span className="text-[12px] text-muted tabular">{items.length}</span>
                  </div>
                  <div className="flex flex-col gap-2 p-2.5">
                    {items.length === 0 && <p className="px-1 py-4 text-center text-[12.5px] text-faint">Bo&apos;sh</p>}
                    {items.map((c) => (
                      <article key={c.id} className="rounded-xl border border-line bg-surface p-3 shadow-[0_1px_2px_rgb(16_24_40/0.04)]">
                        <div className="text-[13.5px] font-medium text-ink">{c.full_name}</div>
                        {c.phone && <div className="mt-0.5 flex items-center gap-1 text-[12px] text-muted"><Phone className="size-3" aria-hidden />{c.phone}</div>}
                        {c.notes && <p className="mt-1.5 text-[12.5px] leading-[18px] text-ink-2 line-clamp-3">{c.notes}</p>}
                        <div className="mt-1.5 text-[11.5px] text-faint">{dateOnly(c.created_at)}</div>
                        {canWrite && c.stage !== "hired" && (
                          <div className="mt-2.5 flex flex-col gap-2">
                            <select aria-label={`${c.full_name}: bosqich`} value={c.stage} disabled={busy === `stage-${c.id}`}
                              onChange={(e) => setStage(c, e.target.value)}
                              className="h-8 w-full rounded-lg border border-line-strong bg-surface px-2 text-[12.5px] text-ink cursor-pointer focus:border-brand focus:outline-none">
                              {STAGES.filter((x) => x.value !== "hired").map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                            </select>
                            {c.stage === "offer" && (
                              <Button size="sm" variant="primary" icon={<UserCheck className="size-4" />} onClick={() => setHiring(c)}>Ishga qabul qilish</Button>
                            )}
                          </div>
                        )}
                        {c.stage === "hired" && c.employee && (
                          <ButtonLink size="sm" variant="ghost" href={`/hr/employees/${c.employee}`} className="mt-2 -ml-2">Kartochkani ochish</ButtonLink>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {adding && <CandidateModal vacancy={vacancy} onClose={() => setAdding(false)} onDone={() => { mutate(); onVacancyChange(); }} />}
      {hiring && <HireModal c={hiring} onClose={() => setHiring(null)}
        onDone={(r) => { setHired({ ...r, name: hiring.full_name }); mutate(); }} />}
    </Card>
  );
}

function VacancyModal({ onClose, onDone }: { onClose: () => void; onDone: (v: Vacancy) => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const { data: deps } = useSWR<Department[]>("/hr/departments");
  const [f, setF] = useState({ title: "", department: "", category: "", requirements: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const r = await run("create", () => api<Vacancy>("/hr/vacancies", { body: { ...f, department: Number(f.department) } }), "Vakansiya ochildi");
    if (r) { onDone(r); onClose(); }
  }

  return (
    <FormModal title="Vakansiya ochish" onClose={onClose} onSubmit={submit} submitLabel="Ochish" busy={busy === "create"} error={error}>
      <Input label="Lavozim nomi" required maxLength={120} value={f.title} onChange={set("title")} error={fieldErrors.title}
        hint="Qabul qilinganda xodim lavozimi sifatida yoziladi" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select label="Bo'lim" required value={f.department} onChange={set("department")} error={fieldErrors.department}
          placeholder={deps ? "Tanlang" : "Yuklanmoqda…"} options={(deps ?? []).map((d) => ({ value: d.id, label: d.name }))} />
        <Select label="Toifa" required value={f.category} onChange={set("category")} error={fieldErrors.category}
          placeholder="Tanlang" options={options(CATEGORIES)} />
      </div>
      <Textarea label="Talablar" value={f.requirements} onChange={set("requirements")} error={fieldErrors.requirements}
        placeholder="Ma'lumoti, tajriba, elektr xavfsizligi guruhi…" />
    </FormModal>
  );
}

function CandidateModal({ vacancy, onClose, onDone }: { vacancy: Vacancy; onClose: () => void; onDone: () => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState({ full_name: "", phone: "", notes: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const r = await run("create", () => api("/hr/candidates", { body: { ...f, vacancy: vacancy.id } }), "Nomzod qo'shildi");
    if (r) { onDone(); onClose(); }
  }

  return (
    <FormModal title="Nomzod qo'shish" description={vacancy.title} onClose={onClose} onSubmit={submit} submitLabel="Qo'shish"
      busy={busy === "create"} error={error}>
      <Input label="F.I.Sh." required maxLength={150} value={f.full_name} onChange={set("full_name")} error={fieldErrors.full_name} />
      <Input label="Telefon" type="tel" maxLength={20} placeholder="+998 90 123 45 67" value={f.phone} onChange={set("phone")} error={fieldErrors.phone} />
      <Textarea label="Izoh" value={f.notes} onChange={set("notes")} error={fieldErrors.notes} placeholder="Tajribasi, suhbat natijasi…" />
    </FormModal>
  );
}

function HireModal({ c, onClose, onDone }: {
  c: Candidate; onClose: () => void; onDone: (r: { order: string; employee_id: number }) => void;
}) {
  const toast = useToast();
  const { run, busy, fieldErrors, error } = useAction();
  const [f, setF] = useState({ personnel_no: "", hire_date: todayISO() });

  async function submit() {
    const r = await run("hire", () => api<{ employee_id: number; order: string }>(`/hr/candidates/${c.id}/hire`, { body: f }));
    if (r) { toast(`Ishga qabul qilindi. Buyruq ${r.order}`, "ok"); onDone(r); onClose(); }
  }

  return (
    <FormModal title="Ishga qabul qilish" description={`${c.full_name} · ${c.vacancy_title}`} onClose={onClose} onSubmit={submit}
      submitLabel="Qabul qilish" busy={busy === "hire"} error={error}>
      <Notice>Xodim kartochkasi va ishga qabul buyrug&apos;i avtomatik yaratiladi. Ruxsatnomalarni kartochkada qo&apos;shing.</Notice>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label="Tabel raqami" required maxLength={12} value={f.personnel_no} onChange={(e) => setF({ ...f, personnel_no: e.target.value })}
          error={fieldErrors.personnel_no} />
        <Input label="Qabul sanasi" type="date" required value={f.hire_date} onChange={(e) => setF({ ...f, hire_date: e.target.value })}
          error={fieldErrors.hire_date} />
      </div>
    </FormModal>
  );
}
