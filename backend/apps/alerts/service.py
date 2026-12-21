from __future__ import annotations

from django.db import transaction
from django.utils import timezone

from .models import SEVERITY_RANK, Alert


def raise_alert(*, module: str, category: str, title: str, dedup_key: str, message: str = "",
                severity: str = "warning", data: dict | None = None, simulated: bool = False) -> tuple[Alert, bool]:
    """Ogohlantirish yaratadi yoki mavjud faol ogohlantirishni yangilaydi.

    Qaytaradi: (alert, notify) — notify=True bo'lsa xabar kanallariga yuborilishi kerak
    (yangi ogohlantirish yoki darajasi oshgan).
    """
    with transaction.atomic():
        alert = (Alert.objects.select_for_update()
                 .filter(dedup_key=dedup_key).exclude(status="cleared", acknowledged=True)
                 .order_by("-created_at").first())
        if alert is None:
            alert = Alert.objects.create(module=module, category=category, title=title, message=message,
                                         severity=severity, dedup_key=dedup_key, data=data or {}, simulated=simulated)
            notify = True
        else:
            notify = False
            escalated = SEVERITY_RANK[severity] > SEVERITY_RANK[alert.severity]
            if alert.status == "cleared":
                alert.status = "active"
                alert.cleared_at = None
                alert.occurrences += 1
                notify = True
            if escalated:
                alert.severity = severity
                alert.acknowledged = False  # daraja oshdi — qayta tasdiqlash talab qilinadi
                alert.ack_by = None
                alert.ack_at = None
                notify = True
            alert.title = title
            alert.message = message
            if data:
                alert.data = {**alert.data, **data}
            alert.save()
    if notify:
        from .tasks import deliver_alert

        transaction.on_commit(lambda: deliver_alert.delay(alert.id))
    return alert, notify


def clear_alert(dedup_key: str) -> Alert | None:
    alert = Alert.objects.filter(dedup_key=dedup_key, status="active").order_by("-created_at").first()
    if alert:
        alert.status = "cleared"
        alert.cleared_at = timezone.now()
        alert.save(update_fields=["status", "cleared_at", "last_seen_at"])
    return alert


def acknowledge(alert: Alert, user, comment: str = "") -> Alert:
    if alert.acknowledged:
        return alert
    alert.acknowledged = True
    alert.ack_by = user
    alert.ack_at = timezone.now()
    alert.ack_comment = comment[:300]
    alert.save(update_fields=["acknowledged", "ack_by", "ack_at", "ack_comment", "last_seen_at"])
    return alert
