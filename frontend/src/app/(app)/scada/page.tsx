"use client";

import { AlertTriangle, Gauge, Waves } from "lucide-react";
import Link from "next/link";
import { Card, CardBody, CardHeader, ErrorState, Grid, Loading, Notice, Section, Stat } from "@/components/ui";
import { ago, dt, num } from "@/lib/format";
import { useOverview } from "./_components/hooks";
import { Mnemo } from "./_components/Mnemo";
import { UnitCard } from "./_components/UnitCard";

export default function ScadaMnemoPage() {
  const { data: ov, error } = useOverview();
  if (error && !ov) return <ErrorState error={error} />;
  if (!ov) return <Loading />;
  const crit = ov.unacked_alarms.critical ?? 0;
  const warn = ov.unacked_alarms.warning ?? 0;
  const loadPct = ov.installed_mw ? (ov.total_power_mw / ov.installed_mw) * 100 : null;
  const head = ov.hydro.head;
  const flow = ov.hydro.flow;

  return (
    <div className="flex flex-col gap-6">
      {ov.stale && (
        <Notice tone="bad" icon={<AlertTriangle className="size-4" />}>
          <strong>Ma&apos;lumot kelmayapti — shlyuz bilan aloqani tekshiring.</strong>{" "}
          Oxirgi ma&apos;lumot: {ov.last_update ? `${dt(ov.last_update, { seconds: true })} (${ago(ov.last_update)})` : "hali kelmagan"}.
          Ko&apos;rsatilgan qiymatlar eskirgan bo&apos;lishi mumkin.
        </Notice>
      )}

      <Grid cols={3}>
        <Stat label="Stansiya quvvati" value={num(ov.total_power_mw, 1)} unit="MVt" icon={<Gauge className="size-4" />}
          hint={`O'rnatilgan ${num(ov.installed_mw, 0)} MVt · yuklama ${loadPct != null ? num(loadPct, 0) : "—"}%`} />
        <Link href="/alerts?module=scada" className="block rounded-[var(--radius-card)] focus-visible:outline-2">
          <Stat label="Kvitirovka kutayotgan signallar" value={crit + warn} icon={<AlertTriangle className="size-4" />}
            tone={crit ? "bad" : warn ? "warn" : "ok"}
            hint={crit + warn ? `${crit} avariya · ${warn} ogohlantirish — ko'rish uchun bosing` : "SCADA bo'yicha signal yo'q"} />
        </Link>
        <Stat label="Napor / suv sarfi" value={num(head?.value, 1)} unit="m" icon={<Waves className="size-4" />}
          hint={`Q = ${num(flow?.value, 1)} m³/s · yangilandi ${ov.last_update ? ago(ov.last_update) : "—"}`} />
      </Grid>

      <Card>
        <CardHeader title="Mnemosxema" subtitle={`${ov.station} · har 3 soniyada yangilanadi · agregatni bosib batafsil ko'ring`} />
        <CardBody>
          <Mnemo ov={ov} />
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted" aria-label="Belgilar">
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-ok" aria-hidden />Ishlayapti</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-warn" aria-hidden />Ogohlantirish</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-bad" aria-hidden />Avariya</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-idle" aria-hidden />To&apos;xtagan / ma&apos;lumot yo&apos;q</li>
            <li className="flex items-center gap-1.5"><span className="h-1 w-4 rounded-full bg-[#257de0]" aria-hidden />Suv oqimi</li>
          </ul>
        </CardBody>
      </Card>

      <Section title="Gidroagregatlar">
        <Grid cols={3}>
          {ov.units.map((u) => <UnitCard key={u.id} u={u} />)}
        </Grid>
      </Section>
    </div>
  );
}
