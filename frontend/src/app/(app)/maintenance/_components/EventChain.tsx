"use client";

import { Activity, BrainCircuit, DoorOpen, User, Users, Wrench, Zap } from "lucide-react";
import { Empty } from "@/components/ui";
import { duration, dt } from "@/lib/format";
import type { WOEvent } from "./shared";

/** Taklifning 5-bo'limidagi modullararo ssenariy bosqichlari tartibi. */
const STEPS: { key: string; label: string; hint: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "scada", label: "SCADA", hint: "Avariya signali", icon: Activity },
  { key: "ai", label: "AI tahlil", hint: "Sabab va tavsiya", icon: BrainCircuit },
  { key: "eam", label: "EAM", hint: "Nuqson, naryad, ombor", icon: Wrench },
  { key: "hrm", label: "HRM", hint: "Malakali ijrochi", icon: Users },
  { key: "skud", label: "SKUD", hint: "Vaqtinchalik ruxsat", icon: DoorOpen },
  { key: "askuye", label: "ASKUYE", hint: "To'xtash yo'qotishi", icon: Zap },
];
const ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  ...Object.fromEntries(STEPS.map((s) => [s.key, s.icon])), user: User,
};

/** «Hodisa zanjiri»: naryad bo'yicha qaysi modul qachon nima qilgani. */
export function EventChain({ events }: { events: WOEvent[] }) {
  if (!events.length) return <Empty>Hodisa qayd etilmagan</Empty>;
  const seen = new Set(events.map((e) => e.module));
  const t0 = new Date(events[0].ts).getTime();
  return (
    <div>
      {/* Modullar bo'ylab yo'l: qaysi tizimlar ishtirok etgani */}
      <ol aria-label="Ishtirok etgan modullar" className="mb-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {STEPS.map((s, i) => {
          const on = seen.has(s.key);
          const Icon = s.icon;
          return (
            <li key={s.key} className={`relative rounded-xl border px-3 py-2.5 transition-colors ${on ? "border-line-strong bg-surface" : "border-dashed border-line bg-subtle/40"}`}>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium tabular text-faint">{i + 1}</span>
                <Icon className={`size-3.5 ${on ? "text-ink" : "text-faint"}`} aria-hidden />
                <span className={`text-[12.5px] font-semibold ${on ? "text-ink" : "text-faint"}`}>{s.label}</span>
              </div>
              <div className={`mt-0.5 truncate text-[11.5px] ${on ? "text-muted" : "text-faint"}`}>{s.hint}</div>
              <span className="sr-only">{on ? "ishtirok etdi" : "ishtirok etmadi"}</span>
            </li>
          );
        })}
      </ol>

      <ol className="relative">
        {events.map((e, i) => {
          const Icon = ICON[e.module] ?? Wrench;
          const last = i === events.length - 1;
          const offset = Math.round((new Date(e.ts).getTime() - t0) / 1000);
          return (
            <li key={e.id} className="relative flex gap-3.5 pb-5 last:pb-0">
              {!last && <span className="absolute left-[15px] top-8 bottom-0 w-px bg-line" aria-hidden />}
              <span className="relative z-[1] grid size-8 shrink-0 place-items-center rounded-full border border-line bg-subtle text-ink-2">
                <Icon className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="rounded-md border border-line bg-surface px-1.5 py-px text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-2">
                    {e.module_label}
                  </span>
                  <time dateTime={e.ts} className="text-[12px] tabular text-muted">{dt(e.ts, { seconds: true })}</time>
                  {i > 0 && <span className="text-[11.5px] tabular text-faint">+{duration(offset)}</span>}
                </div>
                <p className="mt-1 text-[13.5px] leading-5 text-ink">{e.text}</p>
                {e.user_name && <p className="mt-0.5 text-[12px] text-muted">{e.user_name}</p>}
                {!e.user_name && e.module !== "user" && <p className="mt-0.5 text-[12px] text-faint">Avtomatik</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
