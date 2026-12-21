"use client";

import { ArrowLeft, FilePlus2, Pencil, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import {
  Badge, Button, Card, CardBody, CardHeader, Checkbox, Empty, ErrorState, Input, KV, Loading, Notice, Select, Table,
  Textarea, useToast, type Column,
} from "@/components/ui";
import { ApiError, api, qs, type Paged } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { dateOnly, money, monthISO, num, timeOnly, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { QUAL_STATUS } from "@/lib/labels";
import { FormModal, Mini } from "../../_components/common";
import { QualificationModal } from "../../_components/QualificationModal";
import {
  EMP_STATUS, MEASURES, ORDER_KINDS, daysLeftLabel, options,
  type Discipline, type Employee, type HROrder, type Qualification, type TimesheetEntry,
} from "../../_components/types";

export default function EmployeePage() {
  const { id } = useParams<{ id: string }>();
  const canWrite = useCan()("hr", "write");
  const { data: e, error, mutate } = useSWR<Employee>(`/hr/employees/${id}`);
  const { data: orders, mutate: mutateOrders } = useSWR<Paged<HROrder>>("/hr/orders?page_size=500");
  const { data: disc } = useSWR<Paged<Discipline>>(`/hr/discipline${qs({ employee: id, page_size: 20 })}`);
  const month = monthISO();
  const { data: ts } = useSWR<TimesheetEntry[]>(`/hr/timesheet${qs({ employee: id, month })}`);
  const [qualModal, setQualModal] = useState<{ item?: Qualification } | null>(null);
  const [orderOpen, setOrderOpen] = useState(false);

  if (error) {
    return error instanceof ApiError && error.status === 404
      ? <Card><Empty>Xodim topilmadi. <Link href="/hr" className="text-brand">Ro&apos;yxatga qaytish</Link></Empty></Card>
      : <ErrorState error={error} />;
  }
  if (!e) return <Loading />;

  const st = EMP_STATUS[e.status] ?? { label: e.status_label, tone: "neutral" as const };
  const myOrders = (orders?.results ?? []).filter((o) => o.employee === e.id);
  const badQual = e.qualifications.filter((q) => q.status === "expired");

  const qualCols: Column<Qualification>[] = [
    { key: "kind", header: "Turi", render: (q) => <span className="font-medium text-ink">{q.kind_label}</span> },
    { key: "num", header: "Raqami", render: (q) => <span className="font-mono text-[12.5px]">{q.number || "—"}</span> },
    { key: "iss", header: "Berilgan", render: (q) => dateOnly(q.issued_on) },
    { key: "exp", header: "Amal qiladi", render: (q) => (
      <div>{dateOnly(q.expires_on)}<div className="text-[12px] text-muted">{daysLeftLabel(q.expires_on)}</div></div>
    ) },
    { key: "st", header: "Holat", render: (q) => { const s = QUAL_STATUS[q.status]; return <Badge tone={s.tone} dot>{s.label}</Badge>; } },
    ...(canWrite ? [{ key: "act", header: "", align: "right" as const, render: (q: Qualification) => (
      <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setQualModal({ item: q })}>Yangilash</Button>
    ) }] : []),
  ];

  const t = (ts ?? []).reduce((a, r) => ({
    worked: a.worked + r.worked_hours, night: a.night + r.night_hours, holiday: a.holiday + r.holiday_hours,
    over: a.over + r.overtime_hours, late: a.late + (r.late_minutes > 0 ? 1 : 0), absent: a.absent + (r.absent ? 1 : 0),
    drafts: a.drafts + (r.status === "draft" ? 1 : 0),
  }), { worked: 0, night: 0, holiday: 0, over: 0, late: 0, absent: 0, drafts: 0 });

  return (
    <>
      <Link href="/hr" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" aria-hidden /> Xodimlar ro&apos;yxati
      </Link>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="flex flex-col gap-6">
          <Card>
            <div className="px-5 pt-5 pb-4 border-b border-line">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[18px] font-semibold leading-7 text-ink">{e.full_name}</h2>
                  <p className="text-[13.5px] text-muted">{e.position}</p>
                </div>
                <Badge tone={st.tone} dot>{st.label}</Badge>
              </div>
            </div>
            <CardBody className="pt-3 divide-y divide-line">
              <KV label="Tabel raqami" value={e.personnel_no} mono />
              <KV label="Bo'lim" value={e.department_name} />
              <KV label="Toifa" value={e.category_label} />
              <KV label="Ishga kirgan" value={dateOnly(e.hire_date)} />
              <KV label="Elektr xavfsizligi guruhi" value={e.electrical_safety_group ? `${e.electrical_safety_group} guruh` : "—"} />
              {e.phone !== undefined && <KV label="Telefon" value={e.phone || "—"} />}
              {e.hourly_rate !== undefined && <KV label="Soatlik stavka" value={money(e.hourly_rate)} />}
              <KV label="Tizim hisobi" value={e.username ? <span className="font-mono text-[12.5px]">{e.username}</span> : <span className="text-muted">Bog&apos;lanmagan</span>} />
            </CardBody>
          </Card>

          {badQual.length > 0 && (
            <Notice tone="bad" icon={<TriangleAlert className="size-4" />}>
              Muddati o&apos;tgan ruxsatnoma: {badQual.map((q) => q.kind_label).join(", ")}. Xodim tegishli xavfli zonalarga
              kira olmaydi va bunday ishlarga tayinlanmaydi.
            </Notice>
          )}

          <Card>
            <CardHeader title="Tabel — joriy oy" subtitle="SKUD ma'lumotidan"
              actions={<Link href="/hr/timesheet" className="text-[13px] font-medium text-brand hover:text-brand-ink">Tabelga o&apos;tish</Link>} />
            <CardBody>
              {!ts ? <Loading /> : ts.length === 0 ? <Empty>Bu oy uchun yozuv yo&apos;q</Empty> : (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <Mini label="Ishlangan" value={`${num(t.worked, 1)} soat`} hint={`${ts.length} kun`} />
                    <Mini label="Tungi / bayram" value={`${num(t.night, 1)} / ${num(t.holiday, 1)}`} hint="soat" />
                    <Mini label="Ortiqcha ish" value={`${num(t.over, 1)} soat`} />
                    <Mini label="Kechikish / kelmaslik" value={`${t.late} / ${t.absent}`} tone={t.absent ? "bad" : t.late ? "warn" : undefined} hint="kun" />
                  </div>
                  <ul className="mt-4 divide-y divide-line text-[13px]">
                    {ts.slice(-5).reverse().map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                        <span className="tabular text-ink-2">{dateOnly(r.date)}</span>
                        <span className="tabular text-muted">{r.absent ? "—" : `${timeOnly(r.first_in)}–${r.last_out ? timeOnly(r.last_out) : "…"}`}</span>
                        <span className="tabular font-medium">{num(r.worked_hours, 1)} s</span>
                        <Badge tone={r.status === "approved" ? "ok" : "neutral"}>{r.status === "approved" ? "Tasdiqlangan" : "Qoralama"}</Badge>
                      </li>
                    ))}
                  </ul>
                  {t.drafts > 0 && <p className="mt-2 text-[12px] text-muted">{t.drafts} ta yozuv tasdiqlanmagan</p>}
                </>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="flex flex-col gap-6 xl:col-span-2">
          <Card>
            <CardHeader title="Ruxsatnomalar va attestatsiya" subtitle="Muddati o'tgan ruxsatnoma xavfli zonaga kirishni bloklaydi"
              actions={canWrite && <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setQualModal({})}>Qo&apos;shish</Button>} />
            <Table columns={qualCols} rows={e.qualifications} rowKey={(q) => q.id} empty="Ruxsatnoma kiritilmagan" />
          </Card>

          <Card>
            <CardHeader title="Kadrlar buyruqlari" subtitle="Qabul, o'tkazish, ta'til, intizomiy chora, ishdan bo'shatish"
              actions={canWrite && e.status !== "dismissed" &&
                <Button size="sm" icon={<FilePlus2 className="size-4" />} onClick={() => setOrderOpen(true)}>Buyruq</Button>} />
            {!orders ? <Loading /> : myOrders.length === 0 ? <Empty>Buyruqlar yo&apos;q</Empty> : (
              <ul className="divide-y divide-line border-t border-line">
                {myOrders.map((o) => (
                  <li key={o.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                      <span className="font-mono text-[12.5px] text-ink">{o.number}</span>
                      <Badge tone={o.kind === "dismissal" ? "bad" : o.kind === "discipline" ? "warn" : "brand"}>{o.kind_label}</Badge>
                      <span className="text-muted tabular">{dateOnly(o.date)}</span>
                    </div>
                    <p className="mt-1 text-[13.5px] text-ink-2 whitespace-pre-line">{o.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Mehnat intizomi" subtitle="Kechikish va kelmasliklar SKUD orqali avtomatik qayd etiladi"
              actions={<Link href="/hr/discipline" className="text-[13px] font-medium text-brand hover:text-brand-ink">Jurnal</Link>} />
            {!disc ? <Loading /> : disc.results.length === 0 ? <Empty>Qayd yo&apos;q</Empty> : (
              <ul className="divide-y divide-line border-t border-line">
                {disc.results.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[13px]">
                        <span className="font-medium text-ink">{d.kind_label}</span>
                        <span className="text-muted tabular">{dateOnly(d.date)}</span>
                        {d.auto && <Badge tone="brand">Avtomatik (SKUD)</Badge>}
                      </div>
                      <p className="text-[13px] text-muted">{d.description}</p>
                    </div>
                    <Badge tone={MEASURES[d.measure]?.tone ?? "neutral"}>{d.measure_label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {qualModal && <QualificationModal employeeId={e.id} employeeName={e.full_name} item={qualModal.item}
        onClose={() => setQualModal(null)} onDone={() => mutate()} />}
      {orderOpen && <OrderModal employee={e} onClose={() => setOrderOpen(false)}
        onDone={() => { mutate(); mutateOrders(); }} />}
    </>
  );
}

function OrderModal({ employee, onClose, onDone }: { employee: Employee; onClose: () => void; onDone: () => void }) {
  const { run, busy, fieldErrors, error } = useAction();
  const toast = useToast();
  const [f, setF] = useState({ kind: "", date: todayISO(), text: "" });
  const [confirmed, setConfirmed] = useState(false);
  const dismissal = f.kind === "dismissal";

  async function submit() {
    const r = await run("order", () => api<HROrder>("/hr/orders", { body: { ...f, employee: employee.id } }));
    if (r) { toast(`Buyruq ${r.number} chiqarildi`, "ok"); onDone(); onClose(); }
  }

  return (
    <FormModal title="Kadrlar buyrug'i" description={`${employee.full_name} · ${employee.position}`} onClose={onClose}
      onSubmit={submit} submitLabel={dismissal ? "Ishdan bo'shatish" : "Buyruqni chiqarish"} danger={dismissal}
      busy={busy === "order"} error={error} disabled={dismissal && !confirmed}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select label="Buyruq turi" required value={f.kind} onChange={(ev) => { setF({ ...f, kind: ev.target.value }); setConfirmed(false); }}
          error={fieldErrors.kind} placeholder="Tanlang" options={options(ORDER_KINDS)} />
        <Input label="Sana" type="date" required value={f.date} onChange={(ev) => setF({ ...f, date: ev.target.value })} error={fieldErrors.date} />
      </div>
      <Textarea label="Buyruq matni" required value={f.text} onChange={(ev) => setF({ ...f, text: ev.target.value })} error={fieldErrors.text}
        placeholder={dismissal ? "Asos: ..." : f.kind === "transfer" ? "Qaysi bo'lim/lavozimga o'tkaziladi, asos" : ""} />
      {f.kind === "leave" && <Notice>Xodim holati «Ta&apos;tilda» bo&apos;ladi — u smenaga qo&apos;yilmaydi.</Notice>}
      {dismissal && (
        <Notice tone="bad" icon={<TriangleAlert className="size-4" />}>
          <p>Xodim holati «Ishdan bo&apos;shagan» bo&apos;ladi{employee.username ? `, «${employee.username}» tizim hisobi darhol o'chiriladi` : ""}
            {" "}va SKUD orqali kirish to&apos;xtaydi. Buyruqni bekor qilib bo&apos;lmaydi.</p>
          <div className="mt-2"><Checkbox label="Tasdiqlayman" checked={confirmed} onChange={setConfirmed} /></div>
        </Notice>
      )}
    </FormModal>
  );
}
