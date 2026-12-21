from celery import shared_task
from django.conf import settings
from django.core.cache import cache


@shared_task(ignore_result=True)
def tick():
    if not settings.SIMULATION_MODE or cache.get("gn:sim:pause"):
        return None
    # Bir vaqtda faqat bitta takt ishlaydi (navbat to'lib qolsa ham)
    if not cache.add("gn:sim:tick", "1", timeout=settings.SIMULATOR_TICK_SECONDS * 3):
        return None
    try:
        from .engine import tick as run

        return run()
    finally:
        cache.delete("gn:sim:tick")
