"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";

/** Sahifalangan ro'yxat uchun oldingi/keyingi (faqat bir sahifadan ko'p bo'lsa ko'rinadi). */
export function Pager({ page, count, pageSize = 50, onChange }: {
  page: number; count: number | undefined; pageSize?: number; onChange: (p: number) => void;
}) {
  if (!count || count <= pageSize) return null;
  const pages = Math.ceil(count / pageSize);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-[13px] text-muted">
      <span className="tabular">{page} / {pages} sahifa · jami {count}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" icon={<ChevronLeft className="size-4" />} disabled={page <= 1}
          onClick={() => onChange(page - 1)}>Oldingi</Button>
        <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Keyingi <ChevronRight className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
