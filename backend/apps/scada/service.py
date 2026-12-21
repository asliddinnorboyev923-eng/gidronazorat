"""SCADA: o'lchovlarni qabul qilish, chegaralarni tekshirish, agregat holatini hisoblash.

Muhim: tizim faqat KUZATISH rejimida. Bu modulda uskunani boshqaruvchi
hech qanday funksiya yoki endpoint yo'q (taklif, 4.1-bo'lim).
"""
from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.alerts import service as alerts

from .models import Measurement, Parameter, Unit, UnitStateChange

STOPPED_POWER_MW = 0.5
STALE_SECONDS = 60
MAX_HOURS_GAP = timedelta(minutes=10)  # aloqa uzilgan davr ishlagan soatga qo'shilmaydi
ALARM_RANK = {"normal": 0, "no_data": 0, "warning": 1, "alarm": 2}


def evaluate(param: Parameter, value: float, unit_running: bool = True) -> tuple[str, str | None]:
    """Qiymatni chegaralar bilan solishtiradi. Qaytaradi: (holat, chegaraning nomi)."""
    if param.unit_id and not unit_running and not param.check_when_stopped:
        return "normal", None
    if param.alarm_high is not None and value >= param.alarm_high:
        return "alarm", "avariya yuqori chegarasi"
    if param.alarm_low is not None and value <= param.alarm_low:
        return "alarm", "avariya quyi chegarasi"
    if param.warn_high is not None and value >= param.warn_high:
        return "warning", "ogohlantirish yuqori chegarasi"
    if param.warn_low is not None and value <= param.warn_low:
        return "warning", "ogohlantirish quyi chegarasi"
    return "normal", None


def fmt(param: Parameter, value: float) -> str:
    return f"{value:.{param.decimals}f} {param.uom}"


def _limit_text(param: Parameter) -> str:
    parts = []
    if param.warn_high is not None:
        parts.append(f"ogohl. ≥ {param.warn_high}")
    if param.alarm_high is not None:
        parts.append(f"avariya ≥ {param.alarm_high}")
    if param.warn_low is not None:
        parts.append(f"ogohl. ≤ {param.warn_low}")
    if param.alarm_low is not None:
        parts.append(f"avariya ≤ {param.alarm_low}")
    return ", ".join(parts)


def _handle_alarm(param: Parameter, state: str, limit: str | None, value: float, ts, simulated: bool):
    key = f"scada:param:{param.id}"
    if state in ("normal", "no_data"):
        alerts.clear_alert(key)
        return
    owner = param.unit.code if param.unit else "GES"
    severity = "critical" if state == "alarm" else "warning"
    alert, notified = alerts.raise_alert(
        module="scada",
        category=f"param_{param.category}",
        title=f"{owner}: {param.name} — {fmt(param, value)}",
        message=f"Qiymat {limit}dan chiqdi ({_limit_text(param)}). Vaqt: {timezone.localtime(ts):%d.%m.%Y %H:%M:%S}.",
        severity=severity,
        dedup_key=key,
        data={"parameter_id": param.id, "unit_id": param.unit_id, "value": value, "param_code": param.code},
        simulated=simulated,
    )
    if severity == "critical" and param.unit_id and param.category in ("mechanical", "thermal"):
        from apps.integration.incident import on_critical_scada_alarm

        transaction.on_commit(lambda: on_critical_scada_alarm(alert.id))


def unit_state_from_params(unit: Unit, params: list[Parameter]) -> str:
    values = {p.code: p.last_value for p in params}
    power = values.get("power_mw")
    speed = values.get("speed_rpm")
    if power is None:
        return "no_data"
    if power < STOPPED_POWER_MW and (speed is None or speed < 5):
        return "stopped"
    worst = max((ALARM_RANK.get(p.last_state, 0) for p in params), default=0)
    return {0: "running", 1: "warning", 2: "alarm"}[worst]


@transaction.atomic
def ingest(ts, values: dict[str, float], unit: Unit | None = None, quality: str = "good") -> int:
    """Bitta agregat (yoki unit=None bo'lsa stansiya) uchun o'lchovlar to'plamini qabul qiladi.

    values: {parameter_code: qiymat}. Noma'lum kodlar e'tiborsiz qoldiriladi.
    """
    simulated = quality == "simulated"
    params = {p.code: p for p in Parameter.objects.select_related("unit").filter(unit=unit)}
    rows = []
    running = True
    if unit is not None and "power_mw" in values:
        running = values["power_mw"] >= STOPPED_POWER_MW
    for code, raw in values.items():
        param = params.get(code)
        if param is None:
            continue
        try:
            value = float(raw)
        except (TypeError, ValueError):
            continue
        if value != value or value in (float("inf"), float("-inf")):  # NaN/inf
            continue
        rows.append(Measurement(parameter=param, ts=ts, value=value, quality=quality))
        state, limit = evaluate(param, value, running)
        param.last_value = value
        param.last_ts = ts
        param.last_state = state
        _handle_alarm(param, state, limit, value, ts, simulated)
    Measurement.objects.bulk_create(rows)
    Parameter.objects.bulk_update(params.values(), ["last_value", "last_ts", "last_state"])
    if unit is not None:
        _update_unit(unit, list(params.values()), ts)
    return len(rows)


def _update_unit(unit: Unit, params: list[Parameter], ts):
    new_state = unit_state_from_params(unit, params)
    if unit.last_data_at and unit.state not in ("stopped", "no_data"):
        delta = ts - unit.last_data_at
        if timedelta(0) < delta <= MAX_HOURS_GAP:
            unit.operating_hours += delta.total_seconds() / 3600
    if new_state != unit.state:
        UnitStateChange.objects.create(unit=unit, ts=ts, state=new_state)
        unit.state = new_state
        unit.state_since = ts
    unit.last_data_at = ts
    unit.save(update_fields=["state", "state_since", "last_data_at", "operating_hours"])
    from apps.maintenance.models import Equipment

    Equipment.objects.filter(scada_unit=unit).update(operating_hours=round(unit.operating_hours, 2))


def is_stale(ts) -> bool:
    return ts is None or (timezone.now() - ts).total_seconds() > STALE_SECONDS


def series(param: Parameter, start, end, points: int = 300) -> list[dict]:
    """Trend uchun: davrni `points` ta bo'lakka ajratib o'rtacha/min/maks qaytaradi."""
    from django.db import connection

    points = max(10, min(points, 1000))
    span = (end - start).total_seconds()
    bucket = max(5, int(span / points))
    if connection.vendor == "postgresql":
        with connection.cursor() as cur:
            cur.execute(
                """
                SELECT date_bin(make_interval(secs => %s), ts, %s) AS b, avg(value), min(value), max(value)
                FROM scada_measurement WHERE parameter_id = %s AND ts >= %s AND ts < %s
                GROUP BY b ORDER BY b
                """,
                [bucket, start, param.id, start, end],
            )
            return [{"t": b.isoformat(), "avg": a, "min": mn, "max": mx} for b, a, mn, mx in cur.fetchall()]
    buckets: dict[int, list[float]] = {}
    for ts, value in Measurement.objects.filter(parameter=param, ts__gte=start, ts__lt=end).values_list("ts", "value"):
        idx = int((ts - start).total_seconds() // bucket)
        buckets.setdefault(idx, []).append(value)
    out = []
    for idx in sorted(buckets):
        vals = buckets[idx]
        out.append({"t": (start + timedelta(seconds=idx * bucket)).isoformat(), "avg": sum(vals) / len(vals),
                    "min": min(vals), "max": max(vals)})
    return out


def energy_from_power(unit: Unit, start, end) -> float:
    """Quvvat o'lchovlarini integrallab MVt·soat hisoblaydi (trapetsiya usuli, uzilishlar hisobga olinmaydi)."""
    param = Parameter.objects.filter(unit=unit, code="power_mw").first()
    if not param:
        return 0.0
    total = 0.0
    prev = None
    for ts, value in Measurement.objects.filter(parameter=param, ts__gte=start, ts__lt=end).order_by("ts").values_list("ts", "value"):
        if prev is not None:
            dt = (ts - prev[0]).total_seconds()
            if 0 < dt <= MAX_HOURS_GAP.total_seconds():
                total += (value + prev[1]) / 2 * dt / 3600
        prev = (ts, value)
    return total


def average_power(unit: Unit, start, end) -> float:
    from django.db.models import Avg

    param = Parameter.objects.filter(unit=unit, code="power_mw").first()
    if not param:
        return 0.0
    v = Measurement.objects.filter(parameter=param, ts__gte=start, ts__lt=end).aggregate(v=Avg("value"))["v"]
    return float(v or 0.0)
