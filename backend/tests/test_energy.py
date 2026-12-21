from datetime import timedelta

import pytest
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.energy import service
from apps.energy.models import MeterReading, ProductionPlan


def fill(meter, start, n, kwh):
    for i in range(n):
        service.store_reading(meter, start + service.INTERVAL * i, kwh)


@pytest.mark.django_db
class TestBalance:
    def test_balance_math(self, station):
        m = station["meters"]
        start = service.align(timezone.now() - timedelta(hours=10))
        fill(m["gen"], start, 4, 10000)   # 40 MVt·soat
        fill(m["aux"], start, 4, 200)     # 0.8
        fill(m["exp"], start, 4, 9700)    # 38.8
        b = service.balance(start, start + timedelta(hours=2))
        assert b["generation_mwh"] == 40.0
        assert b["aux_mwh"] == 0.8
        assert b["export_mwh"] == 38.8
        assert b["losses_mwh"] == pytest.approx(0.4)
        assert b["losses_pct"] == 1.0

    def test_reading_is_not_overwritten(self, station):
        m = station["meters"]["gen"]
        t = service.align(timezone.now() - timedelta(hours=3))
        assert service.store_reading(m, t, 100) is True
        assert service.store_reading(m, t, 999) is False
        assert MeterReading.objects.get(meter=m, period_start=t).active_kwh == 100

    def test_gap_detection_and_backfill(self, station, client_for):
        m = station["meters"]["exp"]
        start = service.align(timezone.now() - timedelta(hours=6))
        fill(m, start, 2, 5000)
        fill(m, start + service.INTERVAL * 5, 3, 5000)  # 3 interval bo'shliq
        end = start + service.INTERVAL * 8
        ranges = service.gap_ranges(m, start, end)
        assert ranges == [{"from": start + service.INTERVAL * 2, "to": start + service.INTERVAL * 5, "intervals": 3}]
        c = client_for("energy")
        r = c.post(f"/api/energy/meters/{m.id}/backfill", {"from": start.isoformat(), "to": end.isoformat()},
                   format="json")
        assert r.status_code == 200, r.content
        assert r.json() == {"loaded": 3, "remaining": 0}
        assert MeterReading.objects.filter(meter=m, source="backfill").count() == 3
        assert AuditLog.objects.filter(action="backfill", module="energy").exists()

    def test_correction_requires_reason_and_is_audited(self, station, client_for):
        m = station["meters"]["gen"]
        t = service.align(timezone.now() - timedelta(hours=2))
        service.store_reading(m, t, 100)
        r = MeterReading.objects.get(meter=m, period_start=t)
        c = client_for("energy")
        assert c.post(f"/api/energy/readings/{r.id}/correct", {"active_kwh": 120, "reason": "qisqa"},
                      format="json").status_code == 400
        resp = c.post(f"/api/energy/readings/{r.id}/correct",
                      {"active_kwh": 120, "reason": "Hisoblagich qiyoslash dalolatnomasi №12 asosida"}, format="json")
        assert resp.status_code == 200
        r.refresh_from_db()
        assert r.active_kwh == 120 and r.source == "corrected"
        log = AuditLog.objects.get(action="correct")
        assert log.changes["old_kwh"] == 100 and log.changes["new_kwh"] == 120
        assert client_for("management").post(f"/api/energy/readings/{r.id}/correct",
                                             {"active_kwh": 1, "reason": "x" * 20}, format="json").status_code == 403

    def test_plan_vs_fact_report(self, station):
        m = station["meters"]["gen"]
        day = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=1)
        fill(m, day, 48, 20000)  # 960 MVt·soat
        ProductionPlan.objects.create(date=day.date(), plan_mwh=1000)
        rows = service.report("day", day, day + timedelta(days=1))
        assert len(rows) == 1
        assert rows[0]["generation_mwh"] == 960.0
        assert rows[0]["plan_mwh"] == 1000
        assert rows[0]["deviation_pct"] == -4.0

    def test_dispatch_export_checksum(self, station, client_for):
        m = station["meters"]["exp"]
        start = service.align(timezone.now() - timedelta(hours=4))
        fill(m, start, 2, 1000)
        c = client_for("energy")
        r = c.post("/api/energy/exports", {"from": start.isoformat(), "to": (start + timedelta(hours=1)).isoformat()},
                   format="json")
        assert r.status_code == 201
        assert r.json()["rows"] == 2 and r.json()["status"] == "prepared"
        content = c.get(f"/api/energy/exports/{r.json()['id']}/download").content
        import hashlib

        assert hashlib.sha256(content).hexdigest() == r.json()["checksum"]
