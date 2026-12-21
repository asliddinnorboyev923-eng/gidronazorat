from django.conf import settings
from django.db import models


class Fault(models.Model):
    """Demo uchun nosozlik simulyatsiyasi (taklifning 10-bo'limi: «nosozlik simulyatsiyasi»).

    Faqat GN_SIMULATION_MODE=true bo'lganda va administrator tomonidan yoqiladi.
    """

    KINDS = [("bearing", "Podshipnik eskirishi"), ("imbalance", "Rotor muvozanati buzilishi"),
             ("cooling", "Moy sovutish nosozligi")]
    unit = models.ForeignKey("scada.Unit", on_delete=models.CASCADE, related_name="sim_faults")
    kind = models.CharField(max_length=10, choices=KINDS)
    started_at = models.DateTimeField()
    active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ["-started_at"]


class SimState(models.Model):
    """Simulyator holati (yagona yozuv)."""

    drift_start = models.DateTimeField(null=True, blank=True)
    last_tick = models.DateTimeField(null=True, blank=True)

    @classmethod
    def get(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj
