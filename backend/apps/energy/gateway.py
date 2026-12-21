"""Hisoblagich profilini shlyuz orqali o'qish (aloqa tiklanganda qayta yuklash uchun).

Real stansiyada bu funksiya hisoblagichning yuklama profilini (masalan,
DLMS/COSEM yoki ishlab chiqaruvchi protokoli orqali) o'qiydi. Protokol
0-bosqichda aniqlanadi. Hozircha simulyator manbasi ishlatiladi.
"""
from django.conf import settings


class GatewayNotConfigured(Exception):
    pass


def fetch_profile(meter, start, end):
    if settings.SIMULATION_MODE and meter.is_simulated:
        from apps.simulator.meters import profile

        return profile(meter, start, end)
    raise GatewayNotConfigured("Hisoblagich shlyuzi sozlanmagan (0-bosqichda protokol aniqlanadi).")
