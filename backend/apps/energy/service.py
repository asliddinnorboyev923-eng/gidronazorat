from __future__ import annotations

import hashlib
from datetime import datetime, timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.db.models.functions import TruncDay, TruncHour, TruncMonth, TruncYear
from django.utils import timezone

from apps.alerts import service as alerts

from . import gateway
from .models import DispatchExport, Meter, MeterReading, ProductionPlan, ReadingCorrection

INTERVAL = timedelta(minutes=30)


def align(dt: datetime) -> datetime:
    dt = dt.replace(second=0, microsecond=0)
    return dt - timedelta(minutes=dt.minute % 30)


def store_reading(meter: Meter, period_start, kwh: float, kvarh: float = 0, source: str = "auto") -> bool:
    """Interval yozuvini saqlaydi. Mavjud yozuv qayta yozilmaydi (o'zgartirish faqat tuzatish orqali)."""
    _, created = MeterReading.objects.get_or_create(
        meter=meter, period_start=period_start,
        defaults={"active_kwh": round(kwh, 3), "reactive_kvarh": round(kvarh, 3), "source": source},
    )
    if created and (meter.last_reading_at is None or period_start + INTERVAL > meter.last_reading_at):
        meter.last_reading_at = period_start + INTERVAL
        meter.save(update_fields=["last_reading_at"])
    return created


def gaps(meter: Meter, start, end) -> list[datetime]:
    start, end = align(start), align(end)
    have = set(MeterReading.objects.filter(meter=meter, period_start__gte=start, period_start__lt=end)
               .values_list("period_start", flat=True))
    out = []
    t = start
    while t < end:
        if t not in have:
            out.append(t)
        t += INTERVAL
    return out


def gap_ranges(meter: Meter, start, end) -> list[dict]:
    """Ketma-ket bo'shliqlarni oraliqlarga birlashtiradi."""
    ranges = []
    for t in gaps(meter, start, end):
        if ranges and ranges[-1]["to"] == t:
            ranges[-1]["to"] = t + INTERVAL
            ranges[-1]["intervals"] += 1
        else:
            ranges.append({"from": t, "to": t + INTERVAL, "intervals": 1})
    return ranges


@transaction.atomic
def backfill(meter: Meter, start, end) -> int:
    """Aloqa tiklangach bo'shliqlarni hisoblagich profilidan qayta yuklaydi."""
    missing = set(gaps(meter, start, end))
    if not missing:
        return 0
    loaded = 0
    for period_start, kwh, kvarh in gateway.fetch_profile(meter, min(missing), max(missing) + INTERVAL):
        if period_start in missing and store_reading(meter, period_start, kwh, kvarh, source="backfill"):
            loaded += 1
    if not gaps(meter, start, end):
        alerts.clear_alert(f"energy:gap:{meter.id}")
    return loaded


@transaction.atomic
def correct(reading: MeterReading, new_kwh: float, reason: str, user) -> ReadingCorrection:
    corr = ReadingCorrection.objects.create(reading=reading, old_kwh=reading.active_kwh, new_kwh=new_kwh,
                                            reason=reason, user=user)
    reading.active_kwh = new_kwh
    reading.source = "corrected"
    reading.save(update_fields=["active_kwh", "source"])
    return corr


def _sum(kind: str, start, end, meter_ids=None) -> float:
    qs = MeterReading.objects.filter(meter__kind=kind, period_start__gte=start, period_start__lt=end)
    if meter_ids:
        qs = qs.filter(meter_id__in=meter_ids)
    return (qs.aggregate(v=Sum("active_kwh"))["v"] or 0.0) / 1000.0


def balance(start, end) -> dict:
    gen = _sum("generation", start, end)
    aux = _sum("aux", start, end)
    exp = _sum("export", start, end)
    losses = gen - aux - exp
    by_meter = []
    for m in Meter.objects.select_related("unit"):
        v = (MeterReading.objects.filter(meter=m, period_start__gte=start, period_start__lt=end)
             .aggregate(v=Sum("active_kwh"))["v"] or 0.0) / 1000.0
        expected = int((align(min(end, timezone.now())) - align(start)) / INTERVAL) if end > start else 0
        have = MeterReading.objects.filter(meter=m, period_start__gte=start, period_start__lt=end).count()
        by_meter.append({"meter": m.code, "name": m.name, "kind": m.kind, "mwh": round(v, 3),
                         "completeness_pct": round(have / expected * 100, 1) if expected > 0 else None})
    return {
        "from": start, "to": end,
        "generation_mwh": round(gen, 3),
        "aux_mwh": round(aux, 3),
        "export_mwh": round(exp, 3),
        "losses_mwh": round(losses, 3),
        "losses_pct": round(losses / gen * 100, 2) if gen > 0 else None,
        "aux_pct": round(aux / gen * 100, 2) if gen > 0 else None,
        "revenue_uzs": round(exp * 1000 * settings.ENERGY_TARIFF_UZS_PER_KWH),
        "tariff_uzs_per_kwh": settings.ENERGY_TARIFF_UZS_PER_KWH,
        "by_meter": by_meter,
    }


TRUNC = {"hour": TruncHour, "day": TruncDay, "month": TruncMonth, "year": TruncYear}


def report(granularity: str, start, end) -> list[dict]:
    trunc = TRUNC[granularity]
    tz = timezone.get_current_timezone()
    rows = (MeterReading.objects.filter(period_start__gte=start, period_start__lt=end)
            .annotate(b=trunc("period_start", tzinfo=tz)).values("b", "meter__kind")
            .annotate(kwh=Sum("active_kwh")).order_by("b"))
    buckets: dict = {}
    for r in rows:
        b = buckets.setdefault(r["b"], {"period": r["b"], "generation_mwh": 0.0, "aux_mwh": 0.0, "export_mwh": 0.0})
        b[f"{r['meter__kind']}_mwh"] = round(r["kwh"] / 1000.0, 3)
    plans = {p.date: p.plan_mwh for p in ProductionPlan.objects.filter(
        date__gte=timezone.localtime(start).date(), date__lte=timezone.localtime(end).date())}
    out = []
    for b in sorted(buckets.values(), key=lambda x: x["period"]):
        p = timezone.localtime(b["period"])
        if granularity == "hour":
            plan = plans.get(p.date())
            plan = plan / 24 if plan is not None else None
        elif granularity == "day":
            plan = plans.get(p.date())
        elif granularity == "month":
            vals = [v for d, v in plans.items() if d.year == p.year and d.month == p.month]
            plan = sum(vals) if vals else None
        else:
            vals = [v for d, v in plans.items() if d.year == p.year]
            plan = sum(vals) if vals else None
        b["plan_mwh"] = round(plan, 3) if plan is not None else None
        b["losses_mwh"] = round(b["generation_mwh"] - b["aux_mwh"] - b["export_mwh"], 3)
        b["deviation_pct"] = (round((b["generation_mwh"] - plan) / plan * 100, 1) if plan else None)
        out.append(b)
    return out


def scada_meter_check(day_start, day_end, threshold_pct: float = 2.0, raise_alerts: bool = True) -> list[dict]:
    """Generator hisoblagichi va SCADA quvvat integralini solishtiradi (hisoblagich nosozligini aniqlash).

    Davr oxiri hisoblagichning oxirgi to'liq intervaliga tekislanadi, aks holda joriy (tugallanmagan)
    interval noto'g'ri farq ko'rsatadi.
    """
    from apps.scada.service import energy_from_power

    day_end = min(day_end, align(timezone.now()))
    out = []
    for m in Meter.objects.filter(kind="generation", unit__isnull=False).select_related("unit"):
        meter_mwh = (MeterReading.objects.filter(meter=m, period_start__gte=day_start, period_start__lt=day_end)
                     .aggregate(v=Sum("active_kwh"))["v"] or 0.0) / 1000.0
        scada_mwh = energy_from_power(m.unit, day_start, day_end)
        dev = (meter_mwh - scada_mwh) / scada_mwh * 100 if scada_mwh > 1 else None
        suspicious = dev is not None and abs(dev) > threshold_pct and meter_mwh > 1
        out.append({"meter": m.code, "unit": m.unit.code, "meter_mwh": round(meter_mwh, 3),
                    "scada_mwh": round(scada_mwh, 3), "deviation_pct": round(dev, 2) if dev is not None else None,
                    "suspicious": suspicious})
        key = f"energy:scada-mismatch:{m.id}"
        if not raise_alerts:
            continue
        if suspicious:
            alerts.raise_alert(module="energy", category="meter_mismatch", severity="warning", dedup_key=key,
                               title=f"{m.code}: hisoblagich va SCADA farqi {dev:+.1f}%",
                               message=f"Hisoblagich {meter_mwh:.2f} MVt·soat, SCADA {scada_mwh:.2f} MVt·soat. "
                                       f"Hisoblagich yoki o'lchov kanalini tekshirish kerak.",
                               simulated=m.is_simulated)
        else:
            alerts.clear_alert(key)
    return out


def downtime_loss(unit, start, end) -> dict:
    """To'xtash davridagi ishlab chiqarish yo'qotishi: to'xtashdan oldingi 24 soatlik o'rtacha quvvat × davomiylik."""
    from apps.scada.service import average_power

    hours = max(0.0, (end - start).total_seconds() / 3600)
    avg = average_power(unit, start - timedelta(hours=24), start)
    mwh = avg * hours
    return {"hours": round(hours, 2), "avg_power_mw": round(avg, 2), "mwh": round(mwh, 3),
            "uzs": round(mwh * 1000 * settings.ENERGY_TARIFF_UZS_PER_KWH)}


def build_export(start, end, user) -> DispatchExport:
    """Markaziy dispetcherlik uchun paket. Format: GN-ASKUYE/1 (yakuniy format dispetcherlik bilan kelishiladi)."""
    lines = [f"#GN-ASKUYE/1;station={settings.STATION_NAME};from={start.isoformat()};to={end.isoformat()}",
             "meter;serial;kind;period_start;active_kwh;reactive_kvarh;source"]
    readings = (MeterReading.objects.filter(period_start__gte=start, period_start__lt=end)
                .select_related("meter").order_by("meter__code", "period_start"))
    n = 0
    for r in readings:
        lines.append(f"{r.meter.code};{r.meter.serial};{r.meter.kind};{r.period_start.isoformat()};"
                     f"{r.active_kwh:.3f};{r.reactive_kvarh:.3f};{r.source}")
        n += 1
    content = "\n".join(lines) + "\n"
    checksum = hashlib.sha256(content.encode()).hexdigest()
    exp = DispatchExport.objects.create(created_by=user, period_start=start, period_end=end, content=content,
                                        checksum=checksum, rows=n)
    if settings.DISPATCH_ENDPOINT_URL:
        from apps.alerts.channels import _post_json

        headers = {"Authorization": f"Bearer {settings.DISPATCH_ENDPOINT_TOKEN}"} if settings.DISPATCH_ENDPOINT_TOKEN else {}
        ok, detail = _post_json(settings.DISPATCH_ENDPOINT_URL, {"checksum": checksum, "content": content}, headers)
        exp.status = "sent" if ok else "failed"
        exp.detail = detail
        exp.sent_at = timezone.now() if ok else None
    else:
        exp.detail = "Qabul qiluvchi manzil sozlanmagan — paket yuklab olish uchun tayyor."
    exp.save(update_fields=["status", "detail", "sent_at"])
    return exp


def check_gaps(lookback_hours: int = 24) -> list[dict]:
    """Aloqa uzilishini aniqlash: oxirgi yozuv 1 soatdan eski bo'lsa ogohlantirish."""
    now = timezone.now()
    out = []
    for m in Meter.objects.all():
        missing = gaps(m, now - timedelta(hours=lookback_hours), align(now) - INTERVAL)
        offline = m.last_reading_at is None or now - m.last_reading_at > timedelta(hours=1)
        key = f"energy:gap:{m.id}"
        if missing:
            alerts.raise_alert(module="energy", category="meter_gap", dedup_key=key,
                               severity="warning",
                               title=f"{m.code}: {len(missing)} ta interval ma'lumoti yo'q",
                               message="Hisoblagich bilan aloqa uzilgan bo'lishi mumkin. Aloqa tiklangach "
                                       "«Qayta yuklash» orqali bo'shliqni to'ldiring.",
                               data={"meter_id": m.id, "missing": len(missing), "offline": offline},
                               simulated=m.is_simulated)
        else:
            alerts.clear_alert(key)
        out.append({"meter": m.code, "missing": len(missing), "offline": offline})
    return out
