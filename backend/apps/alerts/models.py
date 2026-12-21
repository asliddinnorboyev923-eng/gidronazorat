from django.conf import settings
from django.db import models

SEVERITIES = [("info", "Ma'lumot"), ("warning", "Ogohlantirish"), ("critical", "Avariya")]
SEVERITY_RANK = {"info": 0, "warning": 1, "critical": 2}
MODULE_CHOICES = [
    ("scada", "SCADA"), ("energy", "ASKUYE"), ("maintenance", "EAM"), ("hr", "HRM"), ("access", "SKUD"),
]


class Alert(models.Model):
    """Umumiy ogohlantirish markazi: barcha modullarning signallari shu yerda."""

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    last_seen_at = models.DateTimeField(auto_now=True)
    module = models.CharField(max_length=20, choices=MODULE_CHOICES, db_index=True)
    category = models.CharField(max_length=40)
    severity = models.CharField(max_length=10, choices=SEVERITIES, default="warning")
    title = models.CharField(max_length=200)
    message = models.TextField(blank=True)
    dedup_key = models.CharField(max_length=120, db_index=True)
    status = models.CharField(max_length=10, choices=[("active", "Faol"), ("cleared", "Bartaraf bo'lgan")],
                              default="active", db_index=True)
    cleared_at = models.DateTimeField(null=True, blank=True)
    occurrences = models.PositiveIntegerField(default=1)
    acknowledged = models.BooleanField(default=False, db_index=True)
    ack_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT,
                               related_name="acknowledged_alerts")
    ack_at = models.DateTimeField(null=True, blank=True)
    ack_comment = models.CharField(max_length=300, blank=True)
    data = models.JSONField(default=dict, blank=True)
    simulated = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["module", "status", "acknowledged"])]

    def __str__(self):
        return f"[{self.severity}] {self.title}"

    @property
    def response_seconds(self):
        if self.ack_at:
            return int((self.ack_at - self.created_at).total_seconds())
        return None


class NotificationRecipient(models.Model):
    CHANNELS = [("telegram", "Telegram"), ("sms", "SMS")]
    name = models.CharField(max_length=120)
    channel = models.CharField(max_length=10, choices=CHANNELS)
    address = models.CharField(max_length=64, help_text="Telegram chat ID yoki telefon raqami")
    modules = models.JSONField(default=list, help_text="Qaysi modullar xabarlari yuboriladi")
    min_severity = models.CharField(max_length=10, choices=SEVERITIES, default="warning")
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.channel})"

    @property
    def masked_address(self):
        a = self.address
        return a if len(a) <= 4 else "•" * (len(a) - 4) + a[-4:]


class NotificationDelivery(models.Model):
    alert = models.ForeignKey(Alert, on_delete=models.CASCADE, related_name="deliveries")
    channel = models.CharField(max_length=10)
    recipient_name = models.CharField(max_length=120)
    address_masked = models.CharField(max_length=64)
    status = models.CharField(max_length=10, choices=[("sent", "Yuborildi"), ("failed", "Xato"),
                                                      ("skipped", "Sozlanmagan")])
    detail = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
