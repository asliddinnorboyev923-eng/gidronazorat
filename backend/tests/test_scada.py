from datetime import timedelta

import pytest
from django.urls import get_resolver
from django.utils import timezone

from apps.alerts.models import Alert
from apps.scada import ai, service
from apps.scada.models import Measurement, Parameter


@pytest.mark.django_db
class TestThresholds:
    def test_evaluate_levels(self, station):
        p = Parameter.objects.get(unit=station["unit"], code="vibration")
        assert service.evaluate(p, 2.0)[0] == "normal"
        assert service.evaluate(p, 5.0)[0] == "warning"
        assert service.evaluate(p, 7.5)[0] == "alarm"

    def test_low_limits_ignored_when_stopped(self, station):
        p = Parameter.objects.get(unit=station["unit"], code="voltage_kv")
        assert service.evaluate(p, 0.0, unit_running=False)[0] == "normal"
        assert service.evaluate(p, 0.0, unit_running=True)[0] == "alarm"

    def test_ingest_raises_and_clears_alert(self, station):
        unit = station["unit"]
        now = timezone.now()
        base = {"power_mw": 30, "voltage_kv": 10.5, "current_a": 1800, "speed_rpm": 187.5, "vibration": 2.0,
                "bearing_temp": 60, "oil_temp": 45}
        service.ingest(now, base, unit=unit)
        assert not Alert.objects.exists()
        service.ingest(now + timedelta(seconds=5), {**base, "oil_temp": 57}, unit=unit)
        a = Alert.objects.get()
        assert a.severity == "warning" and a.status == "active"
        unit.refresh_from_db()
        assert unit.state == "warning"
        service.ingest(now + timedelta(seconds=10), base, unit=unit)
        a.refresh_from_db()
        assert a.status == "cleared" and not a.acknowledged  # bartaraf bo'lgan, lekin kvitirovka kutiladi

    def test_operating_hours_accumulate_only_when_running(self, station):
        unit = station["unit"]
        t = timezone.now()
        run = {"power_mw": 30, "speed_rpm": 187}
        service.ingest(t, run, unit=unit)
        service.ingest(t + timedelta(minutes=5), run, unit=unit)
        unit.refresh_from_db()
        assert abs(unit.operating_hours - 5 / 60) < 1e-6
        service.ingest(t + timedelta(minutes=6), {"power_mw": 0, "speed_rpm": 0}, unit=unit)
        service.ingest(t + timedelta(minutes=30), {"power_mw": 0, "speed_rpm": 0}, unit=unit)
        unit.refresh_from_db()
        assert abs(unit.operating_hours - 6 / 60) < 1e-6
        station["equipment"].refresh_from_db()
        assert station["equipment"].operating_hours == round(unit.operating_hours, 2)


@pytest.mark.django_db
def test_acknowledge_requires_write_and_is_audited(station, client_for):
    from apps.alerts import service as alerts
    from apps.audit.models import AuditLog

    alert, _ = alerts.raise_alert(module="scada", category="x", title="Test", dedup_key="t1", severity="critical")
    assert client_for("management").post(f"/api/alerts/{alert.id}/acknowledge", {}, format="json").status_code == 403
    c = client_for("dispatcher")
    r = c.post(f"/api/alerts/{alert.id}/acknowledge", {"comment": "Yuklama kamaytirildi"}, format="json")
    assert r.status_code == 200 and r.json()["acknowledged"] is True
    assert r.json()["response_seconds"] is not None
    assert AuditLog.objects.filter(action="acknowledge", object_id=str(alert.id)).exists()


def test_monitoring_only_no_control_endpoints():
    """1-bosqich: SCADA faqat kuzatish rejimida — boshqaruv buyrug'i yuboruvchi endpoint yo'q."""
    patterns = []

    def walk(resolver, prefix=""):
        for p in resolver.url_patterns:
            if hasattr(p, "url_patterns"):
                walk(p, prefix + str(p.pattern))
            else:
                patterns.append(prefix + str(p.pattern))

    walk(get_resolver())
    scada = [p for p in patterns if "scada" in p]
    assert scada
    for word in ("control", "command", "setpoint", "start-unit", "stop-unit", "write-register"):
        assert not any(word in p for p in scada)


@pytest.mark.django_db
def test_ai_trend_predicts_time_to_limit(station):
    p = Parameter.objects.get(unit=station["unit"], code="vibration")
    now = timezone.now()
    rows = []
    for i in range(72 * 12):  # 72 soat, 5 daqiqa
        t = now - timedelta(minutes=5 * (72 * 12 - i))
        rows.append(Measurement(parameter=p, ts=t, value=2.0 + 0.02 * (i / 12)))  # soatiga 0.02 mm/s
    Measurement.objects.bulk_create(rows)
    p.last_value = rows[-1].value
    p.save()
    t = ai.trend(p, hours=72)
    assert t["direction"] == "rising"
    assert abs(t["slope_per_hour"] - 0.02) < 0.002
    expected_eta = (p.warn_high - p.last_value) / 0.02
    assert abs(t["eta_warning_hours"] - expected_eta) / expected_eta < 0.05
    d = ai.diagnose_unit(station["unit"])
    assert d["risk"] in ("medium", "high")
    assert d["recommendation"]


@pytest.mark.django_db
def test_shift_report_and_overview(station, client_for):
    unit = station["unit"]
    now = timezone.now()
    for i in range(12):
        service.ingest(now - timedelta(minutes=5 * (12 - i)), {"power_mw": 30, "speed_rpm": 187}, unit=unit)
    c = client_for("dispatcher")
    ov = c.get("/api/scada/overview").json()
    assert ov["mode"] == "monitoring_only"
    assert ov["units"][0]["code"] == "GA-2"
    r = c.get("/api/scada/shift-report?export=csv")
    assert r.status_code == 200 and r["Content-Type"].startswith("text/csv")
