export function Card({ children, className = "", as: As = "section" }: {
  children: React.ReactNode; className?: string; as?: "section" | "div" | "article";
}) {
  return <As className={`card ${className}`}>{children}</As>;
}

export function CardHeader({ title, subtitle, actions, className = "" }: {
  title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; className?: string;
}) {
  return (
    <div className={`flex items-start justify-between gap-3 px-5 pt-4 pb-3 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-ink leading-6">{title}</h2>
        {subtitle && <p className="text-[13px] text-muted mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function CardBody({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`px-5 pb-5 ${className}`}>{children}</div>;
}
