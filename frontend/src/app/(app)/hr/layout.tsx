"use client";

import { PageHeader, TabNav } from "@/components/ui";

const TABS = [
  { href: "/hr", label: "Xodimlar", exact: true },
  { href: "/hr/shifts", label: "Smena jadvali" },
  { href: "/hr/timesheet", label: "Tabel" },
  { href: "/hr/qualifications", label: "Malaka va attestatsiya" },
  { href: "/hr/recruitment", label: "Ishga qabul" },
  { href: "/hr/discipline", label: "Intizom" },
];

export default function HRLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Kadrlar (HRM)"
        subtitle="Xodimlar kartochkasi, 24/7 smena jadvali, SKUD asosidagi tabel, attestatsiya va ishga qabul" />
      <TabNav items={TABS} />
      {children}
    </>
  );
}
