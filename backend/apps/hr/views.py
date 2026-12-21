from datetime import date, timedelta

from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.audit import service as audit
from apps.audit.mixins import AuditedModelMixin
from apps.core import rbac
from apps.core.permissions import ModulePermission, read_permission
from apps.core.utils import parse_dt

from . import service
from .models import (
    Candidate, Department, DisciplinaryRecord, Employee, Holiday, HROrder, Qualification, Shift, ShiftAssignment,
    TimesheetEntry, Vacancy,
)


class HRBase(AuditedModelMixin, viewsets.ModelViewSet):
    permission_classes = [ModulePermission]
    rbac_module = "hr"


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ["id", "name"]


class DepartmentViewSet(HRBase):
    serializer_class = DepartmentSerializer
    queryset = Department.objects.all()
    pagination_class = None
    audit_label = "Bo'lim"


class QualificationSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    status = serializers.SerializerMethodField()
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)

    class Meta:
        model = Qualification
        fields = ["id", "employee", "employee_name", "kind", "kind_label", "number", "issued_on", "expires_on", "status"]

    def get_status(self, obj):
        return obj.status_on()

    def validate(self, attrs):
        issued = attrs.get("issued_on", getattr(self.instance, "issued_on", None))
        expires = attrs.get("expires_on", getattr(self.instance, "expires_on", None))
        if issued and expires and expires <= issued:
            raise serializers.ValidationError({"expires_on": "Amal qilish muddati berilgan sanadan keyin bo'lishi kerak."})
        return attrs


class EmployeeSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source="department.name", read_only=True)
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    qualifications = QualificationSerializer(many=True, read_only=True)
    username = serializers.CharField(source="user.username", read_only=True, default=None)

    class Meta:
        model = Employee
        fields = ["id", "personnel_no", "full_name", "department", "department_name", "position", "category",
                  "category_label", "phone", "hire_date", "status", "status_label", "electrical_safety_group",
                  "hourly_rate", "user", "username", "qualifications"]
        extra_kwargs = {"hourly_rate": {"min_value": 0}}

    def validate_phone(self, value):
        import re

        if value and not re.fullmatch(r"\+?[\d\s-]{9,20}", value):
            raise serializers.ValidationError("Telefon raqami noto'g'ri.")
        return value

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        # Maosh stavkasi va telefon — faqat kadrlar bo'limi va administrator uchun.
        if request is not None and not rbac.can_write(request.user, "hr"):
            data.pop("hourly_rate", None)
            data.pop("phone", None)
        return data


class EmployeeViewSet(HRBase):
    serializer_class = EmployeeSerializer
    audit_label = "Xodim"

    def get_queryset(self):
        qs = Employee.objects.select_related("department", "user").prefetch_related("qualifications")
        p = self.request.query_params
        if p.get("q"):
            qs = qs.filter(full_name__icontains=p["q"][:100])
        if p.get("category"):
            qs = qs.filter(category=p["category"])
        if p.get("department"):
            qs = qs.filter(department_id=p["department"])
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        return qs

    def destroy(self, request, *args, **kwargs):
        return Response({"detail": "Xodim o'chirilmaydi — ishdan bo'shatish buyrug'i orqali holatini o'zgartiring."},
                        status=status.HTTP_405_METHOD_NOT_ALLOWED)

    @action(detail=False, methods=["get"], url_path="on-shift")
    def on_shift(self, request):
        at = parse_dt(request.query_params.get("at"), timezone.now())
        day, code = service.current_shift_key(at)
        rows = service.on_shift(at)
        return Response({"date": day, "shift": code, "employees": [
            {"id": a.employee.id, "full_name": a.employee.full_name, "position": a.employee.position,
             "category": a.employee.category} for a in rows]})


class QualificationViewSet(HRBase):
    serializer_class = QualificationSerializer
    audit_label = "Malaka/ruxsatnoma"

    def get_queryset(self):
        qs = Qualification.objects.select_related("employee")
        p = self.request.query_params
        if p.get("employee"):
            qs = qs.filter(employee_id=p["employee"])
        if p.get("expiring") == "true":
            qs = qs.filter(expires_on__lte=date.today() + timedelta(days=30), employee__status="active")
        return qs

    @action(detail=False, methods=["get"])
    def kinds(self, request):
        from .models import QUALIFICATIONS

        return Response([{"code": c, "label": label} for c, label in QUALIFICATIONS])


class VacancySerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source="department.name", read_only=True)
    candidates_count = serializers.IntegerField(source="candidates.count", read_only=True)

    class Meta:
        model = Vacancy
        fields = ["id", "title", "department", "department_name", "category", "opened_on", "is_open",
                  "requirements", "candidates_count"]


class VacancyViewSet(HRBase):
    serializer_class = VacancySerializer
    queryset = Vacancy.objects.select_related("department").prefetch_related("candidates")
    audit_label = "Vakansiya"


class CandidateSerializer(serializers.ModelSerializer):
    stage_label = serializers.CharField(source="get_stage_display", read_only=True)
    vacancy_title = serializers.CharField(source="vacancy.title", read_only=True)

    class Meta:
        model = Candidate
        fields = ["id", "vacancy", "vacancy_title", "full_name", "phone", "stage", "stage_label", "notes", "employee",
                  "created_at"]
        read_only_fields = ["employee"]


def _next_order_number(prefix: str) -> str:
    year = timezone.localtime().year
    n = HROrder.objects.filter(number__startswith=f"{prefix}-{year}-").count() + 1
    return f"{prefix}-{year}-{n:04d}"


class CandidateViewSet(HRBase):
    serializer_class = CandidateSerializer
    audit_label = "Nomzod"

    def get_queryset(self):
        qs = Candidate.objects.select_related("vacancy")
        if self.request.query_params.get("vacancy"):
            qs = qs.filter(vacancy_id=self.request.query_params["vacancy"])
        return qs

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def hire(self, request, pk=None):
        """Nomzodni ishga qabul qilish: xodim kartochkasi va qabul buyrug'i yaratiladi."""
        cand = self.get_object()
        if cand.stage == "hired":
            raise ValidationError("Nomzod allaqachon qabul qilingan.")
        personnel_no = str(request.data.get("personnel_no", "")).strip()[:12]
        hire_date = parse_dt(request.data.get("hire_date"))
        if not personnel_no or Employee.objects.filter(personnel_no=personnel_no).exists():
            raise ValidationError({"personnel_no": "Tabel raqami bo'sh yoki band."})
        if hire_date is None:
            raise ValidationError({"hire_date": "Qabul sanasi kiritilishi shart."})
        emp = Employee.objects.create(personnel_no=personnel_no, full_name=cand.full_name,
                                      department=cand.vacancy.department, position=cand.vacancy.title,
                                      category=cand.vacancy.category, phone=cand.phone,
                                      hire_date=timezone.localtime(hire_date).date())
        order = HROrder.objects.create(number=_next_order_number("QB"), kind="hire", employee=emp,
                                       date=emp.hire_date, created_by=request.user,
                                       text=f"{emp.full_name} {emp.department.name} bo'limiga {emp.position} "
                                            f"lavozimiga ishga qabul qilinsin.")
        cand.stage = "hired"
        cand.employee = emp
        cand.save(update_fields=["stage", "employee"])
        audit.log(action="hire", module="hr", summary=f"Ishga qabul: {emp.full_name}, buyruq {order.number}",
                  request=request, obj=emp)
        return Response({"employee_id": emp.id, "order": order.number})


class HROrderSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)

    class Meta:
        model = HROrder
        fields = ["id", "number", "kind", "kind_label", "employee", "employee_name", "date", "text", "created_at"]
        read_only_fields = ["number"]


class HROrderViewSet(HRBase):
    serializer_class = HROrderSerializer
    queryset = HROrder.objects.select_related("employee")
    http_method_names = ["get", "post"]
    audit_label = "Buyruq"

    def perform_create(self, serializer):
        prefix = {"hire": "QB", "transfer": "OT", "dismissal": "BO", "leave": "TT", "discipline": "IC"}
        kind = serializer.validated_data["kind"]
        with transaction.atomic():
            order = serializer.save(number=_next_order_number(prefix[kind]), created_by=self.request.user)
            if kind == "dismissal":
                order.employee.status = "dismissed"
                order.employee.save(update_fields=["status"])
                if order.employee.user_id:
                    order.employee.user.is_active = False
                    order.employee.user.save(update_fields=["is_active"])
            elif kind == "leave":
                order.employee.status = "leave"
                order.employee.save(update_fields=["status"])
        audit.log(action="create", module="hr", summary=f"Buyruq {order.number}: {order.get_kind_display()} — "
                                                         f"{order.employee.full_name}", request=self.request, obj=order)


class ShiftSerializer(serializers.ModelSerializer):
    class Meta:
        model = Shift
        fields = ["id", "code", "name", "start_time", "hours"]


class ShiftViewSet(HRBase):
    serializer_class = ShiftSerializer
    queryset = Shift.objects.all()
    pagination_class = None
    http_method_names = ["get"]


class AssignmentSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_category = serializers.CharField(source="employee.category", read_only=True)
    shift_code = serializers.CharField(source="shift.code", read_only=True)
    replaced_employee_name = serializers.CharField(source="replaced_employee.full_name", read_only=True, default=None)

    class Meta:
        model = ShiftAssignment
        fields = ["id", "employee", "employee_name", "employee_category", "date", "shift", "shift_code",
                  "replaced_employee", "replaced_employee_name", "note"]
        read_only_fields = ["replaced_employee"]

    def validate(self, attrs):
        emp = attrs.get("employee", getattr(self.instance, "employee", None))
        day = attrs.get("date", getattr(self.instance, "date", None))
        shift = attrs.get("shift", getattr(self.instance, "shift", None))
        if emp and emp.status != "active":
            raise serializers.ValidationError({"employee": "Xodim faol emas (ta'til yoki ishdan bo'shagan)."})
        if emp and day and shift and shift.code == "D":
            prev_night = ShiftAssignment.objects.filter(employee=emp, date=day - timedelta(days=1), shift__code="N")
            if self.instance:
                prev_night = prev_night.exclude(pk=self.instance.pk)
            if prev_night.exists():
                raise serializers.ValidationError("Tungi smenadan keyin darhol kunduzgi smenaga qo'yib bo'lmaydi "
                                                  "(dam olish talab qilinadi).")
        return attrs


class AssignmentViewSet(HRBase):
    serializer_class = AssignmentSerializer
    audit_label = "Smena"
    pagination_class = None

    def get_queryset(self):
        qs = ShiftAssignment.objects.select_related("employee", "shift", "replaced_employee")
        start = parse_dt(self.request.query_params.get("from"))
        end = parse_dt(self.request.query_params.get("to"))
        today = timezone.localdate()
        start_d = timezone.localtime(start).date() if start else today - timedelta(days=today.weekday())
        end_d = timezone.localtime(end).date() if end else start_d + timedelta(days=13)
        if (end_d - start_d).days > 62:
            end_d = start_d + timedelta(days=62)
        return qs.filter(date__gte=start_d, date__lte=end_d)

    @action(detail=True, methods=["post"])
    def replace(self, request, pk=None):
        """Smenada almashtirish: boshqa xodimni qo'yish, sababi bilan."""
        a = self.get_object()
        reason = str(request.data.get("reason", "")).strip()[:200]
        try:
            new_emp = Employee.objects.get(pk=int(request.data.get("employee", 0)), status="active")
        except (Employee.DoesNotExist, ValueError, TypeError):
            raise ValidationError({"employee": "Xodim topilmadi yoki faol emas."})
        if len(reason) < 5:
            raise ValidationError({"reason": "Almashtirish sababini kiriting."})
        if ShiftAssignment.objects.filter(employee=new_emp, date=a.date).exclude(pk=a.pk).exists():
            raise ValidationError({"employee": "Bu xodim shu kuni boshqa smenada."})
        old = a.employee
        a.replaced_employee = old
        a.employee = new_emp
        a.note = reason
        a.save()
        audit.log(action="shift_replace", module="hr",
                  summary=f"{a.date} {a.shift.name}: {old.full_name} → {new_emp.full_name}", request=request, obj=a,
                  changes={"reason": reason})
        return Response(AssignmentSerializer(a).data)


class HolidaySerializer(serializers.ModelSerializer):
    class Meta:
        model = Holiday
        fields = ["id", "date", "name"]


class HolidayViewSet(HRBase):
    serializer_class = HolidaySerializer
    queryset = Holiday.objects.order_by("date")
    pagination_class = None
    audit_label = "Bayram kuni"


class TimesheetSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    personnel_no = serializers.CharField(source="employee.personnel_no", read_only=True)
    approved_by_name = serializers.CharField(source="approved_by.full_name", read_only=True, default=None)

    class Meta:
        model = TimesheetEntry
        fields = ["id", "employee", "employee_name", "personnel_no", "date", "first_in", "last_out", "worked_hours",
                  "night_hours", "holiday_hours", "overtime_hours", "late_minutes", "absent", "open_session",
                  "status", "approved_by_name", "approved_at", "note"]
        read_only_fields = [f for f in fields if f not in ("worked_hours", "night_hours", "holiday_hours", "note")]
        extra_kwargs = {"worked_hours": {"min_value": 0, "max_value": 24}, "night_hours": {"min_value": 0, "max_value": 24},
                        "holiday_hours": {"min_value": 0, "max_value": 24}}


class TimesheetViewSet(HRBase):
    serializer_class = TimesheetSerializer
    http_method_names = ["get", "patch", "post"]
    audit_label = "Tabel"
    pagination_class = None

    def get_queryset(self):
        qs = TimesheetEntry.objects.select_related("employee", "approved_by")
        month = self.request.query_params.get("month")
        today = timezone.localdate()
        try:
            y, m = (int(month[:4]), int(month[5:7])) if month else (today.year, today.month)
        except ValueError:
            y, m = today.year, today.month
        qs = qs.filter(date__year=y, date__month=m)
        if self.request.query_params.get("employee"):
            qs = qs.filter(employee_id=self.request.query_params["employee"])
        return qs

    def perform_update(self, serializer):
        if serializer.instance.status == "approved":
            raise ValidationError("Tasdiqlangan tabelni o'zgartirib bo'lmaydi.")
        if not serializer.validated_data.get("note") and set(serializer.validated_data) - {"note"}:
            raise ValidationError({"note": "Qo'lda tuzatish uchun izoh (sabab) majburiy."})
        if "worked_hours" in serializer.validated_data:
            # Soatlar qo'lda tuzatildi — chiqish qayd etilmagani muammosi hal qilingan deb hisoblanadi
            serializer.validated_data["open_session"] = False
        super().perform_update(serializer)

    @action(detail=False, methods=["post"])
    def generate(self, request):
        start = parse_dt(request.data.get("from"))
        end = parse_dt(request.data.get("to"), start)
        if not start or (end - start).days > 31 or end < start:
            raise ValidationError("Davr noto'g'ri (ko'pi bilan 31 kun).")
        d = timezone.localtime(start).date()
        last = min(timezone.localtime(end).date(), timezone.localdate())
        total = 0
        while d <= last:
            total += service.generate_timesheet(d)
            d += timedelta(days=1)
        audit.log(action="generate", module="hr", summary=f"Tabel SKUD ma'lumotidan shakllantirildi ({total} yozuv)",
                  request=request)
        return Response({"generated": total})

    @action(detail=False, methods=["post"])
    def approve(self, request):
        if request.user.role not in rbac.TIMESHEET_APPROVERS:
            raise ValidationError("Tabelni faqat kadrlar bo'limi tasdiqlaydi.")
        ids = request.data.get("ids")
        if not isinstance(ids, list) or not ids or len(ids) > 5000:
            raise ValidationError({"ids": "Yozuvlar ro'yxati noto'g'ri."})
        qs = TimesheetEntry.objects.filter(id__in=[int(i) for i in ids if str(i).isdigit()], status="draft")
        open_rows = qs.filter(open_session=True).count()
        if open_rows:
            raise ValidationError(f"{open_rows} ta yozuvda chiqish qayd etilmagan. Avval ularni tuzating.")
        n = qs.update(status="approved", approved_by=request.user, approved_at=timezone.now())
        audit.log(action="approve", module="hr", summary=f"Tabel tasdiqlandi: {n} yozuv", request=request)
        return Response({"approved": n})

    @action(detail=False, methods=["get"], url_path="payroll-export")
    def payroll_export(self, request):
        month = request.query_params.get("month", "")
        try:
            y, m = int(month[:4]), int(month[5:7])
        except ValueError:
            raise ValidationError({"month": "Oy YYYY-MM formatida bo'lishi kerak."})
        drafts = TimesheetEntry.objects.filter(date__year=y, date__month=m, status="draft").count()
        if drafts and request.query_params.get("force") != "true":
            return Response({"detail": f"{drafts} ta tabel yozuvi hali tasdiqlanmagan.", "drafts": drafts},
                            status=status.HTTP_409_CONFLICT)
        content, n = service.payroll_csv(y, m)
        audit.log(action="export", module="hr", summary=f"Maosh uchun ma'lumot eksport qilindi: {y}-{m:02d} ({n} xodim)",
                  request=request)
        resp = HttpResponse(content.encode("utf-8-sig"), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="maosh-{y}-{m:02d}.csv"'
        return resp


class DisciplineSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    measure_label = serializers.CharField(source="get_measure_display", read_only=True)

    class Meta:
        model = DisciplinaryRecord
        fields = ["id", "employee", "employee_name", "date", "kind", "kind_label", "description", "measure",
                  "measure_label", "auto", "created_at"]
        read_only_fields = ["auto"]


class DisciplineViewSet(HRBase):
    serializer_class = DisciplineSerializer
    audit_label = "Intizom yozuvi"
    http_method_names = ["get", "post", "patch"]

    def get_queryset(self):
        qs = DisciplinaryRecord.objects.select_related("employee")
        if self.request.query_params.get("employee"):
            qs = qs.filter(employee_id=self.request.query_params["employee"])
        return qs


def _expired_employee_count(today) -> int:
    """Kamida bitta turdagi ruxsatnomasi muddati o'tgan va yangilanmagan faol xodimlar soni."""
    expired = set()
    for q in Qualification.objects.filter(expires_on__lt=today, employee__status="active"):
        renewed = Qualification.objects.filter(employee_id=q.employee_id, kind=q.kind, expires_on__gte=today).exists()
        if not renewed:
            expired.add(q.employee_id)
    return len(expired)


@api_view(["GET"])
@permission_classes([read_permission("hr")])
def hr_summary(request):
    today = date.today()
    active = Employee.objects.filter(status="active")
    return Response({
        "employees_active": active.count(),
        "on_leave": Employee.objects.filter(status="leave").count(),
        "on_shift_now": service.on_shift(timezone.now()).count(),
        "qualifications_expiring": Qualification.objects.filter(
            expires_on__gte=today, expires_on__lte=today + timedelta(days=30), employee__status="active").count(),
        "qualifications_expired": _expired_employee_count(today),
        "timesheet_drafts": TimesheetEntry.objects.filter(status="draft", date__lt=today).count(),
        "open_vacancies": Vacancy.objects.filter(is_open=True).count(),
    })
