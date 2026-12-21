from rest_framework.authentication import SessionAuthentication


class CsrfSessionAuthentication(SessionAuthentication):
    """Sessiya autentifikatsiyasi — CSRF tekshiruvi har doim yoqilgan."""

    def authenticate_header(self, request):
        # 401 qaytarish uchun (403 o'rniga), frontend login sahifasiga yo'naltiradi.
        return "Session"
