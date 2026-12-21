"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { forwardRef } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
type Size = "sm" | "md";

const base =
  "inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap rounded-[10px] transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 select-none";
const variants: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-ink-2 shadow-sm",
  secondary: "bg-surface text-ink border border-line-strong hover:bg-subtle shadow-[0_1px_2px_rgb(16_24_40/0.05)]",
  ghost: "text-ink-2 hover:bg-subtle",
  subtle: "bg-brand-soft text-brand-ink hover:bg-[#dbe9f8]",
  danger: "bg-bad text-white hover:bg-[#a51f25] shadow-sm",
};
const sizes: Record<Size, string> = { sm: "h-8 px-3 text-[13px]", md: "h-10 px-4 text-sm" };

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: React.ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, icon, className = "", children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} aria-busy={loading || undefined} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export function ButtonLink({ href, variant = "secondary", size = "md", icon, children, className = "" }: {
  href: string; variant?: Variant; size?: Size; icon?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <Link href={href} className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}>
      {icon}
      {children}
    </Link>
  );
}
