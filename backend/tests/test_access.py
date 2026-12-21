from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.access import service
from apps.access.models import AccessEvent, AccessGrant, Credential
from apps.alerts.models import Alert


@pytest.mark.django_db
class TestDecisions:
    def test_operations_rule_allows_control_room(self, station):
        d = service.decide(zone=station["zones"]["BOSHQ"], direction="in", employee=station["disp"])
        assert d.granted

    def test_technician_needs_work_order_grant_for_hall(self, station):
        hall = station["zones"]["MASH-ZAL"]
        assert not service.decide(zone=hall, direction="in", employee=station["tech"]).granted
        AccessGrant.objects.create(zone=hall, employee=station["tech"], valid_from=timezone.now() - timedelta(minutes=1),
                                   valid_to=timezone.now() + timedelta(hours=1), reason="Naryad")
        assert service.decide(zone=hall, direction="in", employee=station["tech"]).granted

    def test_expired_attestation_blocks_hazardous_zone(self, station):
        from apps.hr.models import Qualification

        hall = station["zones"]["MASH-ZAL"]
        Qualification.objects.filter(employee=station["disp"], kind="electrical_safety").update(
            expires_on=timezone.localdate() - timedelta(days=1))
        d = service.decide(zone=hall, direction="in", employee=station["disp"])
        assert not d.granted and d.reason == "qualification"

    def test_exit_always_allowed(self, station):
        assert service.decide(zone=station["zones"]["MASH-ZAL"], direction="out").granted

    def test_denied_attempt_raises_alert(self, station):
        cred = Credential.objects.get(employee=station["tech"])
        ev, d = service.register_attempt(device=None, zone=station["zones"]["MASH-ZAL"], direction="in", credential=cred)
        assert not d.granted
        a = Alert.objects.get(module="access")
        assert a.severity == "critical"  # xavfli zona


@pytest.mark.django_db
def test_device_check_endpoint(station):
    c = APIClient()
    r = c.post("/api/gateway/access-check", {"kind": "card", "identifier": station["cards"]["D1"], "direction": "in"},
               format="json", HTTP_X_DEVICE_KEY=station["device_keys"]["BOSHQ"])
    assert r.status_code == 200 and r.json()["granted"] is True
    r = c.post("/api/gateway/access-check", {"kind": "card", "identifier": "NOMALUM99", "direction": "in"},
               format="json", HTTP_X_DEVICE_KEY=station["device_keys"]["BOSHQ"])
    assert r.json()["granted"] is False and r.json()["reason"] == "unknown_credential"
    assert AccessEvent.objects.filter(granted=False, credential_hint="UM99").exists()


@pytest.mark.django_db
def test_visitor_pass_and_on_site(station, client_for):
    c = client_for("security")
    now = timezone.now()
    r = c.post("/api/access/visitors", {"full_name": "Mehmon", "organization": "MChJ", "purpose": "Uchrashuv",
                                        "host": station["disp"].id, "zones": [station["zones"]["BOSHQ"].id],
                                        "valid_from": now.isoformat(), "valid_to": (now + timedelta(hours=4)).isoformat()},
               format="json")
    assert r.status_code == 201, r.content
    token = r.json()["qr_token"]
    # Mehmonga xavfli zona berilmaydi
    bad = c.post("/api/access/visitors", {"full_name": "X", "organization": "Y", "purpose": "Z",
                                          "host": station["disp"].id, "zones": [station["zones"]["MASH-ZAL"].id],
                                          "valid_from": now.isoformat(), "valid_to": (now + timedelta(hours=1)).isoformat()},
                 format="json")
    assert bad.status_code == 400
    dev = APIClient()
    ok = dev.post("/api/gateway/access-check", {"kind": "qr", "identifier": token, "direction": "in"}, format="json",
                  HTTP_X_DEVICE_KEY=station["device_keys"]["KPP"])
    assert ok.json()["granted"] is True
    people = c.get("/api/access/on-site").json()
    assert people["visitors"] == 1
    csv = c.get("/api/access/on-site?export=csv")
    assert "Mehmon" in csv.content.decode("utf-8-sig")
