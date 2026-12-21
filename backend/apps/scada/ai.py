"""AI tahlil moduli: nosozlikni oldindan aniqlash va ishlab chiqarish prognozi.

Usul ochiq va tekshiriladigan: 5 daqiqalik o'rtachalar ustida chiziqli regressiya
(trend va chegaraga yetish vaqti), z-ball (anomaliya) va qoidalar asosida
ehtimoliy sabab. Real stansiya ma'lumoti to'plangach, model shu interfeys
ortida ML modelga almashtiriladi — API o'zgarmaydi.
"""
from __future__ import annotations

import math
from datetime import timedelta

from django.db.models import Avg
from django.utils import timezone

from .models import Measurement, Parameter, Unit
from .service import series

METHOD = "Statistik trend modeli: chiziqli regressiya + z-ball + diagnostika qoidalari"


def _regression(points: list[tuple[float, float]]):
    n = len(points)
    if n < 6:
        return None
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    mx, my = sum(xs) / n, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    if sxx == 0:
        return None
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    slope = sxy / sxx
    intercept = my - slope * mx
    ss_tot = sum((y - my) ** 2 for y in ys)
    ss_res = sum((y - (slope * x + intercept)) ** 2 for x, y in zip(xs, ys))
    r2 = 1 - ss_res / ss_tot if ss_tot > 0 else 0.0
    std = math.sqrt(ss_tot / n) if n else 0.0
    return slope, intercept, r2, my, std


def trend(param: Parameter, hours: float = 6) -> dict:
    """Oxirgi `hours` soat bo'yicha trend: soatiga o'zgarish, chegaraga yetish vaqti, anomaliya."""
    end = timezone.now()
    start = end - timedelta(hours=hours)
    pts = series(param, start, end, points=int(hours * 12))
    data = [((timezone.datetime.fromisoformat(p["t"]) - start).total_seconds() / 3600, p["avg"]) for p in pts]
    result = {"parameter": param.code, "name": param.name, "uom": param.uom, "current": param.last_value,
              "slope_per_hour": None, "eta_warning_hours": None, "eta_alarm_hours": None, "r2": None,
              "zscore": None, "direction": "stable"}
    reg = _regression(data)
    if reg is None or param.last_value is None:
        return result
    slope, _intercept, r2, mean, std = reg
    current = param.last_value
    result.update({"slope_per_hour": round(slope, 4), "r2": round(r2, 3),
                   "zscore": round((current - mean) / std, 2) if std > 0 else 0.0})
    meaningful = abs(slope) * 24 > 0.01 * max(abs(mean), 1) and r2 > 0.3
    if meaningful:
        result["direction"] = "rising" if slope > 0 else "falling"
    if slope > 0 and meaningful:
        if param.warn_high is not None and current < param.warn_high:
            result["eta_warning_hours"] = round((param.warn_high - current) / slope, 1)
        if param.alarm_high is not None and current < param.alarm_high:
            result["eta_alarm_hours"] = round((param.alarm_high - current) / slope, 1)
        elif param.alarm_high is not None:
            result["eta_alarm_hours"] = 0.0
    return result


def _risk(t: dict, param: Parameter) -> str:
    cur = t["current"]
    if cur is None:
        return "unknown"
    if param.alarm_high is not None and cur >= param.alarm_high:
        return "high"
    eta = t["eta_alarm_hours"]
    if eta is not None and eta <= 48:
        return "high"
    eta_w = t["eta_warning_hours"]
    if (param.warn_high is not None and cur >= param.warn_high) or (eta is not None and eta <= 168) \
            or (eta_w is not None and eta_w <= 72):
        return "medium"
    return "low"


CAUSES = {
    "bearing": ("Podshipnik eskirishi yoki moylash yetishmovchiligi",
                "Tebranish va podshipnik harorati birga o'smoqda."),
    "imbalance": ("Rotor muvozanati buzilishi yoki markazlash (sentrovka) xatosi",
                  "Tebranish o'smoqda, podshipnik harorati barqaror."),
    "cooling": ("Moy sovutish tizimi samaradorligi pasaygan",
                "Podshipnik va moy harorati o'smoqda, tebranish barqaror."),
}
RECOMMEND = {
    "high": "48 soat ichida ko'rikdan o'tkazish tavsiya etiladi.",
    "medium": "Keyingi rejali ko'rikda tekshirish va kuzatishni kuchaytirish tavsiya etiladi.",
    "low": "Parametrlar me'yorda. Kuzatish davom etadi.",
    "unknown": "Xulosa uchun ma'lumot yetarli emas.",
}
CAUSE_PART = {"bearing": "Podshipnik", "imbalance": None, "cooling": "Moy filtri"}


def _combine(long_t: dict, short_t: dict) -> dict:
    """Uzoq (prognoz) va qisqa (o'tkir nosozlik) oynalardan eng xavflisini tanlaydi."""
    def eta(t):
        return t["eta_alarm_hours"] if t["eta_alarm_hours"] is not None else float("inf")

    # Qisqa oyna faqat o'tkir holatda hisobga olinadi (yaqin 12 soatda avariya chegarasi yoki keskin sakrash),
    # aks holda sutkalik yuklama tebranishi noto'g'ri prognoz beradi.
    acute = eta(short_t) <= 12 or (short_t["zscore"] or 0) > 3
    best = short_t if acute and eta(short_t) < eta(long_t) else long_t
    out = dict(best)
    out["window"] = "short" if best is short_t else "long"
    if acute and short_t["direction"] == "rising":
        out["direction"] = "rising"
    return out


def diagnose_unit(unit: Unit, long_hours: float = 72, short_hours: float = 1) -> dict:
    params = {p.code: p for p in Parameter.objects.filter(unit=unit, code__in=["vibration", "bearing_temp", "oil_temp"])}
    trends = {code: _combine(trend(p, long_hours), trend(p, short_hours)) for code, p in params.items()}
    risks = {code: _risk(trends[code], params[code]) for code in trends}
    order = {"unknown": -1, "low": 0, "medium": 1, "high": 2}
    overall = max(risks.values(), key=lambda r: order[r]) if risks else "unknown"

    def rising(code):
        t = trends.get(code)
        elevated = code in params and params[code].last_state in ("warning", "alarm")
        return bool(t and (t["direction"] == "rising" or (t["zscore"] or 0) > 3 or elevated))

    cause_key = None
    if overall in ("high", "medium"):
        if rising("vibration") and rising("bearing_temp"):
            cause_key = "bearing"
        elif rising("vibration") or risks.get("vibration") in ("high", "medium"):
            cause_key = "imbalance"
        elif rising("bearing_temp") or rising("oil_temp"):
            cause_key = "cooling"
    r2s = [t["r2"] for t in trends.values() if t["r2"] is not None]
    confidence = round(min(0.95, max(r2s)), 2) if r2s else None
    return {
        "unit": unit.code,
        "risk": overall,
        "probable_cause": CAUSES[cause_key][0] if cause_key else None,
        "evidence": CAUSES[cause_key][1] if cause_key else None,
        "cause_key": cause_key,
        "suggested_part": CAUSE_PART.get(cause_key) if cause_key else None,
        "recommendation": RECOMMEND[overall],
        "inspect_within_hours": 48 if overall == "high" else None,
        "confidence": confidence,
        "trends": list(trends.values()),
        "window_hours": {"long": long_hours, "short": short_hours},
        "method": METHOD,
        "generated_at": timezone.now().isoformat(),
    }


def _out_of_service(unit: Unit) -> bool:
    from apps.maintenance.models import WorkOrder

    return WorkOrder.objects.filter(equipment__scada_unit=unit, status="in_progress",
                                    downtime_start__isnull=False, downtime_end__isnull=True).exists()


def forecast_tomorrow(days: int = 7) -> dict:
    """Ertangi ishlab chiqarish prognozi: oxirgi N kunning soatlik profili bo'yicha (mavsumiy o'rtacha)."""
    now = timezone.localtime()
    tomorrow = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    start = tomorrow - timedelta(days=days + 1)
    hourly = [0.0] * 24
    spread = [0.0] * 24
    units_out = []
    for unit in Unit.objects.all():
        param = Parameter.objects.filter(unit=unit, code="power_mw").first()
        if not param:
            continue
        per_hour: dict[int, list[float]] = {h: [] for h in range(24)}
        rows = (Measurement.objects.filter(parameter=param, ts__gte=start, ts__lt=tomorrow)
                .values_list("ts", "value"))
        day_hour: dict[tuple, list[float]] = {}
        for ts, v in rows:
            lt = timezone.localtime(ts)
            day_hour.setdefault((lt.date(), lt.hour), []).append(v)
        for (d, h), vals in day_hour.items():
            per_hour[h].append(sum(vals) / len(vals))
        unit_total = 0.0
        unavailable = _out_of_service(unit)
        for h in range(24):
            vals = per_hour[h]
            if not vals:
                continue
            mean = sum(vals) / len(vals)
            sd = math.sqrt(sum((x - mean) ** 2 for x in vals) / len(vals))
            if unavailable:
                mean = 0.0
            hourly[h] += mean
            spread[h] += sd
            unit_total += mean
        units_out.append({"unit": unit.code, "mwh": round(unit_total, 1), "excluded": unavailable})
    total = sum(hourly)
    return {
        "date": tomorrow.date().isoformat(),
        "total_mwh": round(total, 1),
        "band_mwh": round(sum(spread), 1),
        "hourly": [{"hour": h, "mw": round(hourly[h], 2), "spread": round(spread[h], 2)} for h in range(24)],
        "units": units_out,
        "method": f"Oxirgi {days} kunning soatlik o'rtacha profili (mavsumiy o'rtacha). Avariya ta'mirida turgan agregat hisobga olinmaydi.",
    }


def recent_average(param: Parameter, hours: float) -> float | None:
    since = timezone.now() - timedelta(hours=hours)
    return Measurement.objects.filter(parameter=param, ts__gte=since).aggregate(v=Avg("value"))["v"]
