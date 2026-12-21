"use client";

import { useId } from "react";

const control =
  "w-full h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-faint transition-colors focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15 disabled:bg-subtle disabled:text-muted aria-[invalid=true]:border-bad";

export function Field({ label, error, hint, children, required, className = "" }: {
  label: string; error?: string; hint?: string; children: (id: string, describedBy?: string) => React.ReactNode;
  required?: boolean; className?: string;
}) {
  const id = useId();
  const descId = error || hint ? `${id}-desc` : undefined;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink-2">
        {label}{required && <span className="text-bad ml-0.5" aria-hidden>*</span>}
      </label>
      {children(id, descId)}
      {error ? <p id={descId} className="text-[12.5px] text-bad">{error}</p>
        : hint ? <p id={descId} className="text-[12.5px] text-muted">{hint}</p> : null}
    </div>
  );
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string };

export function Input({ label, error, hint, className, required, ...rest }: InputProps) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id, d) => <input id={id} aria-describedby={d} aria-invalid={!!error} required={required} className={control} {...rest} />}
    </Field>
  );
}

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string; error?: string; hint?: string; options: { value: string | number; label: string }[]; placeholder?: string;
};

export function Select({ label, error, hint, options, placeholder, className, required, ...rest }: SelectProps) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id, d) => (
        <select id={id} aria-describedby={d} aria-invalid={!!error} required={required} className={`${control} pr-8`} {...rest}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string; hint?: string };

export function Textarea({ label, error, hint, className, required, ...rest }: TextareaProps) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id, d) => <textarea id={id} aria-describedby={d} aria-invalid={!!error} required={required}
        className={`${control} h-auto min-h-[88px] py-2.5 leading-5`} {...rest} />}
    </Field>
  );
}

export function Checkbox({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 rounded border-line-strong accent-[var(--color-brand)] cursor-pointer" />
      <label htmlFor={id} className="text-sm text-ink-2 cursor-pointer">
        {label}
        {hint && <span className="block text-[12.5px] text-muted">{hint}</span>}
      </label>
    </div>
  );
}

/** Segmentlangan tanlagich (davr, ko'rinish va h.k.). */
export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-[10px] bg-subtle p-0.5 border border-line">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`h-8 px-3 rounded-[8px] text-[13px] font-medium transition-colors cursor-pointer ${value === o.value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-[13px] text-bad">{message}</p>;
}
