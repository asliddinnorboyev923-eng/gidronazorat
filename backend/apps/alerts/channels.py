"""Tashqi xabar kanallari. Token sozlanmagan bo'lsa, xabar yuborilmaydi va bu qayd etiladi.

Eslatma: OT tarmog'i internetga chiqmaydi. Telegram/SMS so'rovlari DMZ dagi
alohida chiquvchi proksi orqali yuborilishi kerak (README ga qarang).
"""
from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request

from django.conf import settings

logger = logging.getLogger("gidronazorat.notify")


def _post_json(url: str, payload: dict, headers: dict | None = None, timeout: int = 8) -> tuple[bool, str]:
    data = json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method="POST",
                                 headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 — URL faqat sozlamadan
            return 200 <= resp.status < 300, f"HTTP {resp.status}"
    except urllib.error.HTTPError as exc:
        return False, f"HTTP {exc.code}"
    except Exception as exc:  # noqa: BLE001
        return False, type(exc).__name__


def send_telegram(chat_id: str, text: str) -> tuple[str, str]:
    token = settings.TELEGRAM_BOT_TOKEN
    if not token:
        return "skipped", "TELEGRAM_BOT_TOKEN sozlanmagan"
    ok, detail = _post_json(f"{settings.TELEGRAM_API_BASE}/bot{token}/sendMessage",
                            {"chat_id": chat_id, "text": text[:4000], "disable_web_page_preview": True})
    return ("sent" if ok else "failed"), detail


def send_sms(phone: str, text: str) -> tuple[str, str]:
    url = settings.SMS_GATEWAY_URL
    if not url:
        return "skipped", "SMS_GATEWAY_URL sozlanmagan"
    headers = {"Authorization": f"Bearer {settings.SMS_GATEWAY_TOKEN}"} if settings.SMS_GATEWAY_TOKEN else {}
    ok, detail = _post_json(url, {"to": phone, "text": text[:600]}, headers)
    return ("sent" if ok else "failed"), detail
