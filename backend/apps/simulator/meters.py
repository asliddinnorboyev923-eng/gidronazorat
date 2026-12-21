"""Hisoblagichlar simulyatsiyasi: 30 daqiqalik interval energiyasi (deterministik)."""
from __future__ import annotations

from datetime import timedelta

from .physics import UNITS, load_factor, noise, unit_values

AUX_FIXED_KWH = 180.0
AUX_SHARE = 0.009
LOSS_SHARE = 0.006
STEP = timedelta(minutes=5)
INTERVAL = timedelta(minutes=30)


def unit_kwh(code: str, start) -> float:
    total = 0.0
    t = start
    for _ in range(6):
        total += unit_values(code, t)["power_mw"] * 1000 * 5 / 60
        t += STEP
    return total


def interval_values(start, running: dict[str, bool] | None = None) -> dict[str, float]:
    running = running or {}
    gen = {code: (unit_kwh(code, start) if running.get(code, True) else 0.0) for code in UNITS}
    total = sum(gen.values())
    aux = AUX_FIXED_KWH + total * AUX_SHARE
    export = max(0.0, total - aux - total * LOSS_SHARE)
    split = 0.55 + noise("split", start, 0.02)
    return {"gen": gen, "aux": aux, "export_1": export * split, "export_2": export * (1 - split)}


def kwh_for_meter(meter, start, running=None) -> float:
    v = interval_values(start, running)
    if meter.kind == "generation":
        return v["gen"].get(meter.unit.code if meter.unit else "", 0.0) * (1 + noise(meter.code, start, 0.0015))
    if meter.kind == "aux":
        return v["aux"]
    return v["export_1"] if meter.code.endswith("1") else v["export_2"]


def profile(meter, start, end):
    """Hisoblagich xotirasidagi yuklama profili (aloqa tiklanganda qayta yuklash uchun)."""
    from apps.energy.service import align

    t = align(start)
    out = []
    while t < end:
        kwh = kwh_for_meter(meter, t)
        out.append((t, round(kwh, 3), round(kwh * 0.32 * load_factor(t), 3)))
        t += INTERVAL
    return out
