"use client";

import { PageHeader, TabNav } from "@/components/ui";

const TABS = [
  { href: "/energy", label: "Balans", exact: true },
  { href: "/energy/meters", label: "Hisoblagichlar" },
  { href: "/energy/reports", label: "Hisobotlar" },
  { href: "/energy/exports", label: "Dispetcherlikka uzatish" },
];

export default function EnergyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Energiya hisobi (ASKUYE)"
        subtitle="Tijorat hisobi: 30 daqiqalik hisoblagich ma'lumotlari, energiya balansi, reja-fakt va markaziy dispetcherlikka uzatish." />
      <TabNav items={TABS} />
      {children}
    </>
  );
}
