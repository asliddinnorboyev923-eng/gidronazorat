import io
import time

import pyotp
from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.middleware.csrf import get_token
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.audit import service as audit
from apps.core.permissions import ModulePermission

from .models import User
from .serializers import LoginSerializer, MeSerializer, OtpSerializer, PasswordChangeSerializer, UserAdminSerializer

GENERIC_LOGIN_ERROR = "Login yoki parol noto'g'ri."
PENDING_KEY = "_gn_pending_otp"


class LoginThrottle(ScopedRateThrottle):
    scope = "login"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


@api_view(["GET"])
@permission_classes([AllowAny])
def csrf(request):
    get_token(request)
    return Response({"ok": True})


def _complete_login(request, user):
    login(request, user)
    user.register_success()
    audit.log(action="login", module="users", summary=f"Tizimga kirdi: {user.username}", request=request, user=user)
    return Response({"ok": True, "user": MeSerializer(user).data})


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([LoginThrottle])
def login_view(request):
    s = LoginSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    username = s.validated_data["username"].strip()
    user = User.objects.filter(username__iexact=username).first()
    if user is not None and user.is_locked:
        audit.log(action="login_blocked", module="users", summary=f"Bloklangan hisobga kirish urinishi: {username}",
                  request=request, user=user)
        # Hisob bloklangani haqida aniq ma'lumot bermaymiz (hisoblarni aniqlashning oldini olish).
        return Response({"detail": GENERIC_LOGIN_ERROR}, status=status.HTTP_400_BAD_REQUEST)
    auth_user = authenticate(request, username=user.username if user else username,
                             password=s.validated_data["password"])
    if auth_user is None:
        if user is not None:
            user.register_failure()
        audit.log(action="login_failed", module="users", summary=f"Muvaffaqiyatsiz kirish urinishi: {username[:60]}",
                  request=request, user=user)
        return Response({"detail": GENERIC_LOGIN_ERROR}, status=status.HTTP_400_BAD_REQUEST)
    if auth_user.totp_enabled:
        request.session.cycle_key()
        request.session[PENDING_KEY] = {"uid": auth_user.pk, "ts": int(time.time()), "tries": 0}
        return Response({"otp_required": True})
    if settings.REQUIRE_2FA_FOR_ADMINS and auth_user.role == "admin":
        return Response({"detail": "Administrator uchun ikki bosqichli tasdiqlash majburiy. Uni sozlash uchun "
                                   "boshqa administratorga murojaat qiling."}, status=status.HTTP_400_BAD_REQUEST)
    return _complete_login(request, auth_user)


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([LoginThrottle])
def login_otp_view(request):
    pending = request.session.get(PENDING_KEY)
    if not pending or time.time() - pending["ts"] > settings.OTP_CHALLENGE_SECONDS:
        request.session.pop(PENDING_KEY, None)
        return Response({"detail": "Tasdiqlash muddati tugadi. Qaytadan kiring."}, status=status.HTTP_400_BAD_REQUEST)
    s = OtpSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    user = User.objects.filter(pk=pending["uid"], is_active=True).first()
    if user is None or user.is_locked or not user.verify_totp(s.validated_data["code"]):
        pending["tries"] += 1
        if user is not None:
            user.register_failure()
        if pending["tries"] >= 5:
            request.session.pop(PENDING_KEY, None)
        else:
            request.session[PENDING_KEY] = pending
        audit.log(action="otp_failed", module="users", summary="Noto'g'ri 2FA kodi", request=request, user=user)
        return Response({"detail": "Kod noto'g'ri."}, status=status.HTTP_400_BAD_REQUEST)
    request.session.pop(PENDING_KEY, None)
    return _complete_login(request, user)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    audit.log(action="logout", module="users", summary=f"Tizimdan chiqdi: {request.user.username}", request=request)
    logout(request)
    return Response({"ok": True})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def me(request):
    return Response(MeSerializer(request.user).data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def change_password(request):
    s = PasswordChangeSerializer(data=request.data, context={"request": request})
    s.is_valid(raise_exception=True)
    user = request.user
    user.set_password(s.validated_data["new_password"])
    user.must_change_password = False
    user.password_changed_at = timezone.now()
    user.save()
    update_session_auth_hash(request, user)
    audit.log(action="password_change", module="users", summary="Parol almashtirildi", request=request)
    return Response({"ok": True})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def totp_setup(request):
    import qrcode
    import qrcode.image.svg

    user = request.user
    if user.totp_enabled:
        return Response({"detail": "2FA allaqachon yoqilgan."}, status=status.HTTP_400_BAD_REQUEST)
    secret = pyotp.random_base32()
    user.set_totp_secret(secret)
    user.save(update_fields=["totp_secret_enc"])
    uri = pyotp.TOTP(secret).provisioning_uri(name=user.username, issuer_name="GidroNazorat")
    img = qrcode.make(uri, image_factory=qrcode.image.svg.SvgPathImage, box_size=8)
    buf = io.BytesIO()
    img.save(buf)
    return Response({"secret": secret, "otpauth_uri": uri, "qr_svg": buf.getvalue().decode()})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def totp_enable(request):
    s = OtpSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    user = request.user
    if not user.totp_secret_enc or not user.verify_totp(s.validated_data["code"]):
        return Response({"detail": "Kod noto'g'ri."}, status=status.HTTP_400_BAD_REQUEST)
    user.totp_enabled = True
    user.save(update_fields=["totp_enabled"])
    audit.log(action="2fa_enabled", module="users", summary="Ikki bosqichli tasdiqlash yoqildi", request=request)
    return Response({"ok": True})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def totp_disable(request):
    user = request.user
    password = str(request.data.get("password", ""))[:256]
    code = str(request.data.get("code", ""))[:10]
    if not user.check_password(password) or not user.verify_totp(code):
        return Response({"detail": "Parol yoki kod noto'g'ri."}, status=status.HTTP_400_BAD_REQUEST)
    user.totp_enabled = False
    user.totp_secret_enc = ""
    user.save(update_fields=["totp_enabled", "totp_secret_enc"])
    audit.log(action="2fa_disabled", module="users", summary="Ikki bosqichli tasdiqlash o'chirildi", request=request)
    return Response({"ok": True})


class UserViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                  mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Foydalanuvchilarni boshqarish. O'chirish yo'q — faqat faolsizlantirish (audit izi saqlanadi)."""

    serializer_class = UserAdminSerializer
    permission_classes = [ModulePermission]
    rbac_module = "users"
    queryset = User.objects.all()

    def perform_create(self, serializer):
        user = serializer.save()
        audit.log(action="create", module="users", summary=f"Foydalanuvchi yaratildi: {user.username} ({user.role})",
                  request=self.request, obj=user)

    def perform_update(self, serializer):
        changes = audit.diff(serializer.instance, {k: v for k, v in serializer.validated_data.items() if k != "password"})
        if "password" in serializer.validated_data:
            changes["password"] = "reset"
        if serializer.instance == self.request.user and serializer.validated_data.get("is_active") is False:
            from rest_framework.exceptions import ValidationError

            raise ValidationError("O'z hisobingizni faolsizlantira olmaysiz.")
        user = serializer.save()
        audit.log(action="update", module="users", summary=f"Foydalanuvchi o'zgartirildi: {user.username}",
                  request=self.request, obj=user, changes=changes)

    @action(detail=True, methods=["post"])
    def unlock(self, request, pk=None):
        user = self.get_object()
        user.failed_logins = 0
        user.locked_until = None
        user.save(update_fields=["failed_logins", "locked_until"])
        audit.log(action="unlock", module="users", summary=f"Hisob blokdan chiqarildi: {user.username}",
                  request=request, obj=user)
        return Response({"ok": True})

    @action(detail=True, methods=["post"], url_path="reset-2fa")
    def reset_2fa(self, request, pk=None):
        user = self.get_object()
        user.totp_enabled = False
        user.totp_secret_enc = ""
        user.save(update_fields=["totp_enabled", "totp_secret_enc"])
        audit.log(action="2fa_reset", module="users", summary=f"2FA qayta tiklandi: {user.username}",
                  request=request, obj=user)
        return Response({"ok": True})

    @action(detail=False, methods=["get"])
    def roles(self, request):
        from apps.core import rbac

        return Response({
            "roles": [{"code": k, "label": v} for k, v in rbac.ROLES.items()],
            "modules": rbac.MODULES,
            "matrix": {r: {m: ["none", "read", "write"][lvl] for m, lvl in mods.items()}
                       for r, mods in rbac.ROLE_MATRIX.items()},
        })
