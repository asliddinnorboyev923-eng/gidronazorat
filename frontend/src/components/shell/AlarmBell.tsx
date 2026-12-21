"use client";

import { Bell, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/api";

type Summary = { unacknowledged: number; critical: number; latest_critical: { id: number; title: string } | null };

/**
 * Tasdiqlanmagan ogohlantirishlar hisoblagichi va ovozli signal (taklif 4.1: «ovozli signal»).
 * Brauzer qoidasi bo'yicha ovoz foydalanuvchi bir marta yoqqandan keyin ishlaydi.
 */
export function AlarmBell() {
  const { data } = useSWR<Summary>("/alerts/summary", fetcher, { refreshInterval: 5000 });
  const [sound, setSound] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const lastId = useRef<number | null>(null);

  useEffect(() => {
    setSound(localStorage.getItem("gn-sound") === "1");
  }, []);

  useEffect(() => {
    const id = data?.latest_critical?.id ?? null;
    if (id && id !== lastId.current && lastId.current !== null && sound) beep(ctxRef);
    lastId.current = id ?? 0;
  }, [data, sound]);

  const toggle = () => {
    const next = !sound;
    setSound(next);
    localStorage.setItem("gn-sound", next ? "1" : "0");
    if (next) beep(ctxRef, 0.15);
  };

  const n = data?.unacknowledged ?? 0;
  const crit = data?.critical ?? 0;
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={toggle} aria-pressed={sound}
        aria-label={sound ? "Ovozli signalni o'chirish" : "Ovozli signalni yoqish"}
        title={sound ? "Ovozli signal yoqilgan" : "Ovozli signal o'chirilgan"}
        className="grid size-9 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink cursor-pointer">
        {sound ? <Volume2 className="size-[18px]" /> : <VolumeX className="size-[18px]" />}
      </button>
      <Link href="/alerts" aria-label={`Tasdiqlanmagan ogohlantirishlar: ${n}`}
        className={`relative flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-medium hover:bg-subtle ${crit ? "text-bad" : "text-ink-2"}`}>
        <Bell className="size-[18px]" aria-hidden />
        {n > 0 && (
          <span className={`min-w-5 rounded-full px-1.5 text-center text-xs font-semibold tabular leading-5 text-white ${crit ? "bg-bad pulse-bad" : "bg-warn"}`}>
            {n}
          </span>
        )}
      </Link>
    </div>
  );
}

function beep(ref: React.MutableRefObject<AudioContext | null>, length = 0.6) {
  try {
    ref.current ??= new AudioContext();
    const ctx = ref.current;
    [0, 0.25].forEach((offset) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "square";
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.06, ctx.currentTime + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + length / 2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + offset);
      o.stop(ctx.currentTime + offset + length / 2);
    });
  } catch {
    /* ovoz mavjud emas */
  }
}
