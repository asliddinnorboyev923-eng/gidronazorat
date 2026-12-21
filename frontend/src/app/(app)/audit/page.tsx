"use client";

import { ChevronRight, ShieldCheck } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import useSWR from "swr";
import { Button, Card, CardBody, Empty, ErrorState, Input, Loading, Notice, PageHeader, Select } from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { dt, num } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { MODULE_LABEL } from "@/lib/labels";

type Entry = {
  id: number; ts: string; username: string; action: string; module: string; object_type: string; object_id: string;
  summary: string; changes: Record<string, unknown>; ip: string | null; hash: string;
};
type Verify = { ok: boolean; checked: number; broken_at: number | null };

const ACTIONS: Record<string, string> = {
  login: "Kirish", logout: "Chiqish", login_failed: "Muvaffaqiyatsiz kirish", login_blocked: "Bloklangan hisobga urinish",
  otp_failed: "Noto'g'ri 2FA kodi", password_change: "Parol almashtirish", "2fa_enabled": "2FA yoqildi",
  "2fa_disabled": "2FA o'chirildi", "2fa_reset": "2FA qayta tiklandi", unlock: "Blokdan chiqarish",
  create: "Yaratish", update: "O'zgartirish", delete: "O'chirish", acknowledge: "Kvitirovka", export: "Eksport",
  download: "Yuklab olish", upload: "Fayl yuklash", approve: "Tasdiqlash", correct: "Tuzatish", backfill: "Qayta yuklash",
  dispatch_export: "Dispetcherlikka yuborish", generate: "Yaratish (avto)", hire: "Ishga qabul", shift_replace: "Smena almashtirish",
  revoke: "Bekor qilish", block: "Bloklash", rotate_key: "Kalit almashtirish", verify: "Zanjir tekshiruvi",
  simulate_fault: "Demo: simulyatsiya", simulate_stop: "Demo: to'xtatish",
};
const MODULES = ["scada", "energy", "maintenance", "hr", "access", "audit", "users"];
const PAGE_SIZE = 50;

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "∅";
  return typeof v === "string" ? v : JSON.stringify(v);
}

function Changes({ changes }: { changes: Record<string, unknown> }) {
  const entries = Object.entries(changes ?? {});
  if (!entries.length) return <p className="text-[13px] text-muted">Qo&apos;shimcha ma&apos;lumot yo&apos;q.</p>;
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-[max-content_minmax(0,1fr)]">
      {entries.map(([k, v]) => {
        const diff = v && typeof v === "object" && !Array.isArray(v) && ("old" in v || "new" in v) ? v as { old?: unknown; new?: unknown } : null;
        return (
          <Fragment key={k}>
            <dt className="font-mono text-[12.5px] text-muted">{k}</dt>
            <dd className="min-w-0 break-words text-ink-2">
              {diff ? (
                <><span className="rounded bg-bad-soft px-1 text-bad line-through decoration-bad/40">{show(diff.old)}</span>
                  <span className="mx-1.5 text-faint">→</span>
                  <span className="rounded bg-ok-soft px-1 text-ok">{show(diff.new)}</span></>
              ) : <span className="font-mono text-[12.5px]">{show(v)}</span>}
            </dd>
          </Fragment>
        );
      })}
    </dl>
  );
}

export default function AuditPage() {
  const [module, setModule] = useState("");
  const [action, setAction] = useState("");
  const [user, setUser] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const [verify, setVerify] = useState<Verify | null>(null);
  const dUser = useDebounced(user.trim());
  const dQ = useDebounced(q.trim());
  const { run, busy } = useAction();

  useEffect(() => { setPage(1); }, [module, action, dUser, dQ]);
  const { data, error, mutate } = useSWR<Paged<Entry>>("/audit" + qs({ module, action, user: dUser, q: dQ, page, page_size: PAGE_SIZE }));
  const pages = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1;

  const check = async () => {
    const r = await run("verify", () => api<Verify>("/audit/verify"));
    if (r) { setVerify(r); mutate(); }
  };

  return (
    <>
      <PageHeader title="Audit jurnali"
        subtitle="Har bir yozish amali, kirish va chiqish. Yozuvlar o'zgartirilmaydi va SHA-256 xesh-zanjir bilan himoyalangan."
        actions={<Button variant="primary" icon={<ShieldCheck className="size-4" />} loading={busy === "verify"} onClick={check}>Zanjir yaxlitligini tekshirish</Button>} />

      {verify && (
        <div className="mb-6">
          {verify.ok ? (
            <Notice tone="ok" icon={<ShieldCheck className="size-4" />}>
              {num(verify.checked, 0)} ta yozuv tekshirildi, o&apos;zgartirish aniqlanmadi. Zanjir butun.
            </Notice>
          ) : (
            <Notice tone="bad">
              Zanjir buzilgan: #{verify.broken_at} yozuvda xesh mos kelmadi ({num(verify.checked, 0)} ta yozuv undan oldin to&apos;g&apos;ri).
              Bu yozuv yoki undan oldingisi bazada qo&apos;lda o&apos;zgartirilgan bo&apos;lishi mumkin — xavfsizlik xizmatiga xabar bering.
            </Notice>
          )}
        </div>
      )}

      <Card>
        <CardBody className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select label="Modul" value={module} onChange={(e) => setModule(e.target.value)} placeholder="Barcha modullar"
            options={MODULES.map((m) => ({ value: m, label: MODULE_LABEL[m] ?? m }))} />
          <Select label="Amal" value={action} onChange={(e) => setAction(e.target.value)} placeholder="Barcha amallar"
            options={Object.entries(ACTIONS).map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))} />
          <Input label="Foydalanuvchi" value={user} maxLength={150} onChange={(e) => setUser(e.target.value)} placeholder="Login" />
          <Input label="Qidiruv" type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder="Tavsif bo'yicha" />
        </CardBody>
        <div className="border-t border-line">
          {error && !data ? <ErrorState error={error} /> : !data ? <Loading /> : data.results.length === 0 ? <Empty>Yozuv topilmadi</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead>
                  <tr className="border-b border-line text-[12px] text-muted">
                    <th scope="col" className="w-8 px-2 py-2.5"><span className="sr-only">Batafsil</span></th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Vaqt</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Foydalanuvchi</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Modul</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Amal</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Tavsif</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">IP</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Xesh</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((e) => {
                    const isOpen = open === e.id;
                    const failed = ["login_failed", "login_blocked", "otp_failed"].includes(e.action);
                    return (
                      <Fragment key={e.id}>
                        <tr className={`cursor-pointer border-b border-line hover:bg-subtle/70 ${isOpen ? "bg-subtle/60" : ""}`}
                          onClick={() => setOpen(isOpen ? null : e.id)}>
                          <td className="px-2 py-2.5 text-center">
                            <button type="button" aria-expanded={isOpen} aria-label={`#${e.id} tafsilotlari`}
                              onClick={(ev) => { ev.stopPropagation(); setOpen(isOpen ? null : e.id); }}
                              className="grid size-6 cursor-pointer place-items-center rounded-md text-muted hover:bg-subtle hover:text-ink">
                              <ChevronRight className={`size-4 transition-transform ${isOpen ? "rotate-90" : ""}`} aria-hidden />
                            </button>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 tabular text-ink-2">{dt(e.ts, { seconds: true })}</td>
                          <td className="px-3 py-2.5 font-medium text-ink">{e.username || <span className="text-faint">tizim</span>}</td>
                          <td className="px-3 py-2.5 text-ink-2">{MODULE_LABEL[e.module] ?? e.module}</td>
                          <td className={`whitespace-nowrap px-3 py-2.5 ${failed ? "font-medium text-bad" : "text-ink-2"}`}>{ACTIONS[e.action] ?? e.action}</td>
                          <td className="min-w-[240px] px-3 py-2.5 text-ink">{e.summary}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[12px] text-muted">{e.ip ?? "—"}</td>
                          <td className="px-3 py-2.5 font-mono text-[12px] text-muted" title={e.hash}>{e.hash.slice(0, 10)}…</td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b border-line bg-subtle/40">
                            <td />
                            <td colSpan={7} className="px-3 pb-4 pt-2">
                              <div className="flex flex-col gap-3">
                                <Changes changes={e.changes} />
                                <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
                                  <span>Yozuv #{e.id}</span>
                                  {e.object_type && <span>Obyekt: <span className="font-mono">{e.object_type}{e.object_id ? ` #${e.object_id}` : ""}</span></span>}
                                  <span className="break-all">SHA-256: <span className="font-mono">{e.hash}</span></span>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {data && data.count > 0 && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[13px] text-muted">
            <span className="tabular">{num(data.count, 0)} ta yozuv · {page}/{pages} sahifa</span>
            <div className="flex gap-2">
              <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Oldingi</Button>
              <Button size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Keyingi</Button>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
