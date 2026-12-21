from datetime import timedelta

import pytest
from django.utils import timezone

from apps.access.service import register_attempt
from apps.access.models import Credential
from apps.hr import service
from apps.hr.models import DisciplinaryRecord, ShiftAssignment, TimesheetEntry

from .conftest import local


@pytest.mark.django_db
class TestTimesheet:
    def test_night_shift_hours_from_skud(self, station):
        emp = station["disp"]
        day = timezone.localdate() - timedelta(days=3)
        ShiftAssignment.objects.create(employee=emp, date=day, shift=station["night_shift"])
        cred = Credential.objects.get(employee=emp)
        kpp = station["zones"]["KPP"]
        t_in = local(day.year, day.month, day.day, 19, 50)
        register_attempt(device=None, zone=kpp, direction="in", credential=cred, at=t_in)
        register_attempt(device=None, zone=kpp, direction="out", credential=cred, at=t_in + timedelta(hours=12, minutes=20))
        service.generate_timesheet(day)
        e = TimesheetEntry.objects.get(employee=emp, date=day)
        assert e.worked_hours == pytest.approx(12.33, abs=0.01)
        assert e.night_hours == pytest.approx(8.0)   # 22:00–06:00
        assert e.late_minutes == 0 and not e.absent

    def test_lateness_and_absence_recorded(self, station):
        emp, emp2 = station["tech"], station["tech2"]
        day = timezone.localdate() - timedelta(days=2)
        ShiftAssignment.objects.create(employee=emp, date=day, shift=station["day_shift"])
        ShiftAssignment.objects.create(employee=emp2, date=day, shift=station["day_shift"])
        cred = Credential.objects.get(employee=emp)
        kpp = station["zones"]["KPP"]
        register_attempt(device=None, zone=kpp, direction="in", credential=cred, at=local(day.year, day.month, day.day, 8, 25))
        register_attempt(device=None, zone=kpp, direction="out", credential=cred, at=local(day.year, day.month, day.day, 20, 5))
        service.generate_timesheet(day)
        assert TimesheetEntry.objects.get(employee=emp, date=day).late_minutes == 25
        assert DisciplinaryRecord.objects.filter(employee=emp, kind="lateness", auto=True).exists()
        assert TimesheetEntry.objects.get(employee=emp2, date=day).absent is True

    def test_payroll_export_requires_approval(self, station, client_for):
        emp = station["disp"]
        day = timezone.localdate().replace(day=1)
        TimesheetEntry.objects.create(employee=emp, date=day, worked_hours=12, night_hours=8)
        c = client_for("hr")
        month = f"{day.year}-{day.month:02d}"
        assert c.get(f"/api/hr/timesheet/payroll-export?month={month}").status_code == 409
        ids = list(TimesheetEntry.objects.values_list("id", flat=True))
        assert client_for("dispatcher").post("/api/hr/timesheet/approve", {"ids": ids}, format="json").status_code == 403
        assert c.post("/api/hr/timesheet/approve", {"ids": ids}, format="json").json()["approved"] == 1
        r = c.get(f"/api/hr/timesheet/payroll-export?month={month}")
        assert r.status_code == 200
        text = r.content.decode("utf-8-sig")
        assert emp.personnel_no in text and "12.00" in text and "8.00" in text
        # Tasdiqlangan tabelni o'zgartirib bo'lmaydi
        assert c.patch(f"/api/hr/timesheet/{ids[0]}", {"worked_hours": 1, "note": "x"}, format="json").status_code == 400


@pytest.mark.django_db
def test_rest_rule_after_night_shift(station, client_for):
    emp = station["tech"]
    d = timezone.localdate() + timedelta(days=5)
    ShiftAssignment.objects.create(employee=emp, date=d, shift=station["night_shift"])
    r = client_for("hr").post("/api/hr/assignments", {"employee": emp.id, "date": (d + timedelta(days=1)).isoformat(),
                                                      "shift": station["day_shift"].id}, format="json")
    assert r.status_code == 400


@pytest.mark.django_db
def test_pick_qualified_technician_on_shift(station):
    picked = service.pick_qualified_technician("hydro_unit_repair")
    assert picked == station["tech"]  # tech2 ning malakasi muddati o'tgan


@pytest.mark.django_db
def test_qualification_expiry_alert(station):
    from apps.alerts.models import Alert

    assert service.qualification_expiry_alerts() >= 1
    assert Alert.objects.filter(module="hr", title__icontains=station["tech2"].full_name).exists()


@pytest.mark.django_db
def test_manual_correction_survives_regeneration_and_unblocks_approval(station, client_for):
    emp = station["disp"]
    day = timezone.localdate() - timedelta(days=4)
    ShiftAssignment.objects.create(employee=emp, date=day, shift=station["day_shift"])
    cred = Credential.objects.get(employee=emp)
    register_attempt(device=None, zone=station["zones"]["KPP"], direction="in", credential=cred,
                     at=local(day.year, day.month, day.day, 7, 50))
    service.generate_timesheet(day)
    e = TimesheetEntry.objects.get(employee=emp, date=day)
    assert e.open_session
    c = client_for("hr")
    r = c.patch(f"/api/hr/timesheet/{e.id}", {"worked_hours": 12.2, "note": "Turniket chiqishni qayd etmagan, jurnal bo'yicha"},
                format="json")
    assert r.status_code == 200
    service.generate_timesheet(day)
    e.refresh_from_db()
    assert e.worked_hours == 12.2 and not e.open_session
    assert c.post("/api/hr/timesheet/approve", {"ids": [e.id]}, format="json").json()["approved"] == 1
