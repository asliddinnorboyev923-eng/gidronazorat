"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Bo'lim ichidagi sahifalar navigatsiyasi (URL ga bog'langan — chuqur havola ishlaydi). */
export function TabNav({ items }: { items: { href: string; label: string; exact?: boolean }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Bo'lim sahifalari" className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {items.map((it) => {
        const prefixMatch = (h: string) => path === h || path.startsWith(`${h}/`);
        // «exact» tab boshqa tablarga tegishli bo'lmagan ichki sahifalarda ham faol (masalan, naryad tafsiloti)
        const active = it.exact
          ? path === it.href || (prefixMatch(it.href) && !items.some((o) => !o.exact && prefixMatch(o.href)))
          : prefixMatch(it.href);
        return (
          <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
            className={`relative whitespace-nowrap px-3 py-2.5 text-[13.5px] font-medium transition-colors ${active ? "text-ink" : "text-muted hover:text-ink"}`}>
            {it.label}
            {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink" aria-hidden />}
          </Link>
        );
      })}
    </nav>
  );
}
