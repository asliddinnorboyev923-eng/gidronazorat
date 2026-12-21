"use client";

import { ArrowLeft, BellRing } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { LineChart } from "@/components/charts/LineChart";
import { Badge, Button, Card, CardBody, CardHeader, Empty, ErrorState, Loading, Notice, Segmented } from "@/components/ui";
import { AckModal } from "@/app/(app)/alerts/_components/AckModal";
import type { Alert } from "@/app/(app)/alerts/_components/types";
import { qs, type Paged } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { ago, dt, num } from "@/lib/format";
import { PARAM_STATE, SEVERITY, UNIT_STATE } from "@/lib/labels";
import { useOverview, useRange } from "../../_components/hooks";
import { PARAM_STATE_LABEL, UNIT_PARAMS, thresholdsOf, type PeriodKey, type TrendResp } from "../../_components/types";
import { DiagnosisCard } from "./_components/DiagnosisCard";
import { FaultSimCard } from "./_components/FaultSimCard";

const toneText = { warn: "text-warn", bad: "text-bad" } as const;

export default function UnitPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const me = useMe();
  const { data: ov, error } = useOverview();
  const [paramCode, setParamCode] = useState("vibration");
  const [period, setPeriod] = useState<PeriodKey>("24h");
  const range = useRange(period);
  const [ack, setAck] = useState<Alert | null>(null);

  const unit = ov?.units.find((u) => u.id === id);
  const selected = unit?.values[paramCode] ?? null;
  const { data: trend, error: trendErr } = useSWR<TrendResp>(
    selected ? "/scada/trends" + qs({ parameter: selected.id, from: range.from, to: range.to, points: 300 }) : null,
    { refreshInterval: period === "1h" ? 15000 : 60000 });
  const { data: alerts, mutate: mutateAlerts } = useSWR<Paged<Alert>>(
    "/alerts" + qs({ module: "scada", open: "true", page_size: 100 }), { refreshInterval: 5000 });

  if (error && !ov) return <ErrorState error={error} />;
  if (!ov) return <Loading />;
  if (!unit) return <Empty>Agregat topilmadi. <Link href="/scada" className="text-brand">Mnemosxemaga qaytish</Link></Empty>;

  const st = UNIT_STATE[unit.state] ?? UNIT_STATE.no_data;
  const unitAlerts = (alerts?.results ?? []).filter((a) => a.data?.unit_id === unit.id);
  const points = (trend?.points ?? []).map((p) => ({ t: p.t, v: p.avg, min: p.min, max: p.max }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/scada" aria-label="Mnemosxemaga qaytish" className="grid size-9 place-items-center rounded-[10px] border border-line-strong bg-surface text-ink-2 hover:bg-subtle">
            <ArrowLeft className="size-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[18px] font-semibold text-ink">{unit.code} · {unit.name}</h2>
              <Badge tone={st.tone} dot>{st.label}</Badge>
            </div>
            <p className="text-[13px] text-muted">
              Nominal {num(unit.rated_mw, 0)} MVt · ishlagan {num(unit.operating_hours, 0)} soat
              {unit.state_since && ` · holat o'zgargan ${dt(unit.state_since)}`}
              {unit.last_data_at && ` · ma'lumot ${ago(unit.last_data_at)}`}
            </p>
          </div>
        </div>
      </div>

      {ov.stale && <Notice tone="bad">Ma&apos;lumot kelmayapti — shlyuz bilan aloqani tekshiring. Oxirgi: {dt(ov.last_update, { seconds: true })}.</Notice>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7" role="radiogroup" aria-label="Trend uchun parametr">
        {UNIT_PARAMS.map((x) => {
          const p = unit.values[x.code];
          const tone = p ? PARAM_STATE[p.state] ?? "neutral" : "idle";
          const alert = tone === "warn" || tone === "bad";
          const active = x.code === paramCode;
          return (
            <button key={x.code} type="button" role="radio" aria-checked={active} disabled={!p} onClick={() => setParamCode(x.code)}
              className={`card cursor-pointer px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${active ? "!border-ink ring-1 ring-ink" : "hover:border-line-strong"}`}>
              <div className="truncate text-[12px] text-muted">{p?.name ?? x.short}</div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className={`text-[19px] font-semibold tabular ${alert ? toneText[tone] : "text-ink"}`}>{num(p?.value, p?.decimals ?? 1)}</span>
                <span className="text-[12px] text-muted">{p?.uom}</span>
              </div>
              <div className="mt-1 h-5">
                {p && <Badge tone={alert ? tone : p.state === "no_data" ? "idle" : "neutral"}>{PARAM_STATE_LABEL[p.state] ?? p.state}</Badge>}
              </div>
            </button>
          );
        })}
      </div>

      <Card>
        <CardHeader title={selected ? `${selected.name}, ${selected.uom}` : "Trend"}
          subtitle="O'rtacha qiymat chizig'i, soha — davr ichidagi min/maks. Uzuq chiziqlar — chegaralar."
          actions={<Segmented label="Davr" value={period} onChange={setPeriod}
            options={[{ value: "1h", label: "1 soat" }, { value: "24h", label: "24 soat" }, { value: "7d", label: "7 kun" }]} />} />
        <CardBody>
          {trendErr && !trend ? <ErrorState error={trendErr} /> : !trend ? <Loading /> : (
            <LineChart points={points} height={280} unit={trend.parameter.uom} decimals={trend.parameter.decimals}
              thresholds={thresholdsOf(trend.parameter)} label={`${unit.code} ${trend.parameter.name} trendi`} />
          )}
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2"><DiagnosisCard unitId={unit.id} /></div>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><BellRing className="size-4 text-faint" aria-hidden />Ochiq signallar</span>}
            subtitle="Kvitirovka kutayotgan yoki hali faol"
            actions={<Link href="/alerts?module=scada" className="text-[13px] font-medium text-brand hover:text-brand-ink">Barchasi</Link>} />
          <CardBody className="pt-0">
            {!alerts ? <Loading /> : unitAlerts.length === 0 ? <Empty>{unit.code} bo&apos;yicha ochiq signal yo&apos;q</Empty> : (
              <ul className="divide-y divide-line">
                {unitAlerts.map((a) => {
                  const sev = SEVERITY[a.severity] ?? SEVERITY.info;
                  return (
                    <li key={a.id} className="flex flex-col gap-2 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/alerts?id=${a.id}`} className="min-w-0 text-[13.5px] font-medium leading-5 text-ink hover:text-brand">{a.title}</Link>
                        <Badge tone={sev.tone}>{sev.label}</Badge>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[12px] text-muted">
                        <span>{dt(a.created_at, { seconds: true })} · {a.status === "active" ? "Faol" : "Bartaraf bo'lgan"}
                          {a.acknowledged && ` · tasdiqladi ${a.ack_by_name ?? "—"}`}</span>
                        {a.can_ack && <Button size="sm" variant="primary" onClick={() => setAck(a)}>Kvitirovka</Button>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      {me.role === "admin" && ov.simulated && <FaultSimCard unitId={unit.id} unitCode={unit.code} />}

      <AckModal alert={ack} onClose={() => setAck(null)} onDone={() => mutateAlerts()} />
    </div>
  );
}
