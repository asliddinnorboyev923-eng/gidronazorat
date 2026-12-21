const nf = (d: number) => new Intl.NumberFormat("ru-RU", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Sonlarni bo'shliq bilan guruhlab chiqaradi: 12 345,6 */
export function num(v: number | string | null | undefined, digits = 1): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  if (!Number.isFinite(n)) return "—";
  return nf(digits).format(n);
}

export function money(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return `${num(v, 0)} so'm`;
}

const TZ = "Asia/Tashkent";

export function dt(v: string | null | undefined, opts: { seconds?: boolean; date?: boolean } = {}): string {
  if (!v) return "—";
  const d = new Date(v);
  const date = d.toLocaleDateString("ru-RU", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
  const time = d.toLocaleTimeString("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit",
    second: opts.seconds ? "2-digit" : undefined });
  return opts.date === false ? time : `${date} ${time}`;
}

export function dateOnly(v: string | null | undefined): string {
  if (!v) return "—";
  const d = v.length === 10 ? new Date(`${v}T00:00:00`) : new Date(v);
  return d.toLocaleDateString("ru-RU", { timeZone: v.length === 10 ? undefined : TZ, day: "2-digit", month: "2-digit", year: "numeric" });
}

export function timeOnly(v: string | null | undefined, seconds = false) {
  return dt(v, { date: false, seconds });
}

export function ago(v: string | null | undefined): string {
  if (!v) return "—";
  const s = Math.max(0, (Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)} s oldin`;
  if (s < 3600) return `${Math.floor(s / 60)} daq oldin`;
  if (s < 86400) return `${Math.floor(s / 3600)} soat oldin`;
  return `${Math.floor(s / 86400)} kun oldin`;
}

export function duration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "—";
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} daq ${seconds % 60} s`;
  return `${Math.floor(m / 60)} soat ${m % 60} daq`;
}

/** Toshkent vaqti bo'yicha YYYY-MM-DD */
export function todayISO(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toLocaleDateString("sv-SE", { timeZone: TZ });
}

export function monthISO(offset = 0): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return d.toLocaleDateString("sv-SE", { timeZone: TZ }).slice(0, 7);
}

/** <input type="datetime-local"> qiymatidan ISO (Toshkent +05:00) */
export function localInputToISO(v: string): string {
  return v ? `${v}:00+05:00` : "";
}

export function isoToLocalInput(v: string | Date): string {
  const d = typeof v === "string" ? new Date(v) : v;
  const s = d.toLocaleString("sv-SE", { timeZone: TZ });
  return s.slice(0, 16).replace(" ", "T");
}

/** Katta summalar uchun qisqa yozuv: 18,17 mlrd so'm, 608,7 mln so'm */
export function moneyShort(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1e9) return `${num(n / 1e9, 2)} mlrd so'm`;
  if (Math.abs(n) >= 1e6) return `${num(n / 1e6, 1)} mln so'm`;
  return money(n);
}
