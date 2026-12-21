"""Qurilma (shlyuz, turniket) autentifikatsiyasi: `X-Device-Key` sarlavhasi.

Kalit bazada faqat SHA-256 xesh holida saqlanadi. Ishlab chiqarishda bunga
qo'shimcha ravishda OT tarmog'ida mTLS tavsiya etiladi (README).
"""
import hmac
import secrets

from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed

from .crypto import sha256_hex


def generate_key() -> tuple[str, str, str]:
    raw = "gnk_" + secrets.token_urlsafe(32)
    return raw, sha256_hex(raw), raw[:8]


def authenticate_device(request, model):
    raw = request.headers.get("X-Device-Key", "")
    if not raw or len(raw) > 200:
        raise AuthenticationFailed("Qurilma kaliti yo'q yoki noto'g'ri.")
    digest = sha256_hex(raw)
    obj = model.objects.filter(key_hash=digest, active=True).first()
    if obj is None or not hmac.compare_digest(obj.key_hash, digest):
        raise AuthenticationFailed("Qurilma kaliti yo'q yoki noto'g'ri.")
    model.objects.filter(pk=obj.pk).update(last_seen=timezone.now())
    return obj
