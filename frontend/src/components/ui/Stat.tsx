import type { Tone } from "@/lib/labels";

const toneText: Record<Tone, string> = {
  ok: "text-ok", warn: "text-warn", bad: "text-bad", idle: "text-idle", brand: "text-brand", neutral: "text-ink",
};

/** Asosiy ko'rsatkich: katta raqam + birlik + izoh. */
export function Stat({ label, value, unit, hint, tone = "neutral", icon }: {
  label: string; value: React.ReactNode; unit?: string; hint?: React.ReactNode; tone?: Tone; icon?: React.ReactNode;
}) {
  return (
    <div className="card px-5 py-4 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-muted font-medium truncate">{label}</span>
        {icon && <span className="text-faint" aria-hidden>{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className={`text-[26px] leading-8 font-semibold tracking-tight tabular ${toneText[tone]}`}>{value}</span>
        {unit && <span className="text-sm text-muted">{unit}</span>}
      </div>
      {hint && <div className="mt-1 text-[12.5px] text-muted truncate">{hint}</div>}
    </div>
  );
}

/** Kichik «label: qiymat» juftligi (kartochkalar ichida). */
export function KV({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13.5px]">
      <span className="text-muted">{label}</span>
      <span className={`text-ink text-right tabular ${mono ? "font-mono text-[12.5px]" : "font-medium"}`}>{value}</span>
    </div>
  );
}
