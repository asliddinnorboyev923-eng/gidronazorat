"use client";

import { Eye } from "lucide-react";
import { PageHeader, TabNav } from "@/components/ui";

export default function ScadaLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader
        title="Monitoring (SCADA / ASUTP)"
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <Eye className="size-3.5 text-faint" aria-hidden />
            Faqat kuzatish rejimi — platformadan uskunani boshqarish imkoniyati yo&apos;q.
          </span>
        }
      />
      <div className="no-print">
        <TabNav items={[
          { href: "/scada", label: "Mnemosxema", exact: true },
          { href: "/scada/trends", label: "Trendlar" },
          { href: "/scada/twin", label: "3D raqamli egizak" },
          { href: "/scada/report", label: "Smena hisoboti" },
          { href: "/scada/limits", label: "Chegaralar" },
        ]} />
      </div>
      {children}
    </>
  );
}
