export type Tone = "ok" | "warn" | "bad" | "idle" | "brand" | "neutral";

export const UNIT_STATE: Record<string, { label: string; tone: Tone }> = {
  running: { label: "Ishlayapti", tone: "ok" },
  warning: { label: "Ogohlantirish", tone: "warn" },
  alarm: { label: "Avariya", tone: "bad" },
  stopped: { label: "To'xtagan", tone: "idle" },
  no_data: { label: "Ma'lumot yo'q", tone: "idle" },
};

export const PARAM_STATE: Record<string, Tone> = { normal: "neutral", warning: "warn", alarm: "bad", no_data: "idle" };

export const SEVERITY: Record<string, { label: string; tone: Tone }> = {
  critical: { label: "Avariya", tone: "bad" },
  warning: { label: "Ogohlantirish", tone: "warn" },
  info: { label: "Ma'lumot", tone: "brand" },
};

export const MODULE_LABEL: Record<string, string> = {
  scada: "SCADA", energy: "ASKUYE", maintenance: "EAM", hr: "HRM", access: "SKUD", audit: "Audit", users: "Foydalanuvchilar",
};

export const RISK: Record<string, { label: string; tone: Tone }> = {
  high: { label: "Yuqori xavf", tone: "bad" },
  medium: { label: "O'rta xavf", tone: "warn" },
  low: { label: "Past xavf", tone: "ok" },
  unknown: { label: "Ma'lumot yetarli emas", tone: "idle" },
};

export const WO_STATUS: Record<string, Tone> = {
  open: "brand", assigned: "brand", in_progress: "warn", done: "ok", closed: "neutral", cancelled: "idle",
};

export const PPR_STATUS: Record<string, { label: string; tone: Tone }> = {
  ok: { label: "Rejada", tone: "ok" },
  due_soon: { label: "Yaqinlashmoqda", tone: "warn" },
  overdue: { label: "Muddati o'tgan", tone: "bad" },
};

export const QUAL_STATUS: Record<string, { label: string; tone: Tone }> = {
  valid: { label: "Amalda", tone: "ok" },
  expiring: { label: "Tugayapti", tone: "warn" },
  expired: { label: "Muddati o'tgan", tone: "bad" },
};

export const QUALIFICATIONS: Record<string, string> = {
  electrical_safety: "Elektr xavfsizligi",
  hydro_unit_repair: "Gidroagregat ta'miri",
  relay_protection: "Rele himoyasi va avtomatika",
  height_work: "Balandlikda ishlash",
  crane: "Yuk ko'tarish mexanizmlari",
  fire_safety: "Yong'in xavfsizligi",
};

export const CATEGORIES: Record<string, string> = {
  operations: "Ekspluatatsiya va dispetcherlik",
  maintenance: "Ta'mir xizmati",
  administration: "Ma'muriyat",
  security: "Qo'riqlash",
  management: "Rahbariyat",
};
