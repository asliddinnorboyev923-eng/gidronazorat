"""Yagona rolga asoslangan ruxsatlar tizimi (RBAC).

Har bir rol uchun har bir modulga ruxsat darajasi: NONE, READ yoki WRITE.
Matritsa kodda saqlanadi — u o'zgarishi kod ko'rigidan (code review) o'tadi va
audit qilinadi. Obyekt darajasidagi cheklovlar (masalan, ta'mirchi faqat
o'ziga biriktirilgan naryadni o'zgartiradi) tegishli view'larda tekshiriladi.
"""
from __future__ import annotations

NONE, READ, WRITE = 0, 1, 2

MODULES = {
    "scada": "SCADA / ASUTP",
    "energy": "EMS / ASKUYE",
    "maintenance": "EAM / CMMS",
    "hr": "HRM",
    "access": "ACS / SKUD",
    "audit": "Audit jurnali",
    "users": "Foydalanuvchilar",
}

ROLES = {
    "admin": "Tizim administratori",
    "management": "Rahbariyat",
    "shift_lead": "Smena boshlig'i",
    "dispatcher": "Dispetcher",
    "energy": "Energetik (ASKUYE)",
    "maint_manager": "Ta'mir xizmati rahbari",
    "technician": "Ta'mirchi",
    "hr": "Kadrlar bo'limi",
    "security": "Qo'riqlash xizmati",
}

_ = NONE
R = READ
W = WRITE

#                  scada energy maint hr  access audit users
_MATRIX = {
    "admin":         (W,    W,     W,    W,  W,     R,    W),
    "management":    (R,    R,     R,    R,  R,     R,    _),
    "shift_lead":    (W,    R,     W,    R,  R,     _,    _),
    "dispatcher":    (W,    R,     W,    R,  R,     _,    _),
    "energy":        (R,    W,     R,    _,  _,     _,    _),
    "maint_manager": (R,    R,     W,    R,  R,     _,    _),
    "technician":    (R,    _,     W,    _,  _,     _,    _),
    "hr":            (_,    _,     _,    W,  R,     _,    _),
    "security":      (R,    _,     _,    R,  W,     _,    _),
}

_MODULE_ORDER = ("scada", "energy", "maintenance", "hr", "access", "audit", "users")

ROLE_MATRIX: dict[str, dict[str, int]] = {
    role: dict(zip(_MODULE_ORDER, levels)) for role, levels in _MATRIX.items()
}

# Naryadlarni boshqarish (yopish, bekor qilish, tayinlash) — faqat rahbarlar.
MAINTENANCE_MANAGERS = {"admin", "maint_manager", "shift_lead"}
# Tabelni tasdiqlash — kadrlar bo'limi va administrator.
TIMESHEET_APPROVERS = {"admin", "hr"}


def level(user, module: str) -> int:
    if not user or not user.is_authenticated or not user.is_active:
        return NONE
    return ROLE_MATRIX.get(getattr(user, "role", ""), {}).get(module, NONE)


def can_read(user, module: str) -> bool:
    return level(user, module) >= READ


def can_write(user, module: str) -> bool:
    return level(user, module) >= WRITE


def permissions_for(user) -> dict[str, str]:
    names = {NONE: "none", READ: "read", WRITE: "write"}
    return {m: names[level(user, m)] for m in MODULES}


def readable_modules(user) -> list[str]:
    return [m for m in MODULES if can_read(user, m)]
