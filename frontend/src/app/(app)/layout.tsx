"use client";

import { SWRConfig } from "swr";
import { AppShell } from "@/components/shell/AppShell";
import { Loading } from "@/components/ui/Table";
import { ToastProvider } from "@/components/ui/Toast";
import { MeProvider, useMeQuery } from "@/lib/auth";
import useSWR from "swr";
import { fetcher } from "@/lib/api";

function Gate({ children }: { children: React.ReactNode }) {
  const { data: me, error } = useMeQuery();
  const { data: ov } = useSWR<{ simulated: boolean }>(
    me && me.permissions.scada !== "none" ? "/scada/overview" : null, fetcher, { revalidateOnFocus: false });
  if (error) {
    if (typeof window !== "undefined") window.location.href = "/login";
    return null;
  }
  if (!me) return <div className="grid min-h-dvh place-items-center"><Loading /></div>;
  return (
    <MeProvider me={me}>
      <AppShell simulated={ov?.simulated ?? true}>{children}</AppShell>
    </MeProvider>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SWRConfig value={{ fetcher, revalidateOnFocus: true, shouldRetryOnError: false, keepPreviousData: true }}>
      <ToastProvider>
        <Gate>{children}</Gate>
      </ToastProvider>
    </SWRConfig>
  );
}
