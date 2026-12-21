"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo } from "react";
import { Badge, Card, CardBody, CardHeader, ErrorState, KV, Loading, Notice } from "@/components/ui";
import { ago, dt, num } from "@/lib/format";
import { UNIT_STATE } from "@/lib/labels";
import { useOverview } from "../_components/hooks";

const Twin3D = dynamic(() => import("@/components/scada/Twin3D"), {
  ssr: false,
  loading: () => <Loading label="3D model yuklanmoqda…" />,
});

export default function TwinPage() {
  const { data: ov, error } = useOverview();
  const units = useMemo(() => (ov?.units ?? []).map((u) => ({
    id: u.id, code: u.code, state: u.state, power_mw: u.values.power_mw?.value ?? null, rated_mw: u.rated_mw,
  })), [ov]);
  if (error && !ov) return <ErrorState error={error} />;
  if (!ov) return <Loading />;
  const h = ov.hydro;
  const val = (code: string) => h[code] ? `${num(h[code].value, h[code].decimals)} ${h[code].uom}` : "—";

  return (
    <div className="flex flex-col gap-6">
      {ov.stale && <Notice tone="bad">Ma&apos;lumot kelmayapti — shlyuz bilan aloqani tekshiring. Oxirgi: {dt(ov.last_update, { seconds: true })}.</Notice>}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="overflow-hidden">
          <CardHeader title="3D raqamli egizak"
            subtitle="Rahbariyat va o'quv maqsadlari uchun · jonli ma'lumot har 3 soniyada · suv sathlari masshtabda" />
          <div className="h-[440px] bg-gradient-to-b from-[#f3f6fa] to-surface px-2 pb-2 sm:h-[520px]">
            <Twin3D units={units} upperLevel={h.upper_level?.value ?? null} lowerLevel={h.lower_level?.value ?? null} />
          </div>
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Jonli qiymatlar" subtitle={ov.last_update ? `yangilandi ${ago(ov.last_update)}` : undefined} />
            <CardBody className="divide-y divide-line pt-0">
              <KV label="Stansiya quvvati" value={`${num(ov.total_power_mw, 1)} / ${num(ov.installed_mw, 0)} MVt`} />
              <KV label="Yuqori byef" value={val("upper_level")} />
              <KV label="Pastki byef" value={val("lower_level")} />
              <KV label="Napor" value={val("head")} />
              <KV label="Suv sarfi" value={val("flow")} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Agregatlar" />
            <CardBody className="flex flex-col gap-1 pt-0">
              {ov.units.map((u) => {
                const st = UNIT_STATE[u.state] ?? UNIT_STATE.no_data;
                return (
                  <Link key={u.id} href={`/scada/units/${u.id}`}
                    className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-subtle/60">
                    <span className="text-[13.5px] font-semibold text-ink">{u.code}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-[13px] tabular text-ink-2">{num(u.values.power_mw?.value, 1)} MVt</span>
                      <Badge tone={st.tone} dot>{st.label}</Badge>
                    </span>
                  </Link>
                );
              })}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Belgilar" />
            <CardBody className="grid grid-cols-2 gap-2 pt-0 text-[12.5px] text-ink-2">
              <span className="flex items-center gap-2"><span className="size-3 rounded-[4px] bg-[#1f9d72]" aria-hidden />Ishlayapti</span>
              <span className="flex items-center gap-2"><span className="size-3 rounded-[4px] bg-[#d9831f]" aria-hidden />Ogohlantirish</span>
              <span className="flex items-center gap-2"><span className="size-3 rounded-[4px] bg-[#d6333a]" aria-hidden />Avariya</span>
              <span className="flex items-center gap-2"><span className="size-3 rounded-[4px] bg-[#98a2b3]" aria-hidden />To&apos;xtagan</span>
              <span className="col-span-2 flex items-center gap-2"><span className="size-3 rounded-[4px] bg-[#2f7fd6]" aria-hidden />Suv (yuqori va pastki byef)</span>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
