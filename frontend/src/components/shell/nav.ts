import {
  Activity, BadgeCheck, Bell, Boxes, CalendarClock, ClipboardList, DoorOpen, FileClock, Gauge, LayoutDashboard,
  ScrollText, Settings, ShieldCheck, Users, Wrench, Zap,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; module?: string; roles?: string[] };
export type NavGroup = { label?: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { items: [
    { href: "/", label: "Umumiy ko'rinish", icon: LayoutDashboard },
    { href: "/alerts", label: "Ogohlantirishlar", icon: Bell },
    { href: "/my-work", label: "Mening ishlarim", icon: ClipboardList, roles: ["technician"] },
  ] },
  { label: "Texnologik qism", items: [
    { href: "/scada", label: "SCADA · Monitoring", icon: Activity, module: "scada" },
    { href: "/energy", label: "ASKUYE · Energiya hisobi", icon: Zap, module: "energy" },
  ] },
  { label: "Ta'mir", items: [
    { href: "/maintenance", label: "EAM · Ta'mir va ombor", icon: Wrench, module: "maintenance" },
  ] },
  { label: "Xodimlar va hudud", items: [
    { href: "/hr", label: "HRM · Kadrlar", icon: Users, module: "hr" },
    { href: "/access", label: "SKUD · Kirish nazorati", icon: DoorOpen, module: "access" },
  ] },
  { label: "Boshqaruv", items: [
    { href: "/audit", label: "Audit jurnali", icon: ScrollText, module: "audit" },
    { href: "/admin/users", label: "Foydalanuvchilar", icon: ShieldCheck, module: "users" },
    { href: "/settings", label: "Xavfsizlik sozlamalari", icon: Settings },
  ] },
];

export const ICONS = { Gauge, Boxes, CalendarClock, BadgeCheck, FileClock };
