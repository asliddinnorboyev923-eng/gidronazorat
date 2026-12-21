from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from . import service


@shared_task
def qualification_expiry():
    return service.qualification_expiry_alerts()


@shared_task
def generate_yesterday_timesheet():
    yesterday = (timezone.localtime() - timedelta(days=1)).date()
    return service.generate_timesheet(yesterday)
