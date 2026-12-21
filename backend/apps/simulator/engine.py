"""Simulyator dvigateli: har bir taktda SCADA o'lchovlari, hisoblagich intervallari va SKUD hodisalari.

Simulyator 1-qatlam (uskunalar) o'rnini bosadi. Ma'lumot `quality="simulated"` va
`is_simulated` belgilari bilan saqlanadi va interfeysda «Simulyatsiya» deb ko'rsatiladi.
"""
from __future__ import annotations

import random
from datetime import timedelta

from django.utils import timezone

from apps.energy import service as energy
from apps.energy.models import Meter
from apps.scada import service as scada
from apps.scada.models import Unit

from . import meters as sim_meters
from .models import Fault, SimState
from .physics import station_values, unit_values

DRIFT_UNIT = "GA-2"
DRIFT_MAX_DAYS = 3.2


def out_of_service_units() -> set[int]:
    from apps.maintenance.models import WorkOrder

    return set(WorkOrder.objects.filter(status__in=["in_progress", "done"], downtime_start__isnull=False,
                                        downtime_end__isnull=True, equipment__scada_unit__isnull=False)
               .values_list("equipment__scada_unit_id", flat=True))


def _resolve_faults():
    """Avariyaviy naryad yopilgan bo'lsa (ta'mir bajarilgan), simulyatsiya nosozligi bartaraf bo'ladi."""
    from apps.maintenance.models import WorkOrder

    for f in Fault.objects.filter(active=True):
        repaired = WorkOrder.objects.filter(equipment__scada_unit=f.unit, kind="emergency", status="closed",
                                            closed_at__gte=f.started_at).exists()
        if repaired:
            f.active = False
            f.save(update_fields=["active"])


def drift_days(code: str, t, state: SimState) -> float:
    if code != DRIFT_UNIT or state.drift_start is None:
        return 0.0
    return max(0.0, min(DRIFT_MAX_DAYS, (t - state.drift_start).total_seconds() / 86400))


def tick(now=None) -> dict:
    now = now or timezone.now()
    state = SimState.get()
    _resolve_faults()
    stopped = out_of_service_units()
    faults = {f.unit_id: f for f in Fault.objects.filter(active=True)}
    total = 0.0
    for unit in Unit.objects.filter(is_simulated=True):
        f = faults.get(unit.id)
        fault = (f.kind, (now - f.started_at).total_seconds() / 60) if f else None
        vals = unit_values(unit.code, now, running=unit.id not in stopped, fault=fault,
                           drift_days=drift_days(unit.code, now, state))
        total += vals["power_mw"]
        scada.ingest(now, vals, unit=unit, quality="simulated")
    scada.ingest(now, station_values(now, total), unit=None, quality="simulated")
    written = _meter_intervals(now, stopped)
    _access_noise(now)
    state.last_tick = now
    state.save(update_fields=["last_tick"])
    return {"power_mw": round(total, 2), "meter_intervals": written}


def _meter_intervals(now, stopped: set[int]) -> int:
    """Yakunlangan 30 daqiqalik intervallar uchun hisoblagich yozuvlarini yaratadi."""
    boundary = energy.align(now)
    running = {u.code: u.id not in stopped for u in Unit.objects.all()}
    n = 0
    for meter in Meter.objects.filter(is_simulated=True).select_related("unit"):
        last = meter.last_reading_at
        start = boundary - energy.INTERVAL if last is None else last
        start = max(start, boundary - timedelta(hours=2))
        while start + energy.INTERVAL <= boundary:
            kwh = sim_meters.kwh_for_meter(meter, start, running)
            if energy.store_reading(meter, start, kwh, kwh * 0.3, "auto"):
                n += 1
            start += energy.INTERVAL
    return n


def _access_noise(now):
    """Kamdan-kam: hududga kirish-chiqish va ruxsatsiz urinish (SKUD jonli lentasi uchun)."""
    from apps.access.models import Credential, Zone
    from apps.access.service import register_attempt
    from apps.hr.service import on_shift

    rnd = random.random()
    if rnd > 0.02:
        return
    zone = Zone.objects.filter(code="BOSHQ").first()
    shift = list(on_shift(now))
    if rnd < 0.0015:
        # Attestatsiyasi o'tgan xodimning xavfli zonaga urinishi
        cred = Credential.objects.filter(employee__qualifications__expires_on__lt=now.date(),
                                         employee__status="active", active=True).first()
        hall = Zone.objects.filter(code="MASH-ZAL").first()
        if cred and hall:
            register_attempt(device=hall.devices.first(), zone=hall, direction="in", credential=cred, simulated=True)
        return
    if zone and shift:
        a = random.choice(shift)
        cred = Credential.objects.filter(employee=a.employee, active=True).first()
        if cred:
            direction = random.choice(["in", "out"])
            register_attempt(device=zone.devices.first(), zone=zone, direction=direction, credential=cred,
                             simulated=True)
