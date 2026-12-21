from django.utils import timezone


def client_ip(request) -> str | None:
    if request is None:
        return None
    # Faqat ishonchli teskari proksi (Caddy) orqali kelgan sarlavhani hisobga olamiz.
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return request.META.get("REMOTE_ADDR")


def local_now():
    return timezone.localtime(timezone.now())


def parse_dt(value, default=None):
    """ISO sana/vaqtni xavfsiz o'qish; noto'g'ri qiymatda default qaytaradi."""
    from datetime import datetime

    from django.utils.dateparse import parse_date, parse_datetime

    if not value:
        return default
    dt = parse_datetime(value)
    if dt is None:
        d = parse_date(value)
        if d is None:
            return default
        dt = datetime(d.year, d.month, d.day)
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt)
    return dt
