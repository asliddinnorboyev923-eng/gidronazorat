"use client";

import { Droplets, LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { AlarmBell } from "./AlarmBell";
import { NAV } from "./nav";

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-2">
      <span className="grid size-8 place-items-center rounded-[9px] bg-ink text-white" aria-hidden>
        <Droplets className="size-4" />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight">GidroNazorat</span>
        <span className="block text-[11.5px] text-muted">GES boshqaruv platformasi</span>
      </span>
    </Link>
  );
}

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const me = useMe();
  const path = usePathname();
  return (
    <nav aria-label="Asosiy menyu" className="flex flex-col gap-5 px-3">
      {NAV.map((g, gi) => {
        const items = g.items.filter((i) =>
          (!i.module || (me.permissions[i.module] ?? "none") !== "none") && (!i.roles || i.roles.includes(me.role)));
        if (!items.length) return null;
        return (
          <div key={gi}>
            {g.label && <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">{g.label}</div>}
            <ul className="flex flex-col gap-0.5">
              {items.map((i) => {
                const active = i.href === "/" ? path === "/" : path === i.href || path.startsWith(`${i.href}/`);
                const Icon = i.icon;
                return (
                  <li key={i.href}>
                    <Link href={i.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[13.5px] font-medium transition-colors ${active ? "bg-ink text-white" : "text-ink-2 hover:bg-subtle"}`}>
                      <Icon className={`size-[17px] ${active ? "text-white" : "text-muted"}`} aria-hidden />
                      {i.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function Clock() {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const f = () => setNow(new Date().toLocaleString("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    f();
    const t = setInterval(f, 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular text-[13px] text-muted hidden md:inline" aria-label="Joriy vaqt (Toshkent)">{now}</span>;
}

export function AppShell({ children, simulated }: { children: React.ReactNode; simulated: boolean }) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } finally { window.location.href = "/login"; }
  };
  return (
    <div className="min-h-dvh lg:pl-[264px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col border-r border-line bg-surface py-4 lg:flex">
        <Brand />
        <div className="mt-6 flex-1 overflow-y-auto"><SideNav /></div>
        <div className="mx-3 mt-4 rounded-xl border border-line px-3 py-2.5">
          <div className="text-[13px] font-medium truncate">{me.full_name}</div>
          <div className="text-[12px] text-muted truncate">{me.role_label}</div>
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menyu">
          <button type="button" className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} aria-label="Menyuni yopish" />
          <div className="fade-in absolute inset-y-0 left-0 w-[280px] overflow-y-auto bg-surface py-4 shadow-[var(--shadow-pop)]">
            <div className="flex items-center justify-between pr-3"><Brand />
              <button type="button" onClick={() => setOpen(false)} aria-label="Yopish" className="rounded-lg p-2 hover:bg-subtle cursor-pointer"><X className="size-4" /></button>
            </div>
            <div className="mt-6"><SideNav onNavigate={() => setOpen(false)} /></div>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur sm:px-6">
        <button type="button" onClick={() => setOpen(true)} aria-label="Menyuni ochish"
          className="grid size-9 place-items-center rounded-lg hover:bg-subtle lg:hidden cursor-pointer">
          <Menu className="size-5" />
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] font-medium text-ink-2"
            title="1-bosqich: tizim uskunani masofadan boshqarmaydi">
            <span className="size-1.5 rounded-full bg-brand" aria-hidden /> Kuzatish rejimi
          </span>
          {simulated && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-warn-soft px-2.5 py-1 text-[12px] font-medium text-warn"
              title="Datchik, hisoblagich va turniket ma'lumotlari simulyatorda yaratilmoqda">
              Simulyatsiya<span className="hidden sm:inline"> ma&apos;lumotlari</span>
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Clock />
          <AlarmBell />
          <button type="button" onClick={logout} aria-label="Tizimdan chiqish" title="Chiqish"
            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink cursor-pointer">
            <LogOut className="size-[18px]" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
