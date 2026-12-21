import type { Tone } from "@/lib/labels";

export type Qualification = {
  id: number; employee: number; employee_name: string; kind: string; kind_label: string; number: string;
  issued_on: string; expires_on: string; status: "valid" | "expiring" | "expired";
};

export type Employee = {
  id: number; personnel_no: string; full_name: string; department: number; department_name: string; position: string;
  category: string; category_label: string; phone?: string; hire_date: string; status: string; status_label: string;
  electrical_safety_group: string; hourly_rate?: string; user: number | null; username: string | null;
  qualifications: Qualification[];
};

export type Department = { id: number; name: string };

export type HRSummary = {
  employees_active: number; on_leave: number; on_shift_now: number; qualifications_expiring: number;
  qualifications_expired: number; timesheet_drafts: number; open_vacancies: number;
};

export type Shift = { id: number; code: string; name: string; start_time: string; hours: number };

export type Assignment = {
  id: number; employee: number; employee_name: string; employee_category: string; date: string; shift: number;
  shift_code: string; replaced_employee: number | null; replaced_employee_name: string | null; note: string;
};

export type OnShift = { date: string; shift: string; employees: { id: number; full_name: string; position: string; category: string }[] };

export type TimesheetEntry = {
  id: number; employee: number; employee_name: string; personnel_no: string; date: string; first_in: string | null;
  last_out: string | null; worked_hours: number; night_hours: number; holiday_hours: number; overtime_hours: number;
  late_minutes: number; absent: boolean; open_session: boolean; status: "draft" | "approved";
  approved_by_name: string | null; approved_at: string | null; note: string;
};

export type Discipline = {
  id: number; employee: number; employee_name: string; date: string; kind: string; kind_label: string;
  description: string; measure: string; measure_label: string; auto: boolean; created_at: string;
};

export type Vacancy = {
  id: number; title: string; department: number; department_name: string; category: string; opened_on: string;
  is_open: boolean; requirements: string; candidates_count: number;
};

export type Candidate = {
  id: number; vacancy: number; vacancy_title: string; full_name: string; phone: string; stage: string;
  stage_label: string; notes: string; employee: number | null; created_at: string;
};

export type HROrder = {
  id: number; number: string; kind: string; kind_label: string; employee: number; employee_name: string; date: string;
  text: string; created_at: string;
};

export const EMP_STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Ishlamoqda", tone: "ok" },
  leave: { label: "Ta'tilda", tone: "brand" },
  dismissed: { label: "Ishdan bo'shagan", tone: "idle" },
};

export const SAFETY_GROUPS = ["I", "II", "III", "IV", "V"];

export const ORDER_KINDS: Record<string, string> = {
  transfer: "O'tkazish",
  leave: "Ta'til",
  discipline: "Intizomiy chora",
  dismissal: "Ishdan bo'shatish",
};

export const DISCIPLINE_KINDS: Record<string, string> = {
  lateness: "Kechikish",
  absence: "Ishga kelmaslik",
  violation: "Qoidabuzarlik",
};

export const MEASURES: Record<string, { label: string; tone: Tone }> = {
  none: { label: "Chora ko'rilmagan", tone: "neutral" },
  remark: { label: "Tanbeh", tone: "warn" },
  reprimand: { label: "Hayfsan", tone: "bad" },
};

export const STAGES: { value: string; label: string; tone: Tone }[] = [
  { value: "applied", label: "Ariza", tone: "neutral" },
  { value: "interview", label: "Suhbat", tone: "brand" },
  { value: "offer", label: "Taklif", tone: "warn" },
  { value: "hired", label: "Qabul qilindi", tone: "ok" },
  { value: "rejected", label: "Rad etildi", tone: "idle" },
];

/** Sanagacha qolgan kunlar (manfiy — o'tib ketgan). */
export function daysLeft(dateISO: string): number {
  const today = new Date(`${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tashkent" })}T00:00:00Z`);
  const d = new Date(`${dateISO}T00:00:00Z`);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

export function daysLeftLabel(dateISO: string): string {
  const n = daysLeft(dateISO);
  if (n < 0) return `${-n} kun o'tdi`;
  if (n === 0) return "bugun tugaydi";
  return `${n} kun qoldi`;
}

/** YYYY-MM-DD ga kun qo'shish (UTC asosida, vaqt mintaqasidan mustaqil). */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function mondayOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  return addDays(iso, -wd);
}

export const options = (rec: Record<string, string>) => Object.entries(rec).map(([value, label]) => ({ value, label }));
