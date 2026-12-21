from __future__ import annotations

import csv
import io
from datetime import date, datetime, time, timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone

from apps.alerts import service as alerts

from .models import DisciplinaryRecord, Employee, Holiday, Qualification, Shift, ShiftAssignment, TimesheetEntry

LATE_GRACE_MIN = 5


def shift_window(day: date, shift: Shift) -> tuple[datetime, datetime]:
    tz = timezone.get_current_timezone()
    start = datetime.combine(day, shift.start_time, tz)
    return start, start + timedelta(hours=shift.hours)


def current_shift_key(at: datetime) -> tuple[date, str]:
    """Qaysi smena (sana, kod) hozir ishlayapti: kunduzgi 08–20, tungi 20–08."""
    lt = timezone.localtime(at)
    if 8 <= lt.hour < 20:
        return lt.date(), "D"
    if lt.hour >= 20:
        return lt.date(), "N"
    return (lt - timedelta(days=1)).date(), "N"


def on_shift(at: datetime):
    day, code = current_shift_key(at)
    return ShiftAssignment.objects.filter(date=day, shift__code=code, employee__status="active").select_related(
        "employee", "shift")


def pick_qualified_technician(qualification: str, at: datetime | None = None) -> Employee | None:
    """Hozirgi smenadagi, malakasi amal qilayotgan va eng kam band ta'mirchini tanlaydi."""
    at = at or timezone.now()
    today = timezone.localtime(at).date()
    ids = [a.employee_id for a in on_shift(at) if a.employee.category == "maintenance"]
    qs = (Employee.objects.filter(id__in=ids, status="active",
                                  qualifications__kind=qualification,
                                  qualifications__issued_on__lte=today,
                                  qualifications__expires_on__gte=today)
          .annotate(load=Count("work_orders", filter=Q(work_orders__status__in=["assigned", "in_progress"])))
          .order_by("load", "full_name").distinct())
    return qs.first()


def is_qualified(employee: Employee, qualification: str | None, on: date | None = None) -> bool:
    if not qualification:
        return True
    return employee.valid_qualification(qualification, on)


def _overlap(a0, a1, b0, b1) -> float:
    s, e = max(a0, b0), min(a1, b1)
    return max(0.0, (e - s).total_seconds() / 3600)


def _night_hours(t0: datetime, t1: datetime) -> float:
    tz = timezone.get_current_timezone()
    total = 0.0
    d = timezone.localtime(t0).date() - timedelta(days=1)
    while datetime.combine(d, time(0), tz) < t1:
        n0 = datetime.combine(d, time(22), tz)
        total += _overlap(t0, t1, n0, n0 + timedelta(hours=8))
        d += timedelta(days=1)
    return total


def _holiday_hours(t0: datetime, t1: datetime, holidays: set[date]) -> float:
    tz = timezone.get_current_timezone()
    total = 0.0
    d = timezone.localtime(t0).date()
    while datetime.combine(d, time(0), tz) < t1:
        if d in holidays:
            ds = datetime.combine(d, time(0), tz)
            total += _overlap(t0, t1, ds, ds + timedelta(days=1))
        d += timedelta(days=1)
    return total


@transaction.atomic
def generate_timesheet(day: date) -> int:
    """SKUD ma'lumotidan kunlik tabel. Tasdiqlangan yozuvlar qayta yozilmaydi."""
    from apps.access.models import AccessEvent

    tz = timezone.get_current_timezone()
    d0 = datetime.combine(day, time(0), tz)
    window_end = d0 + timedelta(hours=40)
    holidays = set(Holiday.objects.values_list("date", flat=True))
    assignments = {a.employee_id: a for a in ShiftAssignment.objects.filter(date=day).select_related("shift")}
    n = 0
    for emp in Employee.objects.filter(status="active"):
        existing = TimesheetEntry.objects.filter(employee=emp, date=day).first()
        if existing and (existing.status == "approved" or existing.note):
            continue  # tasdiqlangan yoki qo'lda tuzatilgan yozuv qayta yozilmaydi
        events = list(AccessEvent.objects.filter(employee=emp, granted=True, zone__is_perimeter=True,
                                                 ts__gte=d0 - timedelta(hours=1), ts__lt=window_end)
                      .order_by("ts").values_list("ts", "direction"))
        sessions = []
        current_in = None
        for ts, direction in events:
            if direction == "in":
                if current_in is None and timezone.localtime(ts).date() == day:
                    current_in = ts
            elif direction == "out" and current_in is not None:
                sessions.append((current_in, ts))
                current_in = None
        open_session = current_in is not None
        assignment = assignments.get(emp.id)
        if not sessions and not open_session and assignment is None:
            if existing:
                existing.delete()
            continue
        worked = sum((b - a).total_seconds() for a, b in sessions) / 3600
        night = sum(_night_hours(a, b) for a, b in sessions)
        holiday = sum(_holiday_hours(a, b, holidays) for a, b in sessions)
        first_in = sessions[0][0] if sessions else current_in
        last_out = sessions[-1][1] if sessions else None
        late = 0
        norm = assignment.shift.hours if assignment else 8
        if assignment and first_in:
            start, _ = shift_window(day, assignment.shift)
            diff = (first_in - start).total_seconds() / 60
            late = int(diff) if diff > LATE_GRACE_MIN else 0
        absent = assignment is not None and first_in is None
        values = dict(first_in=first_in, last_out=last_out, worked_hours=round(worked, 2),
                      night_hours=round(night, 2), holiday_hours=round(holiday, 2),
                      overtime_hours=round(max(0.0, worked - norm), 2), late_minutes=late, absent=absent,
                      open_session=open_session, status="draft")
        TimesheetEntry.objects.update_or_create(employee=emp, date=day, defaults=values)
        if late > 15:
            DisciplinaryRecord.objects.get_or_create(
                employee=emp, date=day, kind="lateness", auto=True,
                defaults={"description": f"Smenaga {late} daqiqa kechikkan (SKUD ma'lumoti)"})
        if absent:
            DisciplinaryRecord.objects.get_or_create(
                employee=emp, date=day, kind="absence", auto=True,
                defaults={"description": "Smenaga kelmagan (SKUD da kirish qayd etilmagan). Sababini aniqlash kerak."})
        n += 1
    return n


def payroll_csv(year: int, month: int) -> tuple[str, int]:
    """Buxgalteriya dasturi uchun oylik ma'lumot (faqat tasdiqlangan tabel)."""
    rows = (TimesheetEntry.objects.filter(date__year=year, date__month=month, status="approved")
            .select_related("employee").order_by("employee__personnel_no", "date"))
    agg: dict[int, dict] = {}
    for r in rows:
        a = agg.setdefault(r.employee_id, {"emp": r.employee, "days": 0, "worked": 0.0, "night": 0.0,
                                           "holiday": 0.0, "overtime": 0.0, "late": 0})
        a["days"] += 1 if r.worked_hours > 0 else 0
        a["worked"] += r.worked_hours
        a["night"] += r.night_hours
        a["holiday"] += r.holiday_hours
        a["overtime"] += r.overtime_hours
        a["late"] += 1 if r.late_minutes else 0
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["TabelRaqami", "FISh", "Bo'lim", "Lavozim", "Oy", "IshKunlari", "IshlanganSoat", "TungiSoat",
                "BayramSoati", "QoShimchaSoat", "KechikishlarSoni", "SoatlikStavka"])
    for a in agg.values():
        e = a["emp"]
        w.writerow([e.personnel_no, e.full_name, e.department.name, e.position, f"{year}-{month:02d}", a["days"],
                    f"{a['worked']:.2f}", f"{a['night']:.2f}", f"{a['holiday']:.2f}", f"{a['overtime']:.2f}",
                    a["late"], f"{e.hourly_rate:.2f}"])
    return buf.getvalue(), len(agg)


def qualification_expiry_alerts(days: int = 30) -> int:
    today = date.today()
    n = 0
    for q in Qualification.objects.filter(expires_on__lte=today + timedelta(days=days),
                                          employee__status="active").select_related("employee"):
        key = f"hr:qual:{q.id}"
        # Agar xodimda shu turdagi yangiroq amal qiluvchi guvohnoma bo'lsa, ogohlantirish kerak emas.
        if Qualification.objects.filter(employee=q.employee, kind=q.kind, expires_on__gt=q.expires_on).exists():
            alerts.clear_alert(key)
            continue
        expired = q.expires_on < today
        alerts.raise_alert(
            module="hr", category="qualification_expiry", dedup_key=key,
            severity="warning",
            title=(f"{q.employee.full_name}: «{q.get_kind_display()}» muddati o'tgan"
                   if expired else
                   f"{q.employee.full_name}: «{q.get_kind_display()}» muddati {(q.expires_on - today).days} kunda tugaydi"),
            message=("Xodim tegishli xavfli zonalarga kira olmaydi va bunday ishlarga tayinlanmaydi."
                     if expired else "Attestatsiya yoki malaka oshirishni rejalashtiring."),
            data={"employee_id": q.employee_id, "qualification_id": q.id},
        )
        n += 1
    return n
