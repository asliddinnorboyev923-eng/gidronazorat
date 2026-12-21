"""Celery beat'siz ishlatish uchun: simulyator taktlarini doimiy tsiklda ishga tushiradi."""
import time

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.simulator.engine import tick


class Command(BaseCommand):
    help = "Simulyatorni tsiklda ishga tushirish (faqat GN_SIMULATION_MODE=true)"

    def handle(self, *args, **opts):
        if not settings.SIMULATION_MODE:
            self.stderr.write("Simulyatsiya rejimi o'chirilgan.")
            return
        self.stdout.write(f"Simulyator ishga tushdi: har {settings.SIMULATOR_TICK_SECONDS} s")
        while True:
            started = time.monotonic()
            try:
                from django.core.cache import cache

                if not cache.get("gn:sim:pause"):
                    tick()
            except Exception as exc:  # noqa: BLE001
                self.stderr.write(f"Takt xatosi: {exc}")
            time.sleep(max(0.5, settings.SIMULATOR_TICK_SECONDS - (time.monotonic() - started)))
