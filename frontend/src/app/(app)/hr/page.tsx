"use client";

import { BadgeCheck, CalendarClock, ClipboardCheck, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, Grid, Input, Select, Stat, Table, type Column } from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { num, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { CATEGORIES } from "@/lib/labels";
import { FormModal, Pager } from "./_components/common";
import { EMP_STATUS, SAFETY_GROUPS, options, type Department, type Employee, type HRSummary, type Qualification } from "./_components/types";

const PAGE = 25;

export default function EmployeesPage() {
  const router = useRouter();
  const canWrite = useCan()("hr", "write");
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("active");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { setDq(q.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const { data: sum } = useSWR<HRSummary>("/hr/summary", { refreshInterval: 60000 });
  // Muddati o'tganlarni ruxsatnomalar ro'yxatidan aniq sanaymiz (har bir xodim bir marta).
  const { data: attn } = useSWR<Paged<Qualification>>("/hr/qualifications?expiring=true&page_size=500", { refreshInterval: 60000 });
  const expiredEmp = attn ? new Set(attn.results.filter((x) => x.status === "expired").map((x) => x.employee)).size : 0;
  const expiringN = attn ? attn.results.filter((x) => x.status === "expiring").length : 0;
  const { data, error, mutate } = useSWR<Paged<Employee>>(
    "/hr/employees" + qs({ q: dq, category, status, page, page_size: PAGE }));

  const columns: Column<Employee>[] = [
    { key: "no", header: "Tabel №", render: (e) => <span className="font-mono text-[12.5px] text-muted">{e.personnel_no}</span> },
    { key: "name", header: "F.I.Sh.", render: (e) => (
      <div className="min-w-0">
        <div className="font-medium text-ink">{e.full_name}</div>
        <div className="text-[12px] text-muted">{e.position}</div>
      </div>
    ) },
    { key: "dep", header: "Bo'lim", render: (e) => e.department_name },
    { key: "cat", header: "Toifa", render: (e) => <span className="text-muted">{e.category_label}</span> },
    { key: "esg", header: "Elektr xavf. guruhi", align: "center",
      render: (e) => e.electrical_safety_group ? <Badge tone="brand">{e.electrical_safety_group}</Badge> : <span className="text-faint">—</span> },
    { key: "qual", header: "Ruxsatnomalar", render: (e) => <QualSummary e={e} /> },
    { key: "status", header: "Holat", render: (e) => {
      const s = EMP_STATUS[e.status] ?? { label: e.status_label, tone: "neutral" as const };
      return <Badge tone={s.tone} dot>{s.label}</Badge>;
    } },
  ];

  return (
    <>
      <Grid cols={4}>
        <Stat label="Faol xodimlar" value={sum ? sum.employees_active : "—"} icon={<Users className="size-4" />}
          hint={sum ? `${sum.on_leave} nafari ta'tilda` : undefined} />
        <Link href="/hr/shifts" className="block rounded-[14px] hover:opacity-90">
          <Stat label="Hozir smenada" value={sum ? sum.on_shift_now : "—"} unit="kishi" icon={<CalendarClock className="size-4" />}
            hint="Smena jadvali bo'yicha" />
        </Link>
        <Link href="/hr/qualifications" className="block rounded-[14px] hover:opacity-90">
          <Stat label="Attestatsiya (30 kun)" value={attn ? expiringN : "—"} unit="tugayapti" icon={<BadgeCheck className="size-4" />}
            tone={expiredEmp ? "bad" : expiringN ? "warn" : "ok"}
            hint={attn ? (expiredEmp ? `${expiredEmp} xodimda muddati o'tgan` : "Muddati o'tgan yo'q") : undefined} />
        </Link>
        <Link href="/hr/timesheet" className="block rounded-[14px] hover:opacity-90">
          <Stat label="Tasdiqlanmagan tabel" value={sum ? num(sum.timesheet_drafts, 0) : "—"} unit="yozuv" icon={<ClipboardCheck className="size-4" />}
            tone={sum?.timesheet_drafts ? "warn" : "ok"} hint={sum ? `Ochiq vakansiyalar: ${sum.open_vacancies}` : undefined} />
        </Link>
      </Grid>

      <Card className="mt-6">
        <div className="flex flex-wrap items-end gap-3 px-5 pt-4 pb-4 border-b border-line">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 bottom-3 size-4 text-faint" aria-hidden />
            <Input label="Qidirish" placeholder="F.I.Sh. bo'yicha" value={q} onChange={(e) => setQ(e.target.value)}
              className="[&_input]:pl-9" maxLength={100} />
          </div>
          <Select label="Toifa" className="w-full sm:w-60" value={category} placeholder="Barcha toifalar"
            onChange={(e) => { setCategory(e.target.value); setPage(1); }} options={options(CATEGORIES)} />
          <Select label="Holat" className="w-full sm:w-48" value={status} placeholder="Barchasi"
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            options={Object.entries(EMP_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
          <div className="ml-auto flex items-center gap-3">
            {data && <span className="text-[13px] text-muted tabular">{data.count} nafar</span>}
            {canWrite && <Button variant="primary" icon={<UserPlus className="size-4" />} onClick={() => setCreating(true)}>Xodim qo&apos;shish</Button>}
          </div>
        </div>
        <Table columns={columns} rows={data?.results} rowKey={(e) => e.id} error={error}
          onRowClick={(e) => router.push(`/hr/employees/${e.id}`)}
          empty={dq || category ? "Filtr bo'yicha xodim topilmadi" : "Xodimlar yo'q"} />
        <Pager page={page} count={data?.count} pageSize={PAGE} onPage={setPage} />
      </Card>

      {creating && <CreateEmployeeModal onClose={() => setCreating(false)}
        onDone={(id) => { mutate(); router.push(`/hr/employees/${id}`); }} />}
    </>
  );
}

function QualSummary({ e }: { e: Employee }) {
  const n = e.qualifications.length;
  const expired = e.qualifications.filter((q) => q.status === "expired").length;
  const expiring = e.qualifications.filter((q) => q.status === "expiring").length;
  if (!n) return <span className="text-faint">Yo&apos;q</span>;
  return (
    <div className="flex items-center gap-2">
      <span className="tabular text-ink-2">{n} ta</span>
      {expired > 0 && <Badge tone="bad">{expired} muddati o&apos;tgan</Badge>}
      {expiring > 0 && <Badge tone="warn">{expiring} tugayapti</Badge>}
    </div>
  );
}

function CreateEmployeeModal({ onClose, onDone }: { onClose: () => void; onDone: (id: number) => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const { data: deps } = useSWR<Department[]>("/hr/departments");
  const [f, setF] = useState({
    personnel_no: "", full_name: "", position: "", department: "", category: "", hire_date: todayISO(), phone: "",
    hourly_rate: "", electrical_safety_group: "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    const r = await run("create", () => api<Employee>("/hr/employees", {
      body: { ...f, department: Number(f.department), hourly_rate: f.hourly_rate || "0" },
    }), "Xodim kartochkasi yaratildi");
    if (r) { onClose(); onDone(r.id); }
  }

  return (
    <FormModal title="Xodim qo'shish" description="Yangi xodim kartochkasi. Tizim hisobini administrator alohida bog'laydi."
      onClose={onClose} onSubmit={submit} submitLabel="Kartochka yaratish" busy={busy === "create"} error={error} wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input label="Tabel raqami" required maxLength={12} value={f.personnel_no} onChange={set("personnel_no")} error={fieldErrors.personnel_no} />
        <Input label="F.I.Sh." required maxLength={150} value={f.full_name} onChange={set("full_name")} error={fieldErrors.full_name}
          className="sm:col-span-2" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input label="Lavozim" required maxLength={120} value={f.position} onChange={set("position")} error={fieldErrors.position} />
        <Select label="Bo'lim" required value={f.department} onChange={set("department")} error={fieldErrors.department}
          placeholder={deps ? "Tanlang" : "Yuklanmoqda…"} options={(deps ?? []).map((d) => ({ value: d.id, label: d.name }))} />
        <Select label="Toifa" required value={f.category} onChange={set("category")} error={fieldErrors.category}
          placeholder="Tanlang" options={options(CATEGORIES)} hint="Zonaviy kirish ruxsatlari toifa bo'yicha beriladi" />
        <Select label="Elektr xavfsizligi guruhi" value={f.electrical_safety_group} onChange={set("electrical_safety_group")}
          error={fieldErrors.electrical_safety_group} placeholder="Guruhsiz"
          options={SAFETY_GROUPS.map((g) => ({ value: g, label: `${g} guruh` }))} />
        <Input label="Ishga kirgan sana" type="date" required value={f.hire_date} onChange={set("hire_date")} error={fieldErrors.hire_date} />
        <Input label="Telefon" type="tel" placeholder="+998 90 123 45 67" maxLength={20} value={f.phone} onChange={set("phone")} error={fieldErrors.phone} />
        <Input label="Soatlik stavka, so'm" type="number" min={0} step="0.01" inputMode="decimal" value={f.hourly_rate}
          onChange={set("hourly_rate")} error={fieldErrors.hourly_rate} hint="Maosh eksporti uchun" />
      </div>
    </FormModal>
  );
}
