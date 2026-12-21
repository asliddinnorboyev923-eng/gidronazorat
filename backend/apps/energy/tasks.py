from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from . import service


@shared_task
def check_gaps():
    return service.check_gaps()


@shared_task
def scada_meter_check():
    now = timezone.localtime()
    day_end = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return service.scada_meter_check(day_end - timedelta(days=1), day_end)
