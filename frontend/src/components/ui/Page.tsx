import Link from "next/link";
import { ChevronRight } from "lucide-react";

export function PageHeader({ title, subtitle, actions, crumbs }: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  crumbs?: { href: string; label: string }[];
}) {
  return (
    <div className="mb-6">
      {crumbs && (
        <nav aria-label="Yo'l" className="flex items-center gap-1 text-[13px] text-muted mb-2">
          {crumbs.map((c) => (
            <span key={c.href} className="flex items-center gap-1">
              <Link href={c.href} className="hover:text-ink">{c.label}</Link>
              <ChevronRight className="size-3.5" aria-hidden />
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] leading-8 font-semibold tracking-tight text-ink">{title}</h1>
          {subtitle && <p className="text-sm text-muted mt-1 max-w-3xl">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function Section({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="mt-8">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Grid({ children, cols = 4, className = "" }: { children: React.ReactNode; cols?: 2 | 3 | 4 | 5; className?: string }) {
  const map = {
    2: "sm:grid-cols-2",
    3: "sm:grid-cols-2 lg:grid-cols-3",
    4: "sm:grid-cols-2 xl:grid-cols-4",
    5: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5",
  };
  return <div className={`grid grid-cols-1 gap-4 ${map[cols]} ${className}`}>{children}</div>;
}
