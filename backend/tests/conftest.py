import os
from datetime import date, datetime, time, timedelta
from decimal import Decimal

os.environ.setdefault("GN_TESTING", "1")
os.environ.setdefault("GN_SIMULATION_MODE", "true")

import pytest  # noqa: E402
from django.utils import timezone  # noqa: E402
from rest_framework.test import APIClient  # noqa: E402

PASSWORD = "Juda-Mustahkam-Parol-2026"


@pytest.fixture(autouse=True)
def _media(tmp_path, settings):
    settings.PRIVATE_MEDIA_ROOT = tmp_path
    from apps.core.files import private_storage

    private_storage._location = str(tmp_path)
    private_storage.location = str(tmp_path)
    from django.core.cache import cache

    cache.clear()


@pytest.fixture
def make_user(db):
    from apps.accounts.models import User

    def _make(username="user", role="admin", **kw):
        u = User(username=username, role=role, full_name=kw.pop("full_name", username.title()), **kw)
        u.set_password(PASSWORD)
        u.save()
        return u

    return _make


@pytest.fixture
def client_for(make_user):
    def _client(role="admin", username=None, user=None):
        user = user or make_user(username or role, role)
        c = APIClient()
        c.force_authenticate(user)
        c.user = user
        return c

    return _client


@pytest.fixture
def station(db):
    """Minimal stansiya: 1 agregat + parametrlar, zonalar, xodimlar, smena, EAM uskunasi va qismlar."""
    from apps.access.models import Credential, Device, Zone, ZoneRule
    from apps.access.service import credential_hash
    from apps.core.device_auth import generate_key
    from apps.energy.models import Meter
    from apps.hr.models import Department, Employee, Qualification, Shift, ShiftAssignment
    from apps.maintenance.models import Equipment, SparePart
    from apps.scada.models import Parameter, Unit
    from apps.simulator.management.commands.seed_demo import STATION_PARAMS, UNIT_PARAMS

    unit = Unit.objects.create(code="GA-2", name="Gidroagregat 2", rated_mw=40, order=2)
    for j, (pc, name, uom, cat, dec, al, wl, wh, ah, cws) in enumerate(UNIT_PARAMS):
        Parameter.objects.create(unit=unit, code=pc, name=name, uom=uom, category=cat, decimals=dec, alarm_low=al,
                                 warn_low=wl, warn_high=wh, alarm_high=ah, check_when_stopped=cws, order=j)
    for j, (pc, name, uom, cat, dec, al, wl, wh, ah) in enumerate(STATION_PARAMS):
        Parameter.objects.create(unit=None, code=pc, name=name, uom=uom, category=cat, decimals=dec, alarm_low=al,
                                 warn_low=wl, warn_high=wh, alarm_high=ah, order=j)
    dep = Department.objects.create(name="Ta'mir xizmati")
    ops = Department.objects.create(name="Ekspluatatsiya")
    today = timezone.localdate()
    tech = Employee.objects.create(personnel_no="T1", full_name="Ta'mirchi Bir", department=dep,
                                   position="Gidroagregat ta'mirchisi", category="maintenance", hire_date=date(2020, 1, 1),
                                   hourly_rate=Decimal("50000"))
    tech2 = Employee.objects.create(personnel_no="T2", full_name="Ta'mirchi Ikki", department=dep,
                                    position="Elektr montyor", category="maintenance", hire_date=date(2020, 1, 1))
    disp = Employee.objects.create(personnel_no="D1", full_name="Dispetcher Bir", department=ops,
                                   position="Dispetcher", category="operations", hire_date=date(2020, 1, 1))
    for e in (tech, tech2, disp):
        Qualification.objects.create(employee=e, kind="electrical_safety", issued_on=today - timedelta(days=100),
                                     expires_on=today + timedelta(days=200))
    Qualification.objects.create(employee=tech, kind="hydro_unit_repair", issued_on=today - timedelta(days=100),
                                 expires_on=today + timedelta(days=200))
    # tech2: gidroagregat malakasi muddati o'tgan
    Qualification.objects.create(employee=tech2, kind="hydro_unit_repair", issued_on=today - timedelta(days=400),
                                 expires_on=today - timedelta(days=5))
    day = Shift.objects.create(code="D", name="Kunduzgi", start_time=time(8), hours=12)
    night = Shift.objects.create(code="N", name="Tungi", start_time=time(20), hours=12)
    from apps.hr.service import current_shift_key

    sday, scode = current_shift_key(timezone.now())
    cur = day if scode == "D" else night
    for e in (tech, tech2, disp):
        ShiftAssignment.objects.create(employee=e, date=sday, shift=cur)
    zones = {}
    for code, name, perim, haz, req in [("KPP", "KPP", True, False, ""), ("BOSHQ", "Boshqaruv", False, False, ""),
                                        ("MASH-ZAL", "Mashina zali", False, True, "electrical_safety")]:
        zones[code] = Zone.objects.create(code=code, name=name, is_perimeter=perim, hazardous=haz,
                                          required_qualification=req)
    ZoneRule.objects.create(zone=zones["BOSHQ"], category="operations")
    ZoneRule.objects.create(zone=zones["MASH-ZAL"], category="operations")
    device_keys = {}
    for code, z in zones.items():
        raw, digest, prefix = generate_key()
        Device.objects.create(code=f"T-{code}", name=code, zone=z, kind="card", key_hash=digest, key_prefix=prefix)
        device_keys[code] = raw
    cards = {}
    for e, uid in ((tech, "CARD0001"), (tech2, "CARD0002"), (disp, "CARD0003")):
        Credential.objects.create(kind="card", identifier_hash=credential_hash("card", uid), hint=uid[-4:], employee=e)
        cards[e.personnel_no] = uid
    eq = Equipment.objects.create(code="GA-2", name="Gidroagregat 2", kind="unit", location="Mashina zali",
                                  scada_unit=unit)
    bearing = SparePart.objects.create(code="PDSH-1", name="Podshipnik", quantity=Decimal("2"),
                                       min_quantity=Decimal("2"), unit_cost=Decimal("1000000"), tags="podshipnik")
    meters = {
        "gen": Meter.objects.create(code="H-GA-2", name="gen", kind="generation", unit=unit, serial="1"),
        "aux": Meter.objects.create(code="H-OZ", name="aux", kind="aux", serial="2"),
        "exp": Meter.objects.create(code="H-L1", name="export", kind="export", serial="3"),
    }
    return {"unit": unit, "tech": tech, "tech2": tech2, "disp": disp, "zones": zones, "device_keys": device_keys,
            "cards": cards, "equipment": eq, "bearing": bearing, "meters": meters, "day_shift": day,
            "night_shift": night}


def local(y, m, d, hh=0, mm=0):
    return timezone.make_aware(datetime(y, m, d, hh, mm))
