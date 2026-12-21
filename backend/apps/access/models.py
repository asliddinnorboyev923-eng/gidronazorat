from django.conf import settings
from django.db import models

from apps.hr.models import CATEGORIES, QUALIFICATIONS


class Zone(models.Model):
    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=100)
    is_perimeter = models.BooleanField("hudud chegarasi (tabel uchun)", default=False)
    hazardous = models.BooleanField("xavfli zona", default=False)
    required_qualification = models.CharField(max_length=20, choices=QUALIFICATIONS, blank=True)
    capacity = models.PositiveIntegerField(null=True, blank=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "name"]

    def __str__(self):
        return self.name


class Device(models.Model):
    KINDS = [("turnstile", "Turniket"), ("card", "Karta o'quvchi"), ("qr", "QR terminal"), ("face", "Face ID")]
    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=100)
    zone = models.ForeignKey(Zone, on_delete=models.PROTECT, related_name="devices")
    kind = models.CharField(max_length=10, choices=KINDS)
    key_hash = models.CharField(max_length=64, unique=True)
    key_prefix = models.CharField(max_length=8)
    active = models.BooleanField(default=True)
    last_seen = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["zone__order", "code"]


class ZoneRule(models.Model):
    """Lavozim toifasi bo'yicha doimiy ruxsat (masalan, ekspluatatsiya xodimlari — boshqaruv xonasi)."""

    zone = models.ForeignKey(Zone, on_delete=models.CASCADE, related_name="rules")
    category = models.CharField(max_length=15, choices=CATEGORIES)

    class Meta:
        unique_together = [("zone", "category")]


class AccessGrant(models.Model):
    """Xodimga individual yoki vaqtinchalik ruxsat (masalan, naryad bo'yicha mashina zaliga)."""

    SOURCES = [("manual", "Qo'lda"), ("work_order", "Naryad bo'yicha")]
    zone = models.ForeignKey(Zone, on_delete=models.CASCADE, related_name="grants")
    employee = models.ForeignKey("hr.Employee", on_delete=models.CASCADE, related_name="access_grants")
    valid_from = models.DateTimeField()
    valid_to = models.DateTimeField()
    source = models.CharField(max_length=12, choices=SOURCES, default="manual")
    work_order = models.ForeignKey("maintenance.WorkOrder", null=True, blank=True, on_delete=models.CASCADE,
                                   related_name="access_grants")
    reason = models.CharField(max_length=200)
    revoked = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-valid_from"]


class VisitorPass(models.Model):
    number = models.CharField(max_length=20, unique=True)
    full_name = models.CharField(max_length=150)
    organization = models.CharField(max_length=150)
    purpose = models.CharField(max_length=200)
    is_contractor = models.BooleanField("pudratchi", default=False)
    host = models.ForeignKey("hr.Employee", on_delete=models.PROTECT, related_name="hosted_visitors")
    zones = models.ManyToManyField(Zone)
    valid_from = models.DateTimeField()
    valid_to = models.DateTimeField()
    revoked = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-valid_from"]

    def __str__(self):
        return f"{self.number} {self.full_name}"


class Credential(models.Model):
    """Karta UID / QR token / yuz shabloni identifikatori. Bazada faqat xesh saqlanadi."""

    KINDS = [("card", "Karta"), ("qr", "QR"), ("face", "Face ID")]
    kind = models.CharField(max_length=5, choices=KINDS)
    identifier_hash = models.CharField(max_length=64, unique=True)
    hint = models.CharField(max_length=8, help_text="Ko'rsatish uchun oxirgi 4 belgi")
    employee = models.ForeignKey("hr.Employee", null=True, blank=True, on_delete=models.CASCADE,
                                 related_name="credentials")
    visitor_pass = models.ForeignKey(VisitorPass, null=True, blank=True, on_delete=models.CASCADE,
                                     related_name="credentials")
    active = models.BooleanField(default=True)
    issued_at = models.DateTimeField(auto_now_add=True)


class AccessEvent(models.Model):
    ts = models.DateTimeField(db_index=True)
    device = models.ForeignKey(Device, null=True, blank=True, on_delete=models.SET_NULL)
    zone = models.ForeignKey(Zone, on_delete=models.PROTECT, related_name="events")
    direction = models.CharField(max_length=3, choices=[("in", "Kirish"), ("out", "Chiqish")])
    employee = models.ForeignKey("hr.Employee", null=True, blank=True, on_delete=models.SET_NULL,
                                 related_name="access_events")
    visitor_pass = models.ForeignKey(VisitorPass, null=True, blank=True, on_delete=models.SET_NULL,
                                     related_name="events")
    credential_hint = models.CharField(max_length=8, blank=True)
    granted = models.BooleanField()
    reason = models.CharField(max_length=30)
    reason_text = models.CharField(max_length=200)
    simulated = models.BooleanField(default=False)

    class Meta:
        ordering = ["-ts"]
        indexes = [models.Index(fields=["employee", "ts"]), models.Index(fields=["zone", "ts"])]
