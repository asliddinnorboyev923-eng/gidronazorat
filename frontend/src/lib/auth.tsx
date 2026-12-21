"use client";

import { createContext, useContext } from "react";
import useSWR from "swr";
import { fetcher } from "./api";

export type Level = "none" | "read" | "write";
export type Me = {
  id: number;
  username: string;
  full_name: string;
  role: string;
  role_label: string;
  permissions: Record<string, Level>;
  totp_enabled: boolean;
  must_change_password: boolean;
  employee_id: number | null;
};

const Ctx = createContext<Me | null>(null);

export function useMeQuery() {
  return useSWR<Me>("/auth/me", fetcher, { revalidateOnFocus: false });
}

export function MeProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  return <Ctx.Provider value={me}>{children}</Ctx.Provider>;
}

export function useMe(): Me {
  const me = useContext(Ctx);
  if (!me) throw new Error("MeProvider topilmadi");
  return me;
}

/** Interfeysda tugmani ko'rsatish/yashirish uchun. Haqiqiy tekshiruv backendda. */
export function useCan() {
  const me = useMe();
  return (module: string, level: Level = "read") => {
    const have = me.permissions[module] ?? "none";
    if (level === "read") return have === "read" || have === "write";
    return have === "write";
  };
}

export const MANAGER_ROLES = ["admin", "maint_manager", "shift_lead"];
