"use client";

import { useCallback, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "./api";

/** Amalni bajarish: yuklanish holati, xato xabari (toast) va maydon xatolari. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>("");
  const run = useCallback(async <T,>(key: string, fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
    setBusy(key);
    setFieldErrors({});
    setError("");
    try {
      const r = await fn();
      if (success) toast(success, "ok");
      return r;
    } catch (e) {
      if (e instanceof ApiError) {
        setFieldErrors(e.fieldErrors());
        setError(e.message);
        toast(e.message, "bad");
      } else {
        setError("Kutilmagan xato yuz berdi.");
        toast("Kutilmagan xato yuz berdi.", "bad");
      }
      return undefined;
    } finally {
      setBusy(null);
    }
  }, [toast]);
  const reset = useCallback(() => { setFieldErrors({}); setError(""); }, []);
  return { run, busy, fieldErrors, error, reset };
}
