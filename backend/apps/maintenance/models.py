from datetime import timedelta

from django.conf import settings
from django.db import models
from django.db.models import Sum
from django.utils import timezone

from apps.core.files import defect_photo_path, equipment_doc_path, private_storage
from apps.hr.models import QUALIFICATIONS


class Equipment(models.Model):
    KINDS = [("unit", "Gidroagregat"), ("turbine", "Turbina"), ("generator", "Generator"),
             ("transformer", "Transformator"), ("switchgear", "Taqsimlash qurilmasi"), ("gate", "Zatvor"),
             ("pump", "Nasos"), ("auxiliary", "Yordamchi uskuna")]
    STATUSES = [("in_service", "Ishda"), ("under_repair", "Ta'mirda"), ("reserve", "Zaxirada"),
                ("decommissioned", "Hisobdan chiqarilgan")]
    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=150)
    kind = models.CharField(max_length=12, choices=KINDS)
    location = models.CharField(max_length=100)
    scada_unit = models.ForeignKey("scada.Unit", null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name="equipment")
    manufacturer = models.CharField(max_length=100, blank=True)
    model_name = models.CharField(max_length=100, blank=True)
    serial = models.CharField(max_length=60, blank=True)
    commissioned_on = models.DateField(null=True, blank=True)
    operating_hours = models.FloatField(default=0)
    status = models.CharField(max_length=15, choices=STATUSES, default="in_service")
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["code"]
        verbose_name = "uskuna"

    def __str__(self):
        return f"{self.code} {self.name}"


class EquipmentDocument(models.Model):
    equipment = models.ForeignKey(Equipment, on_delete=models.CASCADE, related_name="documents")
    title = models.CharField(max_length=150)
    file = models.FileField(storage=private_storage, upload_to=equipment_doc_path)
    sha256 = models.CharField(max_length=64)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    uploaded_at = models.DateTimeField(auto_now_add=True)


class MaintenancePlan(models.Model):
    """PPR — rejali profilaktik ta'mir: ishlagan soat yoki kalendar bo'yicha."""

    TRIGGERS = [("hours", "Ishlagan soat bo'yicha"), ("calendar", "Kalendar bo'yicha")]
    equipment = models.ForeignKey(Equipment, on_delete=models.CASCADE, related_name="plans")
    title = models.CharField(max_length=150)
    trigger = models.CharField(max_length=10, choices=TRIGGERS)
    interval_hours = models.PositiveIntegerField(null=True, blank=True)
    interval_days = models.PositiveIntegerField(null=True, blank=True)
    last_done_at = models.DateTimeField(null=True, blank=True)
    last_done_hours = models.FloatField(default=0)
    required_qualification = models.CharField(max_length=20, choices=QUALIFICATIONS, blank=True)
    estimated_hours = models.FloatField(default=4)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["equipment__code", "title"]
        verbose_name = "PPR rejasi"

    def __str__(self):
        return f"{self.equipment.code}: {self.title}"

    def due_info(self) -> dict:
        now = timezone.now()
        if self.trigger == "hours" and self.interval_hours:
            next_hours = self.last_done_hours + self.interval_hours
            left = next_hours - self.equipment.operating_hours
            # Ishlagan soat bo'yicha taxminiy sana: so'nggi 30 kunlik o'rtacha ish yuklamasi ~ 20 soat/kun
            est_date = now + timedelta(hours=max(0.0, left) * 24 / 20)
            status = "overdue" if left <= 0 else ("due_soon" if left <= self.interval_hours * 0.05 else "ok")
            return {"next_due_hours": round(next_hours, 1), "hours_left": round(left, 1),
                    "next_due_date": est_date, "status": status}
        if self.interval_days:
            base = self.last_done_at or now
            due = base + timedelta(days=self.interval_days)
            days_left = (due - now).total_seconds() / 86400
            status = "overdue" if days_left < 0 else ("due_soon" if days_left <= 7 else "ok")
            return {"next_due_hours": None, "hours_left": None, "next_due_date": due,
                    "days_left": round(days_left, 1), "status": status}
        return {"status": "ok", "next_due_date": None}


class SparePart(models.Model):
    code = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=150)
    uom = models.CharField(max_length=10, default="dona")
    quantity = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    min_quantity = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    unit_cost = models.DecimalField("narxi, so'm", max_digits=14, decimal_places=2, default=0)
    lead_time_days = models.PositiveIntegerField("yetkazib berish muddati, kun", default=14)
    location = models.CharField(max_length=60, blank=True)
    tags = models.CharField(max_length=120, blank=True, help_text="Qidiruv uchun kalit so'zlar (masalan: podshipnik)")

    class Meta:
        ordering = ["name"]
        verbose_name = "ehtiyot qism"

    def __str__(self):
        return f"{self.code} {self.name}"

    @property
    def reserved(self):
        return (WorkOrderPart.objects.filter(part=self, work_order__status__in=WorkOrder.OPEN_STATUSES)
                .aggregate(v=Sum("quantity_planned"))["v"] or 0)

    @property
    def available(self):
        return self.quantity - self.reserved


class StockMovement(models.Model):
    KINDS = [("receipt", "Kirim"), ("issue", "Chiqim (naryad)"), ("adjust", "Inventarizatsiya")]
    part = models.ForeignKey(SparePart, on_delete=models.PROTECT, related_name="movements")
    delta = models.DecimalField(max_digits=12, decimal_places=2)
    kind = models.CharField(max_length=10, choices=KINDS)
    work_order = models.ForeignKey("WorkOrder", null=True, blank=True, on_delete=models.PROTECT)
    note = models.CharField(max_length=200, blank=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT)
    ts = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-ts"]


class Defect(models.Model):
    SEVERITIES = [("low", "Past"), ("medium", "O'rta"), ("high", "Yuqori"), ("critical", "Kritik")]
    STATUSES = [("open", "Ochiq"), ("in_work", "Ishda"), ("resolved", "Bartaraf etilgan"), ("rejected", "Rad etilgan")]
    SOURCES = [("manual", "Qo'lda"), ("scada", "SCADA avariyasi"), ("ai", "AI prognoz")]
    number = models.CharField(max_length=20, unique=True)
    equipment = models.ForeignKey(Equipment, on_delete=models.PROTECT, related_name="defects")
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    severity = models.CharField(max_length=10, choices=SEVERITIES, default="medium")
    status = models.CharField(max_length=10, choices=STATUSES, default="open")
    source = models.CharField(max_length=10, choices=SOURCES, default="manual")
    photo = models.ImageField(storage=private_storage, upload_to=defect_photo_path, null=True, blank=True)
    reported_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT)
    reported_at = models.DateTimeField(auto_now_add=True)
    alert = models.ForeignKey("alerts.Alert", null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ["-reported_at"]
        verbose_name = "nuqson"

    def __str__(self):
        return f"{self.number} {self.title}"


class WorkOrder(models.Model):
    KINDS = [("planned", "Rejali (PPR)"), ("corrective", "Nuqson bo'yicha"), ("emergency", "Avariyaviy")]
    STATUSES = [("open", "Ochiq"), ("assigned", "Tayinlangan"), ("in_progress", "Bajarilmoqda"),
                ("done", "Bajarildi"), ("closed", "Yopilgan"), ("cancelled", "Bekor qilingan")]
    OPEN_STATUSES = ("open", "assigned", "in_progress", "done")
    PRIORITIES = [("low", "Past"), ("normal", "Oddiy"), ("high", "Yuqori"), ("urgent", "Shoshilinch")]
    number = models.CharField(max_length=20, unique=True)
    title = models.CharField(max_length=200)
    kind = models.CharField(max_length=12, choices=KINDS)
    priority = models.CharField(max_length=10, choices=PRIORITIES, default="normal")
    status = models.CharField(max_length=12, choices=STATUSES, default="open", db_index=True)
    equipment = models.ForeignKey(Equipment, on_delete=models.PROTECT, related_name="work_orders")
    defect = models.ForeignKey(Defect, null=True, blank=True, on_delete=models.SET_NULL, related_name="work_orders")
    plan = models.ForeignKey(MaintenancePlan, null=True, blank=True, on_delete=models.SET_NULL,
                             related_name="work_orders")
    alert = models.ForeignKey("alerts.Alert", null=True, blank=True, on_delete=models.SET_NULL)
    description = models.TextField(blank=True)
    required_qualification = models.CharField(max_length=20, choices=QUALIFICATIONS, blank=True)
    assignee = models.ForeignKey("hr.Employee", null=True, blank=True, on_delete=models.PROTECT,
                                 related_name="work_orders")
    planned_start = models.DateTimeField(null=True, blank=True)
    due_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    labor_hours = models.FloatField(default=0)
    completion_notes = models.TextField(blank=True)
    downtime_start = models.DateTimeField(null=True, blank=True)
    downtime_end = models.DateTimeField(null=True, blank=True)
    energy_loss_mwh = models.FloatField(null=True, blank=True)
    energy_loss_uzs = models.FloatField(null=True, blank=True)
    parts_cost = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    labor_cost = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT,
                                   related_name="created_work_orders")
    created_at = models.DateTimeField(auto_now_add=True)
    source = models.CharField(max_length=10, choices=[("manual", "Qo'lda"), ("ppr", "PPR"), ("scada", "SCADA")],
                              default="manual")

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "naryad"

    def __str__(self):
        return f"{self.number} {self.title}"


class WorkOrderPart(models.Model):
    work_order = models.ForeignKey(WorkOrder, on_delete=models.CASCADE, related_name="parts")
    part = models.ForeignKey(SparePart, on_delete=models.PROTECT)
    quantity_planned = models.DecimalField(max_digits=12, decimal_places=2)
    quantity_used = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)

    class Meta:
        unique_together = [("work_order", "part")]


class WorkOrderEvent(models.Model):
    """Naryad hodisalar zanjiri: qaysi modul nima qildi (5-bo'lim ssenariysi uchun)."""

    MODULES = [("scada", "SCADA"), ("ai", "AI tahlil"), ("eam", "EAM"), ("hrm", "HRM"), ("skud", "SKUD"),
               ("askuye", "ASKUYE"), ("user", "Foydalanuvchi")]
    work_order = models.ForeignKey(WorkOrder, on_delete=models.CASCADE, related_name="events")
    ts = models.DateTimeField(auto_now_add=True)
    module = models.CharField(max_length=10, choices=MODULES)
    text = models.CharField(max_length=400)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ["ts", "id"]
