from celery import shared_task

from . import service


@shared_task
def ppr_reminders():
    return service.ppr_reminders()


@shared_task
def stock_check():
    return service.stock_check()
