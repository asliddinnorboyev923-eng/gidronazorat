from django.conf import settings
from django.db import models

METER_KINDS = [("generation", "Generator (ishlab chiqarish)"), ("aux", "O'z ehtiyoji"),
               ("export", "Tarmoqqa uzatish")]


class Meter(models.Model):
    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=120)
    kind = models.CharField(max_length=12, choices=METER_KINDS)
    unit = models.ForeignKey("scada.Unit", null=True, blank=True, on_delete=models.SET_NULL, related_name="meters")
    serial = models.CharField(max_length=40)
    model_name = models.CharField(max_length=60, blank=True)
    accuracy_class = models.CharField(max_length=10, default="0.2S")
    certified = models.BooleanField("sertifikatlangan", default=True)
    verification_due = models.DateField("navbatdagi qiyoslash", null=True, blank=True)
    interval_min = models.PositiveSmallIntegerField(default=30)
    last_reading_at = models.DateTimeField(null=True, blank=True)
    is_simulated = models.BooleanField(default=True)

    class Meta:
        ordering = ["kind", "code"]

    def __str__(self):
        return f"{self.code} — {self.name}"


class MeterReading(models.Model):
    """30 daqiqalik interval yozuvi. O'zgartirish faqat ReadingCorrection orqali (audit bilan)."""

    SOURCES = [("auto", "Avtomatik"), ("backfill", "Qayta yuklangan"), ("corrected", "Tuzatilgan")]
    meter = models.ForeignKey(Meter, on_delete=models.CASCADE, related_name="readings")
    period_start = models.DateTimeField(db_index=True)
    active_kwh = models.FloatField()
    reactive_kvarh = models.FloatField(default=0)
    source = models.CharField(max_length=10, choices=SOURCES, default="auto")
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("meter", "period_start")]
        ordering = ["-period_start"]


class ReadingCorrection(models.Model):
    reading = models.ForeignKey(MeterReading, on_delete=models.PROTECT, related_name="corrections")
    old_kwh = models.FloatField()
    new_kwh = models.FloatField()
    reason = models.CharField(max_length=300)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)


class ProductionPlan(models.Model):
    date = models.DateField(unique=True)
    plan_mwh = models.FloatField()
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["date"]


class DispatchExport(models.Model):
    STATUSES = [("prepared", "Tayyorlangan"), ("sent", "Yuborilgan"), ("failed", "Xato")]
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT)
    period_start = models.DateTimeField()
    period_end = models.DateTimeField()
    status = models.CharField(max_length=10, choices=STATUSES, default="prepared")
    detail = models.CharField(max_length=300, blank=True)
    content = models.TextField()
    checksum = models.CharField(max_length=64)
    rows = models.PositiveIntegerField(default=0)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
