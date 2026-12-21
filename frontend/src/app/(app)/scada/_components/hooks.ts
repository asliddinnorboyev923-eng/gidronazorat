"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { PERIODS, type Overview, type PeriodKey } from "./types";

/** Jonli SCADA holati: har 3 soniyada yangilanadi. */
export function useOverview() {
  return useSWR<Overview>("/scada/overview", { refreshInterval: 3000 });
}

/**
 * Davr uchun barqaror [from, to] oralig'i. SWR kaliti har renderda o'zgarmasligi uchun vaqt
 * faqat davr o'zgarganda yoki har daqiqada «hozir»ga suriladi.
 */
export function useRange(period: PeriodKey) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [period]);
  return useMemo(() => {
    const to = new Date(now);
    const from = new Date(now - PERIODS[period] * 3600 * 1000);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [now, period]);
}
