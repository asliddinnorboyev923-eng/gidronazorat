import time

from django.conf import settings
from django.contrib.auth import logout


class IdleSessionTimeoutMiddleware:
    """Harakatsizlik muddati o'tsa, sessiyani yopadi (ish joyida qoldirilgan ekranlar uchun)."""

    KEY = "_gn_last_activity"

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated:
            now = int(time.time())
            last = request.session.get(self.KEY)
            if last and now - int(last) > settings.SESSION_IDLE_TIMEOUT_SECONDS:
                logout(request)
            else:
                # Fon so'rovlari (jonli yangilanish) faollik hisoblanmaydi.
                if request.headers.get("X-GN-Background") != "1":
                    request.session[self.KEY] = now
        return self.get_response(request)


class SecurityHeadersMiddleware:
    """API javoblari uchun qo'shimcha xavfsizlik sarlavhalari."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response.setdefault("Cache-Control", "no-store")
        response.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
        response.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        response.setdefault("Cross-Origin-Resource-Policy", "same-origin")
        return response


class MustChangePasswordMiddleware:
    """Vaqtinchalik parol bilan kirgan foydalanuvchi avval parolni almashtirishi shart."""

    ALLOWED = ("/api/auth/me", "/api/auth/password", "/api/auth/logout", "/api/auth/csrf")

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if (
            user is not None
            and user.is_authenticated
            and getattr(user, "must_change_password", False)
            and request.path.startswith("/api/")
            and not request.path.startswith(self.ALLOWED)
        ):
            from django.http import JsonResponse

            return JsonResponse({"detail": "Avval vaqtinchalik parolni almashtiring.", "code": "password_change_required"},
                                status=403)
        return self.get_response(request)
