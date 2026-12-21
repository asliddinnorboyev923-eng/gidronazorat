"""GidroNazorat — Django sozlamalari.

Barcha sirlar va muhitga bog'liq qiymatlar faqat muhit o'zgaruvchilaridan olinadi.
Repoda hech qanday sir saqlanmaydi (.env.example ga qarang).
"""
from __future__ import annotations

import os
from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name: str, default: str | None = None) -> str | None:
    return os.environ.get(name, default)


def env_bool(name: str, default: bool = False) -> bool:
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in os.environ.get(name, default).split(",") if item.strip()]


DEBUG = env_bool("DJANGO_DEBUG", False)
TESTING = env_bool("GN_TESTING", False)

SECRET_KEY = env("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if DEBUG or TESTING:
        SECRET_KEY = "dev-only-insecure-key-do-not-use-in-production-0123456789"
    else:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY muhit o'zgaruvchisi o'rnatilmagan.")
if not (DEBUG or TESTING) and len(SECRET_KEY) < 50:
    raise ImproperlyConfigured("DJANGO_SECRET_KEY kamida 50 belgidan iborat bo'lishi kerak.")

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,backend")
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS", "http://localhost:3000")

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.staticfiles",
    "rest_framework",
    "apps.core",
    "apps.accounts",
    "apps.audit",
    "apps.alerts",
    "apps.scada",
    "apps.energy",
    "apps.hr",
    "apps.access",
    "apps.maintenance",
    "apps.integration",
    "apps.simulator",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.core.middleware.IdleSessionTimeoutMiddleware",
    "apps.core.middleware.MustChangePasswordMiddleware",
    "apps.core.middleware.SecurityHeadersMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {"context_processors": ["django.template.context_processors.request"]},
    }
]

# --- Ma'lumotlar bazasi -------------------------------------------------------
if env("POSTGRES_DB"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": env("POSTGRES_DB"),
            "USER": env("POSTGRES_USER", "gidronazorat"),
            "PASSWORD": env("POSTGRES_PASSWORD", ""),
            "HOST": env("POSTGRES_HOST", "localhost"),
            "PORT": env("POSTGRES_PORT", "5432"),
            "CONN_MAX_AGE": 60,
            "OPTIONS": {"sslmode": env("POSTGRES_SSLMODE", "prefer")},
        }
    }
else:
    if not (DEBUG or TESTING):
        raise ImproperlyConfigured("Ishlab chiqarishda PostgreSQL talab qilinadi (POSTGRES_DB).")
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / "dev.sqlite3"}}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "accounts.User"

# --- Parollar: Argon2 + kuchli validatsiya ---------------------------------
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 12}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- Sessiya va cookie xavfsizligi -----------------------------------------
SECURE_COOKIES = env_bool("GN_SECURE_COOKIES", not DEBUG and not TESTING)
SESSION_COOKIE_NAME = "gn_session"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Strict"
SESSION_COOKIE_SECURE = SECURE_COOKIES
SESSION_COOKIE_AGE = 12 * 60 * 60  # mutlaq muddat: 12 soat (bitta smena)
SESSION_EXPIRE_AT_BROWSER_CLOSE = True
SESSION_IDLE_TIMEOUT_SECONDS = int(env("GN_SESSION_IDLE_TIMEOUT", "1800"))  # 30 daqiqa harakatsizlik
CSRF_COOKIE_NAME = "gn_csrftoken"
CSRF_COOKIE_HTTPONLY = False  # SPA uni X-CSRFToken sarlavhasiga qo'yishi uchun o'qiydi
CSRF_COOKIE_SAMESITE = "Strict"
CSRF_COOKIE_SECURE = SECURE_COOKIES

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
if SECURE_COOKIES:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True

DATA_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
MAX_UPLOAD_BYTES = int(env("GN_MAX_UPLOAD_BYTES", str(5 * 1024 * 1024)))

# Maxfiy fayllar (rasm, hujjat) ommaviy URL orqali berilmaydi — faqat ruxsat tekshiruvi bilan.
PRIVATE_MEDIA_ROOT = Path(env("GN_PRIVATE_MEDIA_ROOT", str(BASE_DIR / "private_media")))

# Login himoyasi
LOGIN_MAX_FAILURES = int(env("GN_LOGIN_MAX_FAILURES", "5"))
LOGIN_LOCKOUT_MINUTES = int(env("GN_LOGIN_LOCKOUT_MINUTES", "15"))
OTP_CHALLENGE_SECONDS = 300
REQUIRE_2FA_FOR_ADMINS = env_bool("GN_REQUIRE_2FA_FOR_ADMINS", False)
FIELD_ENCRYPTION_KEY = env("GN_FIELD_ENCRYPTION_KEY")  # bo'lmasa SECRET_KEY dan HKDF orqali olinadi

# --- DRF -----------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.core.authentication.CsrfSessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
    ],
    "DEFAULT_PAGINATION_CLASS": "apps.core.pagination.StandardPagination",
    "PAGE_SIZE": 50,
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": env("GN_THROTTLE_ANON", "30/min"),
        "user": env("GN_THROTTLE_USER", "1200/min"),
        "login": env("GN_THROTTLE_LOGIN", "10/min"),
        "device": env("GN_THROTTLE_DEVICE", "600/min"),
    },
    "EXCEPTION_HANDLER": "apps.core.exceptions.exception_handler",
    "UNAUTHENTICATED_USER": "django.contrib.auth.models.AnonymousUser",
}

CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
if env("REDIS_URL") and not TESTING:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": env("REDIS_URL")}}

# --- Celery ---------------------------------------------------------------------
CELERY_BROKER_URL = env("REDIS_URL", "redis://localhost:6379/0")
CELERY_TASK_ALWAYS_EAGER = TESTING or env_bool("GN_CELERY_EAGER", False)
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_TIMEZONE = "Asia/Tashkent"
CELERY_TASK_ACKS_LATE = True
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
SIMULATION_MODE = env_bool("GN_SIMULATION_MODE", True)
SIMULATOR_TICK_SECONDS = int(env("GN_SIMULATOR_TICK_SECONDS", "5"))

CELERY_BEAT_SCHEDULE = {
    "ppr-reminders": {"task": "apps.maintenance.tasks.ppr_reminders", "schedule": timedelta(hours=1)},
    "stock-check": {"task": "apps.maintenance.tasks.stock_check", "schedule": timedelta(hours=1)},
    "qualification-expiry": {"task": "apps.hr.tasks.qualification_expiry", "schedule": timedelta(hours=6)},
    "timesheet-generate": {"task": "apps.hr.tasks.generate_yesterday_timesheet", "schedule": timedelta(hours=6)},
    "meter-gaps": {"task": "apps.energy.tasks.check_gaps", "schedule": timedelta(minutes=30)},
    "scada-meter-check": {"task": "apps.energy.tasks.scada_meter_check", "schedule": timedelta(hours=6)},
}
if SIMULATION_MODE:
    CELERY_BEAT_SCHEDULE["simulator-tick"] = {
        "task": "apps.simulator.tasks.tick",
        "schedule": timedelta(seconds=SIMULATOR_TICK_SECONDS),
    }

# --- Xabarnoma kanallari (ixtiyoriy) ----------------------------------------------
TELEGRAM_BOT_TOKEN = env("TELEGRAM_BOT_TOKEN")
TELEGRAM_API_BASE = env("TELEGRAM_API_BASE", "https://api.telegram.org")
SMS_GATEWAY_URL = env("SMS_GATEWAY_URL")
SMS_GATEWAY_TOKEN = env("SMS_GATEWAY_TOKEN")
DISPATCH_ENDPOINT_URL = env("DISPATCH_ENDPOINT_URL")  # markaziy dispetcherlik qabul qiluvchi manzili
DISPATCH_ENDPOINT_TOKEN = env("DISPATCH_ENDPOINT_TOKEN")
ENERGY_TARIFF_UZS_PER_KWH = float(env("GN_TARIFF_UZS_PER_KWH", "450"))
STATION_NAME = env("GN_STATION_NAME", "GES (demo)")

LANGUAGE_CODE = "uz"
TIME_ZONE = "Asia/Tashkent"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": env("GN_LOG_LEVEL", "INFO")},
    "loggers": {"django.security": {"handlers": ["console"], "level": "WARNING", "propagate": False}},
}
