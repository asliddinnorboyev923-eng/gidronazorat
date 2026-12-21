"use client";

import { PageHeader, TabNav } from "@/components/ui";

const TABS = [
  { href: "/maintenance", label: "Naryadlar", exact: true },
  { href: "/maintenance/defects", label: "Nuqsonlar" },
  { href: "/maintenance/ppr", label: "PPR jadvali" },
  { href: "/maintenance/equipment", label: "Uskunalar" },
  { href: "/maintenance/parts", label: "Ombor" },
  { href: "/maintenance/reports", label: "Hisobotlar" },
];

export default function MaintenanceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Ta'mir va ombor (EAM)"
        subtitle="Naryadlar, nuqsonlar jurnali, PPR, uskunalar reyestri va ehtiyot qismlar ombori" />
      <TabNav items={TABS} />
      {children}
    </>
  );
}
