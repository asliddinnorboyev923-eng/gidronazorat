from __future__ import annotations

from django.db import connection, transaction
from django.utils import timezone

from apps.core.utils import client_ip

from .models import AuditLog

GENESIS = "0" * 64


def _sanitize(changes):
    """Parol, token kabi maxfiy maydonlarni jurnalga yozmaymiz."""
    if not isinstance(changes, dict):
        return changes
    secret_keys = {"password", "token", "secret", "otp", "code", "api_key", "identifier", "qr_token"}
    clean = {}
    for k, v in changes.items():
        if any(s in str(k).lower() for s in secret_keys):
            clean[k] = "***"
        elif isinstance(v, dict):
            clean[k] = _sanitize(v)
        else:
            clean[k] = v
    return clean


def log(
    *,
    action: str,
    module: str,
    summary: str,
    request=None,
    user=None,
    obj=None,
    object_type: str = "",
    object_id: str = "",
    changes: dict | None = None,
) -> AuditLog:
    if user is None and request is not None and getattr(request, "user", None) is not None:
        user = request.user if request.user.is_authenticated else None
    if obj is not None:
        object_type = object_type or obj._meta.label_lower
        object_id = object_id or str(obj.pk)
    with transaction.atomic():
        if connection.vendor == "postgresql":
            with connection.cursor() as cur:
                cur.execute("SELECT pg_advisory_xact_lock(%s)", [727001])
        last = AuditLog.objects.order_by("-id").values_list("hash", flat=True).first()
        entry = AuditLog(
            user=user,
            username=getattr(user, "username", "") or "",
            action=action,
            module=module,
            object_type=object_type,
            object_id=str(object_id),
            summary=summary[:300],
            changes=_sanitize(changes or {}),
            ip=client_ip(request),
            user_agent=(request.META.get("HTTP_USER_AGENT", "")[:200] if request is not None else ""),
            prev_hash=last or GENESIS,
        )
        entry.ts = timezone.now()
        entry.hash = entry.compute_hash()
        # auto_now_add ts ni qayta yozmasligi uchun to'g'ridan-to'g'ri saqlaymiz
        AuditLog.objects.bulk_create([entry])
        return entry


def verify_chain() -> dict:
    prev = GENESIS
    checked = 0
    for entry in AuditLog.objects.order_by("id").iterator(chunk_size=2000):
        if entry.prev_hash != prev or entry.compute_hash() != entry.hash:
            return {"ok": False, "checked": checked, "broken_at": entry.id}
        prev = entry.hash
        checked += 1
    return {"ok": True, "checked": checked, "broken_at": None}


def diff(instance, data: dict) -> dict:
    changes = {}
    for key, new in data.items():
        old = getattr(instance, key, None)
        if hasattr(old, "pk"):
            old = old.pk
        if hasattr(new, "pk"):
            new = new.pk
        if old != new:
            changes[key] = {"old": str(old) if old is not None else None, "new": str(new) if new is not None else None}
    return changes
