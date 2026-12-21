import type { Tone } from "@/lib/labels";

const tones: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  idle: "bg-idle-soft text-idle",
  brand: "bg-brand-soft text-brand-ink",
  neutral: "bg-subtle text-ink-2",
};
const dots: Record<Tone, string> = {
  ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", idle: "bg-idle", brand: "bg-brand", neutral: "bg-faint",
};

export function Badge({ tone = "neutral", children, dot = false, className = "" }: {
  tone?: Tone; children: React.ReactNode; dot?: boolean; className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tones[tone]} ${className}`}>
      {dot && <span className={`size-1.5 rounded-full ${dots[tone]}`} aria-hidden />}
      {children}
    </span>
  );
}

export function Dot({ tone = "neutral", pulse = false, className = "" }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return <span className={`inline-block size-2.5 rounded-full ${dots[tone]} ${pulse ? "pulse-bad" : ""} ${className}`} aria-hidden />;
}
