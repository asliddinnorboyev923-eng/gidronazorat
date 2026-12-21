from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.alerts.models import Alert
from apps.maintenance import service
from apps.maintenance.models import MaintenancePlan, StockMovement, WorkOrder


@pytest.fixture
def wo(station):
    return WorkOrder.objects.create(number=service.next_wo_number(), title="Podshipnik", kind="corrective",
                                    equipment=station["equipment"], required_qualification="hydro_unit_repair")


@pytest.mark.django_db
class TestWorkOrders:
    def test_only_qualified_can_be_assigned(self, station, wo):
        with pytest.raises(ValidationError):
            service.assign(wo, station["tech2"])  # malakasi muddati o'tgan
        with pytest.raises(ValidationError):
            service.assign(wo, station["disp"])  # ta'mir xizmati xodimi emas
        service.assign(wo, station["tech"])
        assert wo.status == "assigned"

    def test_full_lifecycle_writes_off_stock(self, station, wo, make_user):
        mgr = make_user("mgr", "maint_manager")
        part = station["bearing"]
        service.reserve_part(wo, part, 1)
        part.refresh_from_db()
        assert part.available == Decimal("1")
        service.assign(wo, station["tech"])
        service.start(wo, mgr, take_out_of_service=True)
        station["equipment"].refresh_from_db()
        assert station["equipment"].status == "under_repair"
        service.complete(wo, mgr, 4, "Almashtirildi", {})
        service.close(wo, mgr)
        part.refresh_from_db()
        assert part.quantity == Decimal("1")
        assert StockMovement.objects.filter(part=part, kind="issue", delta=Decimal("-1")).exists()
        assert wo.parts_cost == Decimal("1000000")
        assert wo.labor_cost == Decimal("200000")
        # Qoldiq minimal zaxiradan kam → ogohlantirish
        assert Alert.objects.filter(category="low_stock").exists()
        station["equipment"].refresh_from_db()
        assert station["equipment"].status == "in_service"

    def test_cannot_close_without_completion(self, station, wo, make_user):
        with pytest.raises(ValidationError):
            service.close(wo, make_user("m", "maint_manager"))

    def test_technician_permissions(self, station, wo, client_for, make_user):
        tech_user = make_user("tech", "technician")
        station["tech"].user = tech_user
        station["tech"].save()
        other = client_for("technician", username="boshqa")
        mine = client_for(user=tech_user)
        mgr = client_for("maint_manager")
        assert mgr.post(f"/api/maintenance/work-orders/{wo.id}/assign", {"employee": station["tech"].id},
                        format="json").status_code == 200
        # Begona ta'mirchi boshlay olmaydi, tayinlangani boshlaydi
        assert other.post(f"/api/maintenance/work-orders/{wo.id}/start", {}, format="json").status_code == 403
        assert mine.post(f"/api/maintenance/work-orders/{wo.id}/start", {}, format="json").status_code == 200
        r = mine.post(f"/api/maintenance/work-orders/{wo.id}/complete",
                      {"labor_hours": 3, "notes": "Ish bajarildi"}, format="json")
        assert r.status_code == 200
        # Yopishni faqat rahbar bajaradi
        assert mine.post(f"/api/maintenance/work-orders/{wo.id}/close", {}, format="json").status_code == 403
        assert mgr.post(f"/api/maintenance/work-orders/{wo.id}/close", {}, format="json").status_code == 200
        # Ta'mirchi uskuna yarata olmaydi
        assert mine.post("/api/maintenance/equipment", {"code": "X", "name": "X", "kind": "pump", "location": "x"},
                         format="json").status_code == 403


@pytest.mark.django_db
def test_ppr_due_by_hours_and_calendar(station):
    eq = station["equipment"]
    eq.operating_hours = 1990
    eq.save()
    by_hours = MaintenancePlan.objects.create(equipment=eq, title="Ko'rik", trigger="hours", interval_hours=2000)
    assert by_hours.due_info()["status"] == "due_soon"
    eq.operating_hours = 2001
    eq.save()
    by_hours.refresh_from_db()
    assert by_hours.due_info()["status"] == "overdue"
    cal = MaintenancePlan.objects.create(equipment=eq, title="Moy tahlili", trigger="calendar", interval_days=180,
                                         last_done_at=timezone.now() - timedelta(days=100))
    assert cal.due_info()["status"] == "ok"
    assert service.ppr_reminders() == 1
    assert Alert.objects.filter(category="ppr_due").count() == 1
