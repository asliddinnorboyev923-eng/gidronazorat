export type Delivery = {
  channel: string;
  recipient_name: string;
  address_masked: string;
  status: "sent" | "failed" | "skipped" | string;
  detail: string;
  created_at: string;
};

export type Alert = {
  id: number;
  created_at: string;
  last_seen_at: string;
  module: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  status: "active" | "cleared" | string;
  cleared_at: string | null;
  occurrences: number;
  acknowledged: boolean;
  ack_by_name: string | null;
  ack_at: string | null;
  ack_comment: string;
  data: Record<string, unknown> & { unit_id?: number | null; work_order_id?: number; work_order_number?: string };
  simulated: boolean;
  deliveries: Delivery[];
  response_seconds: number | null;
  can_ack: boolean;
};

export const DELIVERY_STATUS: Record<string, { label: string; tone: "ok" | "bad" | "idle" }> = {
  sent: { label: "Yuborildi", tone: "ok" },
  failed: { label: "Xato", tone: "bad" },
  skipped: { label: "Sozlanmagan", tone: "idle" },
};

export const CHANNEL_LABEL: Record<string, string> = { telegram: "Telegram", sms: "SMS" };
