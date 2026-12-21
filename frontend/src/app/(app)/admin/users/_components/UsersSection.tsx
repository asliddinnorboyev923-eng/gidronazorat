"use client";

import { KeyRound, LockOpen, Pencil, UserPlus } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Card, CardHeader, Modal, Table } from "@/components/ui";
import { api, qs, type Paged } from "@/lib/api";
import { useCan, useMe } from "@/lib/auth";
import { ago, dt } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { RoleMatrix } from "./RoleMatrix";
import { UserFormModal } from "./UserFormModal";
import type { Roles, UserRow } from "./types";

const PAGE_SIZE = 50;

export function UsersSection() {
  const can = useCan();
  const me = useMe();
  const writable = can("users", "write");
  const [page, setPage] = useState(1);
  const { data, error, mutate } = useSWR<Paged<UserRow>>("/users" + qs({ page, page_size: PAGE_SIZE }));
  const { data: roles } = useSWR<Roles>("/users/roles");
  const [form, setForm] = useState<{ user: UserRow | null } | null>(null);
  const [reset2fa, setReset2fa] = useState<UserRow | null>(null);
  const { run, busy } = useAction();
  const pages = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1;

  const unlock = async (u: UserRow) => {
    const r = await run(`unlock-${u.id}`, () => api(`/users/${u.id}/unlock`, { body: {} }), `${u.username} blokdan chiqarildi.`);
    if (r) mutate();
  };
  const doReset2fa = async () => {
    if (!reset2fa) return;
    const r = await run("2fa", () => api(`/users/${reset2fa.id}/reset-2fa`, { body: {} }),
      `${reset2fa.username}: 2FA o'chirildi. Foydalanuvchi uni qayta sozlashi kerak.`);
    if (r) { setReset2fa(null); mutate(); }
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Foydalanuvchilar" subtitle={data ? `${data.count} ta hisob · o'chirish yo'q, faqat faolsizlantirish (audit izi saqlanadi)` : undefined}
          actions={writable && <Button variant="primary" icon={<UserPlus className="size-4" />} onClick={() => setForm({ user: null })}>Foydalanuvchi qo&apos;shish</Button>} />
        <Table rowKey={(u) => u.id} rows={data?.results} error={error && !data ? error : undefined} empty="Foydalanuvchi yo'q"
          rowClassName={(u) => (u.is_active ? "" : "opacity-60")}
          columns={[
            { key: "u", header: "Login", render: (u) => (
              <span className="font-mono text-[12.5px] text-ink">{u.username}{u.id === me.id && <span className="ml-1.5 font-sans text-[11.5px] text-muted">(siz)</span>}</span>
            ) },
            { key: "n", header: "F.I.Sh.", render: (u) => <span className="font-medium text-ink">{u.full_name}</span> },
            { key: "r", header: "Rol", render: (u) => u.role_label },
            { key: "s", header: "Holat", render: (u) => (
              <span className="flex flex-wrap gap-1">
                {u.is_active ? <Badge tone="ok">Faol</Badge> : <Badge tone="idle">Faolsiz</Badge>}
                {u.is_locked && <Badge tone="bad">Bloklangan</Badge>}
                {u.must_change_password && <Badge tone="warn">Parol almashtirilmagan</Badge>}
              </span>
            ) },
            { key: "2", header: "2FA", render: (u) => u.totp_enabled ? <Badge tone="ok">Yoqilgan</Badge> : <Badge tone="idle">O&apos;chiq</Badge> },
            { key: "l", header: "Oxirgi kirish", className: "whitespace-nowrap", render: (u) => u.last_login
              ? <span title={dt(u.last_login, { seconds: true })}>{ago(u.last_login)}</span> : <span className="text-faint">Kirmagan</span> },
            ...(writable ? [{ key: "a", header: <span className="sr-only">Amallar</span>, align: "right" as const, render: (u: UserRow) => (
              <span className="inline-flex flex-wrap justify-end gap-1">
                {u.is_locked && (
                  <Button size="sm" variant="secondary" icon={<LockOpen className="size-3.5" />} loading={busy === `unlock-${u.id}`}
                    onClick={() => unlock(u)}>Blokdan chiqarish</Button>
                )}
                {u.totp_enabled && (
                  <Button size="sm" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => setReset2fa(u)}>2FA ni qayta tiklash</Button>
                )}
                <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setForm({ user: u })}
                  aria-label={`${u.username} ni tahrirlash`}>Tahrirlash</Button>
              </span>
            ) }] : []),
          ]} />
        {data && data.count > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[13px] text-muted">
            <span className="tabular">{page}/{pages} sahifa</span>
            <div className="flex gap-2">
              <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Oldingi</Button>
              <Button size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Keyingi</Button>
            </div>
          </div>
        )}
      </Card>

      <RoleMatrix roles={roles} />

      {form && (
        <UserFormModal key={form.user?.id ?? "new"} open user={form.user} roles={roles}
          onClose={() => setForm(null)} onSaved={() => mutate()} />
      )}

      <Modal open={!!reset2fa} onClose={() => setReset2fa(null)} title="2FA ni qayta tiklash"
        description={reset2fa ? `${reset2fa.full_name} (${reset2fa.username})` : undefined}
        footer={<>
          <Button variant="ghost" onClick={() => setReset2fa(null)}>Bekor qilish</Button>
          <Button variant="danger" loading={busy === "2fa"} onClick={doReset2fa}>Qayta tiklash</Button>
        </>}>
        <p className="text-[13.5px] text-ink-2">
          Foydalanuvchining ikki bosqichli tasdiqlash kaliti o&apos;chiriladi. Buni faqat telefon yo&apos;qolgan yoki almashtirilgan holatda,
          shaxsini tasdiqlagandan keyin qiling. Keyingi kirishdan so&apos;ng u «Xavfsizlik sozlamalari»da 2FA ni qayta yoqishi kerak.
        </p>
      </Modal>
    </div>
  );
}
