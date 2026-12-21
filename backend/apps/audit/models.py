"""O'zgartirib bo'lmaydigan audit jurnali.

Har bir yozuv oldingi yozuv xeshini o'z ichiga oladi (xesh-zanjir). Yozuvni
o'zgartirish yoki o'chirish zanjirni buzadi va `verify_chain()` buni aniqlaydi.
PostgreSQL'da qo'shimcha ravishda UPDATE/DELETE trigger bilan taqiqlangan.
"""
import hashlib
import json

from django.conf import settings
from django.db import models
from django.utils import timezone


class AuditQuerySet(models.QuerySet):
    def update(self, **kwargs):  # noqa: D401
        raise PermissionError("Audit jurnali yozuvlarini o'zgartirib bo'lmaydi.")

    def delete(self):
        raise PermissionError("Audit jurnali yozuvlarini o'chirib bo'lmaydi.")


class AuditLog(models.Model):
    ts = models.DateTimeField(default=timezone.now, db_index=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    username = models.CharField(max_length=150, blank=True)
    action = models.CharField(max_length=40, db_index=True)
    module = models.CharField(max_length=20, db_index=True)
    object_type = models.CharField(max_length=60, blank=True)
    object_id = models.CharField(max_length=64, blank=True)
    summary = models.CharField(max_length=300)
    changes = models.JSONField(default=dict, blank=True)
    ip = models.CharField(max_length=64, blank=True, null=True)
    user_agent = models.CharField(max_length=200, blank=True)
    prev_hash = models.CharField(max_length=64)
    hash = models.CharField(max_length=64, unique=True)

    objects = AuditQuerySet.as_manager()

    class Meta:
        ordering = ["-id"]

    def payload(self) -> str:
        data = {
            "ts": self.ts.isoformat(),
            "user": self.user_id,
            "username": self.username,
            "action": self.action,
            "module": self.module,
            "object_type": self.object_type,
            "object_id": self.object_id,
            "summary": self.summary,
            "changes": self.changes,
            "ip": self.ip,
            "prev": self.prev_hash,
        }
        return json.dumps(data, sort_keys=True, ensure_ascii=False, default=str)

    def compute_hash(self) -> str:
        return hashlib.sha256(self.payload().encode()).hexdigest()

    def save(self, *args, **kwargs):
        if self.pk:
            raise PermissionError("Audit jurnali yozuvlarini o'zgartirib bo'lmaydi.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise PermissionError("Audit jurnali yozuvlarini o'chirib bo'lmaydi.")
