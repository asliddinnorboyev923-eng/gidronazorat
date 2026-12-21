import type { Tone } from "@/lib/labels";

export type Zone = {
  id: number; code: string; name: string; is_perimeter: boolean; hazardous: boolean; required_qualification: string;
  required_qualification_label: string; capacity: number | null; rules: string[];
};

export type Device = {
  id: number; code: string; name: string; zone: number; zone_name: string; kind: string; kind_label: string;
  key_prefix: string; active: boolean; last_seen: string | null; online: boolean;
};

export type Grant = {
  id: number; zone: number; zone_name: string; employee: number; employee_name: string; valid_from: string; valid_to: string;
  source: "manual" | "work_order"; work_order: number | null; work_order_number: string | null; reason: string; revoked: boolean;
  active: boolean;
};

export type Visitor = {
  id: number; number: string; full_name: string; organization: string; purpose: string; is_contractor: boolean; host: number;
  host_name: string; zones: number[]; zone_names: string[]; valid_from: string; valid_to: string; revoked: boolean;
  state: "active" | "upcoming" | "expired" | "revoked"; created_at: string;
};

export type VisitorCreated = Visitor & { qr_token: string; qr_svg: string; notice: string };

export type Credential = {
  id: number; kind: "card" | "qr" | "face"; hint: string; employee: number; employee_name: string | null; active: boolean;
  issued_at: string;
};

export type AccessEvent = {
  id: number; ts: string; zone: number; zone_name: string; device_code: string | null; direction: "in" | "out";
  person: { type: "employee" | "visitor"; id: number; name: string } | null; credential_hint: string; granted: boolean;
  reason: string; reason_text: string; simulated: boolean;
};

export type OnSitePerson = {
  type: "employee" | "visitor"; id: number; full_name: string; detail: string; department: string | null; entered_at: string;
  zone: string; zone_id: number; zone_hazardous: boolean;
};

export type OnSite = {
  total: number; employees: number; visitors: number; by_zone: Record<string, number>; people: OnSitePerson[];
  generated_at: string;
};

export type AccessSummary = {
  denied_24h: number; denied_hazardous_24h: number; events_24h: number; visitors_active: number; devices_offline: number;
};

export const DEVICE_KINDS: Record<string, string> = {
  turnstile: "Turniket", card: "Karta o'quvchi", qr: "QR terminal", face: "Face ID",
};

export const CREDENTIAL_KINDS: Record<string, string> = { card: "Karta", qr: "QR", face: "Face ID" };

export const VISITOR_STATE: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Amalda", tone: "ok" },
  upcoming: { label: "Kutilmoqda", tone: "brand" },
  expired: { label: "Muddati o'tgan", tone: "idle" },
  revoked: { label: "Bekor qilingan", tone: "bad" },
};
