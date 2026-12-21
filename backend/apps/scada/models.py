from django.db import models

UNIT_STATES = [("running", "Ishlayapti"), ("warning", "Ogohlantirish"), ("alarm", "Avariya"),
               ("stopped", "To'xtagan"), ("no_data", "Ma'lumot yo'q")]
PARAM_STATES = [("normal", "Me'yorda"), ("warning", "Ogohlantirish"), ("alarm", "Avariya"), ("no_data", "Ma'lumot yo'q")]
CATEGORIES = [("electrical", "Elektr"), ("mechanical", "Mexanik"), ("thermal", "Issiqlik"), ("hydro", "Gidro")]


class Unit(models.Model):
    """Gidroagregat (turbina + generator)."""

    code = models.CharField(max_length=10, unique=True)
    name = models.CharField(max_length=100)
    rated_mw = models.FloatField()
    order = models.PositiveSmallIntegerField(default=0)
    state = models.CharField(max_length=10, choices=UNIT_STATES, default="no_data")
    state_since = models.DateTimeField(null=True, blank=True)
    last_data_at = models.DateTimeField(null=True, blank=True)
    operating_hours = models.FloatField(default=0)
    is_simulated = models.BooleanField(default=True)

    class Meta:
        ordering = ["order", "code"]

    def __str__(self):
        return self.code


class Parameter(models.Model):
    """O'lchanadigan parametr (teg). unit=None — stansiya darajasidagi (byef, suv sarfi)."""

    unit = models.ForeignKey(Unit, null=True, blank=True, on_delete=models.CASCADE, related_name="parameters")
    code = models.CharField(max_length=30)
    name = models.CharField(max_length=80)
    uom = models.CharField("o'lchov birligi", max_length=15)
    category = models.CharField(max_length=12, choices=CATEGORIES)
    decimals = models.PositiveSmallIntegerField(default=1)
    alarm_low = models.FloatField(null=True, blank=True)
    warn_low = models.FloatField(null=True, blank=True)
    warn_high = models.FloatField(null=True, blank=True)
    alarm_high = models.FloatField(null=True, blank=True)
    check_when_stopped = models.BooleanField(default=True)
    order = models.PositiveSmallIntegerField(default=0)
    last_value = models.FloatField(null=True, blank=True)
    last_ts = models.DateTimeField(null=True, blank=True)
    last_state = models.CharField(max_length=10, choices=PARAM_STATES, default="no_data")
    source_address = models.CharField("shlyuz manzili", max_length=120, blank=True,
                                      help_text="Masalan: modbus://10.0.1.11/40001 — 0-bosqichda aniqlanadi")

    class Meta:
        ordering = ["unit__order", "order"]
        unique_together = [("unit", "code")]

    def __str__(self):
        return f"{self.unit.code if self.unit else 'GES'} · {self.name}"


class Measurement(models.Model):
    """O'lchovlar tarixi. TimescaleDB mavjud bo'lsa hypertable'ga aylantiriladi (0002 migratsiya)."""

    parameter = models.ForeignKey(Parameter, on_delete=models.CASCADE, related_name="measurements")
    ts = models.DateTimeField(db_index=True)
    value = models.FloatField()
    quality = models.CharField(max_length=10, default="good")  # good / bad / simulated

    class Meta:
        indexes = [models.Index(fields=["parameter", "-ts"])]


class UnitStateChange(models.Model):
    unit = models.ForeignKey(Unit, on_delete=models.CASCADE, related_name="state_changes")
    ts = models.DateTimeField(db_index=True)
    state = models.CharField(max_length=10, choices=UNIT_STATES)

    class Meta:
        ordering = ["-ts"]


class GatewayClient(models.Model):
    """Ma'lumot yig'ish shlyuzi (2-qatlam). Kalit bazada faqat SHA-256 xesh ko'rinishida saqlanadi."""

    name = models.CharField(max_length=80)
    key_hash = models.CharField(max_length=64, unique=True)
    key_prefix = models.CharField(max_length=8)
    active = models.BooleanField(default=True)
    last_seen = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name
