import { Badge, Card, CardHeader, Loading } from "@/components/ui";
import type { Level, Roles } from "./types";

const LEVEL: Record<Level, { label: string; tone: "ok" | "brand" | "idle" }> = {
  write: { label: "Yozish", tone: "ok" },
  read: { label: "O'qish", tone: "brand" },
  none: { label: "—", tone: "idle" },
};

/** RBAC matritsasi: har bir rol uchun har bir modulga «yo'q / o'qish / yozish». Faqat ko'rish uchun. */
export function RoleMatrix({ roles }: { roles: Roles | undefined }) {
  return (
    <Card>
      <CardHeader title="Rollar va ruxsatlar (RBAC)"
        subtitle="Har bir rol uchun modullarga kirish darajasi. Matritsa kodda saqlanadi va faqat kod ko'rigi orqali o'zgaradi — backend har bir so'rovda tekshiradi." />
      {!roles ? <Loading /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-y border-line">
                <th scope="col" className="sticky left-0 bg-surface px-4 py-2.5 text-left text-[12px] font-medium text-muted">Rol</th>
                {Object.entries(roles.modules).map(([code, label]) => (
                  <th key={code} scope="col" className="whitespace-nowrap px-3 py-2.5 text-center text-[12px] font-medium text-muted">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roles.roles.map((r) => (
                <tr key={r.code} className="border-b border-line last:border-0">
                  <th scope="row" className="sticky left-0 whitespace-nowrap bg-surface px-4 py-2.5 text-left font-medium text-ink">{r.label}</th>
                  {Object.keys(roles.modules).map((m) => {
                    const lvl = LEVEL[roles.matrix[r.code]?.[m] ?? "none"];
                    return <td key={m} className="px-3 py-2.5 text-center"><Badge tone={lvl.tone}>{lvl.label}</Badge></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line px-5 py-3 text-[12px] text-muted">
        <span><b className="text-ink-2">Yozish</b> — ko&apos;rish, yaratish va o&apos;zgartirish (masalan, kvitirovka)</span>
        <span><b className="text-ink-2">O&apos;qish</b> — faqat ko&apos;rish</span>
        <span><b className="text-ink-2">—</b> — modul menyuda ko&apos;rinmaydi</span>
      </div>
    </Card>
  );
}
