"""Gidroagregat va suv rejimining sodda, deterministik modeli (simulyator uchun).

Bir xil vaqt uchun bir xil qiymat qaytaradi (psevdo-shovqin vaqtdan xeshlanadi), shuning
uchun tarixiy ma'lumot, jonli oqim va hisoblagich profili bir-biriga mos keladi.
"""
from __future__ import annotations

import hashlib
import math
from datetime import datetime

from django.utils import timezone

UNITS = {
    "GA-1": {"rated": 40.0, "share": 1.00, "vib": 2.1, "btemp": 57.0},
    "GA-2": {"rated": 40.0, "share": 0.97, "vib": 2.3, "btemp": 58.5},
    "GA-3": {"rated": 40.0, "share": 0.93, "vib": 1.9, "btemp": 56.0},
}
NOMINAL_RPM = 187.5
NOMINAL_KV = 10.5


def noise(key: str, t: datetime, scale: float = 1.0) -> float:
    """[-scale, scale] oralig'idagi deterministik psevdo-tasodifiy son."""
    bucket = int(t.timestamp() // 5)
    h = hashlib.blake2s(f"{key}:{bucket}".encode(), digest_size=4).digest()
    return (int.from_bytes(h, "big") / 0xFFFFFFFF * 2 - 1) * scale


def load_factor(t: datetime) -> float:
    lt = timezone.localtime(t)
    h = lt.hour + lt.minute / 60
    evening = math.exp(-((h - 19.5) ** 2) / 6)
    morning = math.exp(-((h - 9) ** 2) / 8)
    night_dip = math.exp(-((h - 3.5) ** 2) / 5)
    return max(0.35, min(0.98, 0.70 + 0.20 * evening + 0.08 * morning - 0.22 * night_dip))


def unit_values(code: str, t: datetime, *, running: bool = True, fault: tuple[str, float] | None = None,
                drift_days: float = 0.0) -> dict[str, float]:
    """fault: (turi, boshlanganidan beri daqiqalar). drift_days: GA-2 uchun sekin tebranish trendi (AI demo)."""
    cfg = UNITS[code]
    if not running:
        return {"power_mw": 0.0, "voltage_kv": 0.0, "current_a": 0.0, "speed_rpm": 0.0,
                "vibration": round(0.2 + abs(noise(code + "v", t, 0.05)), 2),
                "bearing_temp": round(32 + noise(code + "b", t, 0.3), 1),
                "oil_temp": round(28 + noise(code + "o", t, 0.3), 1)}
    lf = load_factor(t)
    power = cfg["rated"] * lf * cfg["share"] + noise(code + "p", t, 0.25)
    voltage = NOMINAL_KV + noise(code + "u", t, 0.06)
    current = power * 1000 / (math.sqrt(3) * voltage * 0.9)
    speed = NOMINAL_RPM + noise(code + "n", t, 0.25)
    vib = cfg["vib"] + 0.6 * lf + noise(code + "v", t, 0.12) + drift_days * 0.45
    btemp = cfg["btemp"] + 6 * lf + noise(code + "b", t, 0.3) + drift_days * 1.1
    otemp = 42 + 5 * lf + noise(code + "o", t, 0.3)
    if fault:
        kind, minutes = fault
        m = max(0.0, minutes)
        if kind == "bearing":
            vib += min(9.0, 0.85 * m)
            btemp += min(30.0, 2.6 * m)
        elif kind == "imbalance":
            vib += min(9.0, 0.9 * m)
        elif kind == "cooling":
            btemp += min(30.0, 2.4 * m)
            otemp += min(25.0, 2.2 * m)
    return {"power_mw": round(max(0.0, power), 2), "voltage_kv": round(voltage, 3), "current_a": round(current, 0),
            "speed_rpm": round(speed, 1), "vibration": round(vib, 2), "bearing_temp": round(btemp, 1),
            "oil_temp": round(otemp, 1)}


def station_values(t: datetime, total_power: float) -> dict[str, float]:
    lt = timezone.localtime(t)
    upper = 112.4 + 0.6 * math.sin(lt.timetuple().tm_yday / 365 * 2 * math.pi) + noise("ub", t, 0.02)
    flow = total_power * 1000 / (9.81 * 0.91 * 58) + 12 + noise("q", t, 1.5)
    lower = 52.6 + flow / 400 + noise("lb", t, 0.02)
    return {"upper_level": round(upper, 2), "lower_level": round(lower, 2), "flow": round(flow, 1),
            "head": round(upper - lower, 2)}
