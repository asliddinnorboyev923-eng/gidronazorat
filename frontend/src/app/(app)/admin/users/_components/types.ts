export type Level = "none" | "read" | "write";

export type UserRow = {
  id: number;
  username: string;
  full_name: string;
  role: string;
  role_label: string;
  phone: string;
  is_active: boolean;
  totp_enabled: boolean;
  is_locked: boolean;
  last_login: string | null;
  must_change_password: boolean;
};

export type Roles = {
  roles: { code: string; label: string }[];
  modules: Record<string, string>;
  matrix: Record<string, Record<string, Level>>;
};

export type Recipient = {
  id: number;
  name: string;
  channel: "telegram" | "sms";
  masked_address: string;
  modules: string[];
  min_severity: string;
  active: boolean;
};

export const ALERT_MODULES = ["scada", "energy", "maintenance", "hr", "access"];
