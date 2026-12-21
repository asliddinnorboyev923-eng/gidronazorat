"use client";

import { PageHeader, TabNav } from "@/components/ui";

const TABS = [
  { href: "/access", label: "Hozir hududda", exact: true },
  { href: "/access/events", label: "Hodisalar jurnali" },
  { href: "/access/visitors", label: "Mehmonlar va pudratchilar" },
  { href: "/access/zones", label: "Zonalar va ruxsatlar" },
];

export default function AccessLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="no-print">
        <PageHeader title="Kirish nazorati (SKUD)"
          subtitle="Zonaviy ruxsatlar, terminallar, mehmon ruxsatnomalari va evakuatsiya uchun hozir hududdagilar ro'yxati" />
        <TabNav items={TABS} />
      </div>
      {children}
    </>
  );
}
