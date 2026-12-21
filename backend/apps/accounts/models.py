from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone

from apps.core import crypto
from apps.core.rbac import ROLES


class User(AbstractUser):
    full_name = models.CharField("F.I.Sh.", max_length=150)
    role = models.CharField(max_length=20, choices=list(ROLES.items()), default="management")
    phone = models.CharField(max_length=20, blank=True)
    totp_secret_enc = models.TextField(blank=True)
    totp_enabled = models.BooleanField(default=False)
    totp_last_step = models.BigIntegerField(default=0)  # bir kodni qayta ishlatishga yo'l qo'ymaslik
    failed_logins = models.PositiveIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    must_change_password = models.BooleanField(default=False)
    password_changed_at = models.DateTimeField(null=True, blank=True)

    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        ordering = ["full_name"]

    def __str__(self):
        return self.full_name or self.username

    # --- bloklash -------------------------------------------------------------
    @property
    def is_locked(self) -> bool:
        return bool(self.locked_until and self.locked_until > timezone.now())

    def register_failure(self):
        self.failed_logins += 1
        if self.failed_logins >= settings.LOGIN_MAX_FAILURES:
            self.locked_until = timezone.now() + timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES)
            self.failed_logins = 0
        self.save(update_fields=["failed_logins", "locked_until"])

    def register_success(self):
        if self.failed_logins or self.locked_until:
            self.failed_logins = 0
            self.locked_until = None
            self.save(update_fields=["failed_logins", "locked_until"])

    # --- TOTP ----------------------------------------------------------------
    def set_totp_secret(self, secret: str):
        self.totp_secret_enc = crypto.encrypt(secret)

    def get_totp_secret(self) -> str | None:
        if not self.totp_secret_enc:
            return None
        return crypto.decrypt(self.totp_secret_enc)

    def verify_totp(self, code: str) -> bool:
        import pyotp

        secret = self.get_totp_secret()
        code = (code or "").strip().replace(" ", "")
        if not secret or not code.isdigit() or len(code) != 6:
            return False
        totp = pyotp.TOTP(secret)
        now = timezone.now()
        for offset in (-1, 0, 1):
            at = now + timedelta(seconds=30 * offset)
            step = int(at.timestamp()) // 30
            if step <= self.totp_last_step:
                continue
            if totp.verify(code, for_time=at, valid_window=0):
                self.totp_last_step = step
                self.save(update_fields=["totp_last_step"])
                return True
        return False
