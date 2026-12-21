import { Inbox, Loader2, TriangleAlert } from "lucide-react";

export type Column<T> = {
  key: string;
  header: React.ReactNode;
  render: (row: T) => React.ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
};

/** Ma'lumot jadvali: sarlavha yopishqoq, raqamlar o'ngga tekislangan, qator bosilsa — onRowClick. */
export function Table<T>({ columns, rows, rowKey, onRowClick, empty = "Ma'lumot yo'q", loading, error, dense = false,
  rowClassName }: {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  empty?: React.ReactNode;
  loading?: boolean;
  error?: unknown;
  dense?: boolean;
  rowClassName?: (row: T) => string;
}) {
  if (error) return <ErrorState error={error} />;
  if (!rows && loading !== false) return <Loading />;
  if (!rows || rows.length === 0) return <Empty>{empty}</Empty>;
  const pad = dense ? "px-4 py-2" : "px-4 py-3";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13.5px]">
        <thead>
          <tr className="border-b border-line">
            {columns.map((c) => (
              <th key={c.key} scope="col"
                className={`${pad} text-[12px] font-medium text-muted whitespace-nowrap ${c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left"} ${c.className ?? ""}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={onRowClick ? (e) => { if (e.key === "Enter") onRowClick(r); } : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              className={`border-b border-line last:border-0 ${onRowClick ? "cursor-pointer hover:bg-subtle/70 focus-visible:bg-subtle" : ""} ${rowClassName?.(r) ?? ""}`}>
              {columns.map((c) => (
                <td key={c.key}
                  className={`${pad} align-middle text-ink-2 ${c.align === "right" ? "text-right tabular" : c.align === "center" ? "text-center" : ""} ${c.className ?? ""}`}>
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Loading({ label = "Yuklanmoqda…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-muted text-center">
      <Inbox className="size-5 text-faint" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function ErrorState({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : "Ma'lumotni yuklab bo'lmadi.";
  return (
    <div className="flex items-center gap-2 m-4 rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad" role="alert">
      <TriangleAlert className="size-4 shrink-0" aria-hidden /> {msg}
    </div>
  );
}

export function Notice({ tone = "brand", children, icon }: { tone?: "brand" | "warn" | "bad" | "ok"; children: React.ReactNode; icon?: React.ReactNode }) {
  const map = { brand: "bg-brand-soft text-brand-ink", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", ok: "bg-ok-soft text-ok" };
  return (
    <div className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-[13.5px] leading-5 ${map[tone]}`} role={tone === "bad" ? "alert" : "status"}>
      {icon && <span className="mt-0.5 shrink-0" aria-hidden>{icon}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
