from celery import shared_task

from . import channels
from .models import SEVERITY_RANK, Alert, NotificationDelivery, NotificationRecipient


def format_message(alert: Alert) -> str:
    level = {"critical": "AVARIYA", "warning": "OGOHLANTIRISH", "info": "MA'LUMOT"}[alert.severity]
    sim = " [simulyatsiya]" if alert.simulated else ""
    return f"GidroNazorat · {level}{sim}\n{alert.title}\n{alert.message}".strip()


@shared_task
def deliver_alert(alert_id: int):
    alert = Alert.objects.filter(pk=alert_id).first()
    if alert is None:
        return
    text = format_message(alert)
    for r in NotificationRecipient.objects.filter(active=True):
        if alert.module not in (r.modules or []):
            continue
        if SEVERITY_RANK[alert.severity] < SEVERITY_RANK[r.min_severity]:
            continue
        sender = channels.send_telegram if r.channel == "telegram" else channels.send_sms
        status, detail = sender(r.address, text)
        NotificationDelivery.objects.create(alert=alert, channel=r.channel, recipient_name=r.name,
                                            address_masked=r.masked_address, status=status, detail=detail)
