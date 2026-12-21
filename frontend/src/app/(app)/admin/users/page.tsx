"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Loading, PageHeader, Segmented } from "@/components/ui";
import { RecipientsSection } from "./_components/RecipientsSection";
import { UsersSection } from "./_components/UsersSection";

type Tab = "users" | "recipients";

export default function AdminUsersPage() {
  return <Suspense fallback={<Loading />}><AdminUsers /></Suspense>;
}

function AdminUsers() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tab: Tab = sp.get("tab") === "recipients" ? "recipients" : "users";
  return (
    <>
      <PageHeader title="Foydalanuvchilar va ruxsatlar"
        subtitle="Hisoblar, rollar (RBAC), 2FA va bloklash holati; signal xabarnomalarini oluvchilar. Har bir amal audit jurnaliga yoziladi."
        actions={<Segmented label="Bo'lim" value={tab}
          onChange={(t) => router.replace(t === "users" ? path : `${path}?tab=${t}`, { scroll: false })}
          options={[{ value: "users", label: "Foydalanuvchilar" }, { value: "recipients", label: "Xabar oluvchilar (Telegram/SMS)" }]} />} />
      {tab === "users" ? <UsersSection /> : <RecipientsSection />}
    </>
  );
}
