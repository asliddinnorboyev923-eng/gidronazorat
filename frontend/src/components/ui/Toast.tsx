"use client";

import { CheckCircle2, TriangleAlert } from "lucide-react";
import { createContext, useCallback, useContext, useState } from "react";

type T = { id: number; tone: "ok" | "bad"; text: string };
const Ctx = createContext<(text: string, tone?: "ok" | "bad") => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<T[]>([]);
  const push = useCallback((text: string, tone: "ok" | "bad" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, tone, text }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), tone === "bad" ? 7000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[min(380px,calc(100%-2rem))]" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="fade-in card flex items-start gap-2.5 px-4 py-3 text-[13.5px] shadow-[var(--shadow-pop)]">
            {t.tone === "ok" ? <CheckCircle2 className="size-4 text-ok mt-0.5 shrink-0" aria-hidden />
              : <TriangleAlert className="size-4 text-bad mt-0.5 shrink-0" aria-hidden />}
            <span className="text-ink-2">{t.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
