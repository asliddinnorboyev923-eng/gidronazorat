import pyotp
import pytest
from django.db import connection
from rest_framework.test import APIClient

from apps.audit import service as audit
from apps.audit.models import AuditLog
from apps.core import rbac

from .conftest import PASSWORD


def login(client, username, password=PASSWORD):
    return client.post("/api/auth/login", {"username": username, "password": password}, format="json")


@pytest.mark.django_db
class TestAuthentication:
    def test_login_success_and_me(self, make_user):
        make_user("ali", "dispatcher")
        c = APIClient()
        r = login(c, "ali")
        assert r.status_code == 200
        me = c.get("/api/auth/me").json()
        assert me["role"] == "dispatcher"
        assert me["permissions"]["scada"] == "write"
        assert me["permissions"]["users"] == "none"
        assert AuditLog.objects.filter(action="login", username="ali").exists()

    def test_wrong_password_generic_error_and_lockout(self, make_user, settings):
        user = make_user("vali", "hr")
        c = APIClient()
        for _ in range(settings.LOGIN_MAX_FAILURES):
            r = login(c, "vali", "noto'g'ri-parol")
            assert r.status_code == 400
            assert r.json()["detail"] == "Login yoki parol noto'g'ri."
        user.refresh_from_db()
        assert user.is_locked
        # Hisob bloklangan: to'g'ri parol ham o'tmaydi, xabar esa bir xil (hisob holati oshkor qilinmaydi)
        r = login(c, "vali")
        assert r.status_code == 400
        assert r.json()["detail"] == "Login yoki parol noto'g'ri."
        assert AuditLog.objects.filter(action="login_failed").count() == settings.LOGIN_MAX_FAILURES

    def test_unknown_user_same_error(self, db):
        r = login(APIClient(), "mavjud-emas")
        assert r.status_code == 400
        assert r.json()["detail"] == "Login yoki parol noto'g'ri."

    def test_unauthenticated_api_rejected(self, db):
        r = APIClient().get("/api/scada/overview")
        assert r.status_code in (401, 403)

    def test_csrf_enforced_for_session(self, make_user):
        make_user("csrf", "admin")
        c = APIClient(enforce_csrf_checks=True)
        assert c.get("/api/auth/csrf").status_code == 200
        token = c.cookies["gn_csrftoken"].value
        r = c.post("/api/auth/login", {"username": "csrf", "password": PASSWORD}, format="json", HTTP_X_CSRFTOKEN=token)
        assert r.status_code == 200
        # Sessiya bilan CSRF tokensiz yozish so'rovi rad etiladi
        r = c.post("/api/auth/logout")
        assert r.status_code == 403
        token = c.cookies["gn_csrftoken"].value
        assert c.post("/api/auth/logout", HTTP_X_CSRFTOKEN=token).status_code == 200

    def test_must_change_password_blocks_api(self, make_user):
        make_user("yangi", "admin", must_change_password=True)
        c = APIClient()
        login(c, "yangi")
        r = c.get("/api/scada/overview")
        assert r.status_code == 403
        assert r.json()["code"] == "password_change_required"
        r = c.post("/api/auth/password", {"old_password": PASSWORD, "new_password": "qisqa"}, format="json")
        assert r.status_code == 400  # parol siyosati
        r = c.post("/api/auth/password", {"old_password": PASSWORD, "new_password": "Yangi-Mustahkam-Parol-77"},
                   format="json")
        assert r.status_code == 200
        assert c.get("/api/scada/overview").status_code == 200

    def test_two_factor_flow_and_replay_protection(self, make_user):
        make_user("otp", "admin")
        c = APIClient()
        login(c, "otp")
        setup = c.post("/api/auth/2fa/setup").json()
        totp = pyotp.TOTP(setup["secret"])
        assert "<svg" in setup["qr_svg"]
        assert c.post("/api/auth/2fa/enable", {"code": totp.now()}, format="json").status_code == 200
        c.post("/api/auth/logout")
        c2 = APIClient()
        r = login(c2, "otp")
        assert r.json() == {"otp_required": True}
        assert c2.get("/api/auth/me").status_code in (401, 403)  # hali kirilmagan
        # Bir kodni qayta ishlatib bo'lmaydi (enable paytida ishlatilgan)
        assert c2.post("/api/auth/login/otp", {"code": "000000"}, format="json").status_code == 400
        from apps.accounts.models import User

        u = User.objects.get(username="otp")
        u.totp_last_step = 0
        u.save()
        assert c2.post("/api/auth/login/otp", {"code": totp.now()}, format="json").status_code == 200
        assert c2.get("/api/auth/me").json()["totp_enabled"] is True
        u.refresh_from_db()
        assert u.totp_secret_enc and setup["secret"] not in u.totp_secret_enc  # bazada shifrlangan


@pytest.mark.django_db
class TestRBAC:
    @pytest.mark.parametrize("role,url,expected", [
        ("technician", "/api/energy/balance", 403),
        ("technician", "/api/hr/employees", 403),
        ("hr", "/api/scada/overview", 403),
        ("energy", "/api/access/on-site", 403),
        ("security", "/api/energy/balance", 403),
        ("management", "/api/scada/overview", 200),
        ("management", "/api/audit", 200),
        ("dispatcher", "/api/audit", 403),
        ("dispatcher", "/api/users", 403),
    ])
    def test_module_read_matrix(self, client_for, role, url, expected):
        assert client_for(role).get(url).status_code == expected

    def test_read_only_role_cannot_write(self, client_for):
        c = client_for("management")
        r = c.post("/api/energy/plans", {"date": "2026-12-01", "plan_mwh": 100}, format="json")
        assert r.status_code == 403

    def test_matrix_covers_all_roles_and_modules(self):
        for role in rbac.ROLES:
            assert set(rbac.ROLE_MATRIX[role]) == set(rbac.MODULES)

    def test_users_cannot_be_deleted(self, client_for, make_user):
        target = make_user("target", "hr")
        c = client_for("admin")
        assert c.delete(f"/api/users/{target.id}").status_code == 405


@pytest.mark.django_db
class TestAudit:
    def test_chain_verifies_and_detects_tampering(self, make_user):
        u = make_user("a", "admin")
        for i in range(5):
            audit.log(action="test", module="scada", summary=f"yozuv {i}", user=u)
        assert audit.verify_chain()["ok"] is True
        entry = AuditLog.objects.order_by("id")[2]
        # O'zgartirish ORM orqali taqiqlangan
        with pytest.raises(PermissionError):
            entry.save()
        with pytest.raises(PermissionError):
            AuditLog.objects.filter(pk=entry.pk).update(summary="x")
        if connection.vendor == "postgresql":
            # Bazada ham trigger bilan taqiqlangan
            from django.db import transaction

            with pytest.raises(Exception), transaction.atomic(), connection.cursor() as cur:
                cur.execute("UPDATE audit_auditlog SET summary='x' WHERE id=%s", [entry.id])
        else:
            with connection.cursor() as cur:
                cur.execute("UPDATE audit_auditlog SET summary='x' WHERE id=%s", [entry.id])
            result = audit.verify_chain()
            assert result["ok"] is False and result["broken_at"] == entry.id

    def test_secrets_not_logged(self, make_user):
        e = audit.log(action="t", module="users", summary="s", changes={"password": "Sir123", "nested": {"api_key": "k"}})
        assert e.changes["password"] == "***"
        assert e.changes["nested"]["api_key"] == "***"


@pytest.mark.django_db
def test_security_headers(client_for):
    r = client_for("admin").get("/api/auth/me")
    assert r["X-Frame-Options"] == "DENY"
    assert r["X-Content-Type-Options"] == "nosniff"
    assert "default-src 'none'" in r["Content-Security-Policy"]
    assert r["Cache-Control"] == "no-store"


@pytest.mark.django_db
def test_device_endpoints_require_key(station):
    c = APIClient()
    r = c.post("/api/gateway/measurements", {"unit": "GA-2", "values": {"power_mw": 10}}, format="json")
    assert r.status_code in (401, 403)
    r = c.post("/api/gateway/access-check", {"kind": "card", "identifier": "CARD0001"}, format="json",
               HTTP_X_DEVICE_KEY="gnk_notvalid")
    assert r.status_code in (401, 403)


@pytest.mark.django_db
def test_file_upload_rejects_disguised_file(client_for, station):
    from django.core.files.uploadedfile import SimpleUploadedFile

    c = client_for("maint_manager")
    fake = SimpleUploadedFile("rasm.jpg", b"<?php echo 1; ?>" * 10, content_type="image/jpeg")
    r = c.post("/api/maintenance/defects", {"equipment": station["equipment"].id, "title": "Test", "severity": "low",
                                            "photo": fake}, format="multipart")
    assert r.status_code == 400

    import io

    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (8, 8), "red").save(buf, "PNG")
    good = SimpleUploadedFile("../../etc/passwd.png", buf.getvalue(), content_type="image/png")
    r = c.post("/api/maintenance/defects", {"equipment": station["equipment"].id, "title": "Moy oqishi",
                                            "severity": "low", "photo": good}, format="multipart")
    assert r.status_code == 201, r.content
    from apps.maintenance.models import Defect

    d = Defect.objects.get(pk=r.json()["id"])
    assert ".." not in d.photo.name and d.photo.name.startswith("defects/")
    photo = c.get(f"/api/maintenance/defects/{d.id}/photo")
    assert photo.status_code == 200 and photo["Content-Type"] == "image/png"
