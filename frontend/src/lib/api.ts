/**
 * API mijozi: sessiya cookie (httpOnly) + CSRF token sarlavhasi. Barcha so'rovlar bir xil manbaga (/api).
 */
export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, data: Record<string, unknown>) {
    super(extractMessage(data) || `Xato (${status})`);
    this.status = status;
    this.data = data;
  }
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(this.data || {})) {
      if (k === "detail") continue;
      out[k] = Array.isArray(v) ? String(v[0]) : typeof v === "string" ? v : JSON.stringify(v);
    }
    return out;
  }
}

function extractMessage(data: unknown): string {
  if (!data) return "";
  if (typeof data === "string") return data;
  if (Array.isArray(data)) return String(data[0] ?? "");
  const d = data as Record<string, unknown>;
  if (typeof d.detail === "string") return d.detail;
  if (Array.isArray(d.non_field_errors)) return String(d.non_field_errors[0]);
  const first = Object.entries(d)[0];
  if (first) {
    const v = first[1];
    return Array.isArray(v) ? String(v[0]) : typeof v === "string" ? v : "";
  }
  return "";
}

function csrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|; )gn_csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

let csrfPromise: Promise<void> | null = null;
export async function ensureCsrf() {
  if (csrfToken()) return;
  csrfPromise ??= fetch("/api/auth/csrf", { credentials: "same-origin" }).then(() => undefined);
  await csrfPromise;
  csrfPromise = null;
}

type Opts = { method?: string; body?: unknown; background?: boolean; signal?: AbortSignal };

export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = { Accept: "application/json" };
  let body: BodyInit | undefined;
  if (method !== "GET") {
    await ensureCsrf();
    headers["X-CSRFToken"] = csrfToken();
  }
  if (opts.body instanceof FormData) {
    body = opts.body;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  if (opts.background) headers["X-GN-Background"] = "1";
  const res = await fetch(`/api${path}`, { method, headers, body, credentials: "same-origin", signal: opts.signal });
  if (res.status === 401 || (res.status === 403 && path !== "/auth/me" && (await peekCode(res)) === "auth")) {
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    }
  }
  const text = await res.text();
  const data = text ? safeJson(text) : {};
  if (!res.ok) {
    if (res.status === 403 && (data as { code?: string }).code === "password_change_required" && typeof window !== "undefined"
      && !window.location.pathname.startsWith("/settings")) {
      window.location.href = "/settings?force=1";
    }
    throw new ApiError(res.status, data as Record<string, unknown>);
  }
  return data as T;
}

async function peekCode(res: Response): Promise<string> {
  try {
    const d = await res.clone().json();
    return d?.detail === "Tizimga kirish talab qilinadi." ? "auth" : "";
  } catch {
    return "";
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { detail: text.slice(0, 200) };
  }
}

/** SWR fetcher: jonli yangilanishlar sessiya faolligini uzaytirmaydi. */
export const fetcher = <T,>(path: string) => api<T>(path, { background: true });

/** Fayl yuklab olish (CSV va h.k.) — xato bo'lsa xabarni qaytaradi. */
export async function download(path: string, fallbackName: string) {
  const res = await fetch(`/api${path}`, { credentials: "same-origin" });
  if (!res.ok) {
    const t = await res.text();
    throw new ApiError(res.status, safeJson(t) as Record<string, unknown>);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const m = cd.match(/filename="([^"]+)"/);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = m ? m[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export type Paged<T> = { count: number; next: string | null; previous: string | null; results: T[] };

export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : "";
}
