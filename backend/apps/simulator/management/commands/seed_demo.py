"""Demo ma'lumotlar: stansiya tuzilmasi, xodimlar, smenalar, uskunalar, tarix.

Barcha ma'lumotlar SIMULYATSIYA. Real stansiya ma'lumotlari 0-bosqichdan keyin kiritiladi.
Demo foydalanuvchilar parollari tasodifiy yaratiladi va faqat bir marta ekranga chiqariladi.
"""
from __future__ import annotations

import random
import secrets
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.access.models import Credential, Device, VisitorPass, Zone, ZoneRule
from apps.access.service import credential_hash, register_attempt
from apps.accounts.models import User
from apps.alerts.models import Alert
from apps.core.device_auth import generate_key
from apps.energy.models import Meter, MeterReading, ProductionPlan
from apps.energy.service import INTERVAL, align
from apps.hr.models import Department, Employee, Holiday, Qualification, Shift, ShiftAssignment
from apps.hr.service import generate_timesheet
from apps.maintenance.service import next_defect_number, next_wo_number
from apps.maintenance.models import (
    Defect, Equipment, MaintenancePlan, SparePart, StockMovement, WorkOrder, WorkOrderEvent, WorkOrderPart,
)
from apps.scada.models import Measurement, Parameter, Unit, UnitStateChange
from apps.simulator import meters as sim_meters
from apps.simulator.engine import DRIFT_MAX_DAYS
from apps.simulator.models import SimState
from apps.simulator.physics import UNITS, station_values, unit_values

UNIT_PARAMS = [
    # code, name, uom, category, decimals, alarm_low, warn_low, warn_high, alarm_high, check_when_stopped
    ("power_mw", "Aktiv quvvat", "MVt", "electrical", 1, None, None, 41.0, 42.5, False),
    ("voltage_kv", "Stator kuchlanishi", "kV", "electrical", 2, 9.5, 10.0, 11.0, 11.5, False),
    ("current_a", "Stator toki", "A", "electrical", 0, None, None, 2450, 2600, False),
    ("speed_rpm", "Aylanish tezligi", "ayl/min", "mechanical", 1, 180, 184, 191, 196, False),
    ("vibration", "Podshipnik tebranishi", "mm/s", "mechanical", 2, None, None, 4.5, 7.1, True),
    ("bearing_temp", "Podshipnik harorati", "°C", "thermal", 1, None, None, 70, 80, True),
    ("oil_temp", "Moy harorati", "°C", "thermal", 1, None, None, 55, 65, True),
]
STATION_PARAMS = [
    ("upper_level", "Yuqori byef sathi", "m", "hydro", 2, 103.0, 105.0, 115.0, 116.5),
    ("lower_level", "Pastki byef sathi", "m", "hydro", 2, None, None, 56.0, 58.0),
    ("flow", "Suv sarfi", "m³/s", "hydro", 1, None, None, 300, 340),
    ("head", "Napor", "m", "hydro", 2, 50.0, 54.0, None, None),
]

FIRST = ["Aziz", "Bekzod", "Dilshod", "Eldor", "Farrux", "G'ayrat", "Husan", "Islom", "Javlon", "Komil", "Laziz",
         "Mansur", "Nodir", "Otabek", "Po'lat", "Rustam", "Sardor", "Temur", "Ulug'bek", "Shoxrux", "Zafar", "Anvar",
         "Botir", "Doniyor", "Erkin", "Nilufar", "Dilnoza", "Madina", "Gulnora", "Sevara", "Malika", "Kamola"]
LAST = ["Karimov", "Toshmatov", "Rahimov", "Yusupov", "Qodirov", "Saidov", "Ergashev", "Nazarov", "Abdullayev",
        "Xolmatov", "Mirzayev", "Sobirov", "Jo'rayev", "Umarov", "Ismoilov", "Valiyev", "Hamidov", "Aliyev"]


class Command(BaseCommand):
    help = "Demo (simulyatsiya) ma'lumotlarini yaratadi"

    def add_arguments(self, parser):
        parser.add_argument("--days", type=int, default=7, help="SCADA tarixi, kun")
        parser.add_argument("--force", action="store_true", help="Mavjud ma'lumot bo'lsa ham davom etish")

    def handle(self, *args, days: int, force: bool, **opts):
        if Unit.objects.exists() and not force:
            raise CommandError("Ma'lumotlar allaqachon mavjud. Qayta yaratish uchun bo'sh bazada ishga tushiring.")
        from django.core.cache import cache

        cache.set("gn:sim:pause", "1", timeout=1800)  # seed paytida simulyator to'xtab turadi
        try:
            self._run(days)
        finally:
            cache.delete("gn:sim:pause")

    def _run(self, days: int):
        random.seed(42)
        self.now = timezone.now().replace(microsecond=0)
        self.today = timezone.localdate()
        with transaction.atomic():
            units = self.scada()
            self.energy(units)
            emps = self.hr()
            zones = self.access(emps)
            self.maintenance(units, emps)
            passwords = self.users(emps)
        self.stdout.write("SCADA tarixi yozilmoqda...")
        self.history(units, days)
        self.meter_history(units, days=35)
        self.access_history(emps, zones, days=30)
        self.alerts_history(units)
        self.stdout.write(self.style.SUCCESS("Demo ma'lumotlar tayyor (SIMULYATSIYA)."))
        self.stdout.write("Demo foydalanuvchilar (parollar faqat hozir ko'rsatiladi):")
        for username, role, pw in passwords:
            self.stdout.write(f"  {username:<12} {role:<16} {pw}")

    # ------------------------------------------------------------------ SCADA
    def scada(self):
        units = []
        hours = {"GA-1": 18420.0, "GA-2": 1940.0, "GA-3": 24150.0}
        for i, (code, cfg) in enumerate(UNITS.items(), 1):
            u = Unit.objects.create(code=code, name=f"Gidroagregat №{i}", rated_mw=cfg["rated"], order=i,
                                    operating_hours=hours[code])
            for j, (pc, name, uom, cat, dec, al, wl, wh, ah, cws) in enumerate(UNIT_PARAMS):
                Parameter.objects.create(unit=u, code=pc, name=name, uom=uom, category=cat, decimals=dec, alarm_low=al,
                                         warn_low=wl, warn_high=wh, alarm_high=ah, check_when_stopped=cws, order=j,
                                         source_address=f"sim://{code}/{pc}")
            units.append(u)
        for j, (pc, name, uom, cat, dec, al, wl, wh, ah) in enumerate(STATION_PARAMS):
            Parameter.objects.create(unit=None, code=pc, name=name, uom=uom, category=cat, decimals=dec, alarm_low=al,
                                     warn_low=wl, warn_high=wh, alarm_high=ah, order=j, source_address=f"sim://GES/{pc}")
        state = SimState.get()
        state.drift_start = self.now - timedelta(days=DRIFT_MAX_DAYS - 0.3)
        state.save()
        return units

    def history(self, units, days):
        state = SimState.get()
        params = {(p.unit_id, p.code): p for p in Parameter.objects.all()}
        start = self.now - timedelta(days=days)
        t = start.replace(second=0) - timedelta(minutes=start.minute % 5)
        rows = []
        step = timedelta(minutes=5)
        drift_start = state.drift_start
        while t < self.now:
            total = 0.0
            for u in units:
                drift = 0.0
                if u.code == "GA-2" and drift_start:
                    drift = max(0.0, min(DRIFT_MAX_DAYS, (t - drift_start).total_seconds() / 86400))
                vals = unit_values(u.code, t, drift_days=drift)
                total += vals["power_mw"]
                for code, v in vals.items():
                    rows.append(Measurement(parameter=params[(u.id, code)], ts=t, value=v, quality="simulated"))
            for code, v in station_values(t, total).items():
                rows.append(Measurement(parameter=params[(None, code)], ts=t, value=v, quality="simulated"))
            if len(rows) > 20000:
                Measurement.objects.bulk_create(rows)
                rows = []
            t += step
        Measurement.objects.bulk_create(rows)
        for u in units:
            UnitStateChange.objects.create(unit=u, ts=start, state="running")
            u.state, u.state_since = "running", start
            u.save(update_fields=["state", "state_since"])

    # ------------------------------------------------------------------ ASKUYE
    def energy(self, units):
        for u in units:
            Meter.objects.create(code=f"H-{u.code}", name=f"{u.code} generator hisoblagichi", kind="generation", unit=u,
                                 serial=f"SEM{secrets.randbelow(10**7):07d}", model_name="Tijorat hisoblagichi 0.2S",
                                 verification_due=self.today + timedelta(days=400))
        Meter.objects.create(code="H-OZ", name="O'z ehtiyoji (TSN) hisoblagichi", kind="aux",
                             serial=f"SEM{secrets.randbelow(10**7):07d}", model_name="Tijorat hisoblagichi 0.5S",
                             verification_due=self.today + timedelta(days=45))
        for i in (1, 2):
            Meter.objects.create(code=f"H-L{i}", name=f"110 kV {i}-liniya (tarmoqqa uzatish)", kind="export",
                                 serial=f"SEM{secrets.randbelow(10**7):07d}", model_name="Tijorat hisoblagichi 0.2S",
                                 verification_due=self.today + timedelta(days=300))
        start = self.today.replace(day=1) - timedelta(days=40)
        d = start
        while d <= self.today + timedelta(days=40):
            ProductionPlan.objects.create(date=d, plan_mwh=round(2050 + 150 * random.random() - 60 * (d.weekday() == 6)))
            d += timedelta(days=1)

    def meter_history(self, units, days):
        meters = list(Meter.objects.select_related("unit"))
        end = align(self.now)
        t = end - timedelta(days=days)
        gap_from = align(self.now - timedelta(hours=20))
        gap_to = gap_from + timedelta(hours=3)
        rows = []
        while t < end:
            v = sim_meters.interval_values(t)
            for m in meters:
                if m.code == "H-L2" and gap_from <= t < gap_to:
                    continue  # aloqa uzilishi simulyatsiyasi — «Qayta yuklash» demosi uchun
                if m.kind == "generation":
                    kwh = v["gen"][m.unit.code]
                elif m.kind == "aux":
                    kwh = v["aux"]
                else:
                    kwh = v["export_1"] if m.code.endswith("1") else v["export_2"]
                rows.append(MeterReading(meter=m, period_start=t, active_kwh=round(kwh, 3),
                                         reactive_kvarh=round(kwh * 0.3, 3), source="auto"))
            t += INTERVAL
        MeterReading.objects.bulk_create(rows, batch_size=5000, ignore_conflicts=True)
        Meter.objects.update(last_reading_at=end)

    # ------------------------------------------------------------------ HRM
    def hr(self):
        deps = {n: Department.objects.create(name=n) for n in
                ["Rahbariyat", "Ekspluatatsiya va dispetcherlik", "Ta'mir xizmati", "Energiya hisobi",
                 "Kadrlar bo'limi", "Qo'riqlash xizmati"]}
        Shift.objects.create(code="D", name="Kunduzgi (08:00–20:00)", start_time=time(8), hours=12)
        Shift.objects.create(code="N", name="Tungi (20:00–08:00)", start_time=time(20), hours=12)
        Holiday.objects.create(date=date(self.today.year, 12, 8), name="Konstitutsiya kuni")
        Holiday.objects.create(date=date(self.today.year + 1, 1, 1), name="Yangi yil")
        names = iter(random.sample([f"{f} {l}" for f in FIRST for l in LAST], 60))
        counter = iter(range(1001, 2000))

        def emp(dep, position, category, rate, group=""):
            return Employee.objects.create(personnel_no=f"T{next(counter)}", full_name=next(names),
                                           department=deps[dep], position=position, category=category,
                                           phone=f"+99890{secrets.randbelow(10**7):07d}",
                                           hire_date=self.today - timedelta(days=random.randint(200, 4000)),
                                           electrical_safety_group=group, hourly_rate=Decimal(rate))

        e = {"crews": {c: [] for c in "ABCD"}}
        e["director"] = emp("Rahbariyat", "Stansiya direktori", "management", "95000")
        e["chief"] = emp("Rahbariyat", "Bosh muhandis", "management", "85000", "V")
        e["maint_manager"] = emp("Ta'mir xizmati", "Ta'mir xizmati boshlig'i", "maintenance", "70000", "V")
        e["energy"] = emp("Energiya hisobi", "Yetakchi energetik", "operations", "60000", "IV")
        e["hr"] = emp("Kadrlar bo'limi", "Kadrlar bo'limi inspektori", "administration", "45000")
        for crew in "ABCD":
            e["crews"][crew].append(emp("Ekspluatatsiya va dispetcherlik", "Smena boshlig'i", "operations", "62000", "V"))
            e["crews"][crew].append(emp("Ekspluatatsiya va dispetcherlik", "Navbatchi dispetcher", "operations", "52000", "IV"))
            e["crews"][crew].append(emp("Ta'mir xizmati", "Gidroagregat ta'mirchisi", "maintenance", "50000", "IV"))
            e["crews"][crew].append(emp("Ta'mir xizmati", "Elektr montyor", "maintenance", "48000", "IV"))
            e["crews"][crew].append(emp("Qo'riqlash xizmati", "Qo'riqchi", "security", "35000"))
        # Malakalar / ruxsatnomalar
        for x in [e["chief"], e["maint_manager"], e["energy"]] + [p for c in e["crews"].values() for p in c]:
            if x.category in ("operations", "maintenance", "management"):
                Qualification.objects.create(employee=x, kind="electrical_safety", number=f"ES-{x.personnel_no}",
                                             issued_on=self.today - timedelta(days=200),
                                             expires_on=self.today + timedelta(days=165 + random.randint(0, 120)))
            if x.position == "Gidroagregat ta'mirchisi":
                Qualification.objects.create(employee=x, kind="hydro_unit_repair", number=f"GR-{x.personnel_no}",
                                             issued_on=self.today - timedelta(days=300),
                                             expires_on=self.today + timedelta(days=400))
            if x.position == "Elektr montyor":
                Qualification.objects.create(employee=x, kind="relay_protection", number=f"RH-{x.personnel_no}",
                                             issued_on=self.today - timedelta(days=300),
                                             expires_on=self.today + timedelta(days=300))
            if x.category in ("operations", "maintenance", "security"):
                Qualification.objects.create(employee=x, kind="fire_safety", number=f"YX-{x.personnel_no}",
                                             issued_on=self.today - timedelta(days=100),
                                             expires_on=self.today + timedelta(days=265))
        # Attestatsiya demo holatlari: biri muddati o'tgan, biri yaqinlashmoqda
        expired = e["crews"]["B"][3]
        Qualification.objects.filter(employee=expired, kind="electrical_safety").update(
            issued_on=self.today - timedelta(days=380), expires_on=self.today - timedelta(days=12))
        expiring = e["crews"]["C"][2]
        Qualification.objects.filter(employee=expiring, kind="hydro_unit_repair").update(
            expires_on=self.today + timedelta(days=9))
        # Smena jadvali: 4 brigada, «kunduzgi — tungi — dam — dam» aylanishi
        pattern = ["D", "N", None, None]
        shifts = {s.code: s for s in Shift.objects.all()}
        offset = {"A": 0, "B": 3, "C": 2, "D": 1}
        d = self.today - timedelta(days=35)
        rows = []
        while d <= self.today + timedelta(days=14):
            idx = (d - date(2026, 1, 1)).days
            for crew, members in e["crews"].items():
                code = pattern[(idx + offset[crew]) % 4]
                if code:
                    rows += [ShiftAssignment(employee=m, date=d, shift=shifts[code]) for m in members]
            d += timedelta(days=1)
        ShiftAssignment.objects.bulk_create(rows)
        e["all"] = list(Employee.objects.all())
        return e

    # ------------------------------------------------------------------ SKUD
    def access(self, e):
        z = {}
        spec = [("KPP", "Asosiy kirish (KPP)", True, False, ""), ("MAMURIY", "Ma'muriy bino", False, False, ""),
                ("BOSHQ", "Markaziy boshqaruv xonasi", False, False, ""),
                ("MASH-ZAL", "Mashina zali", False, True, "electrical_safety"),
                ("PS-110", "110 kV podstansiya", False, True, "electrical_safety"),
                ("USTAXONA", "Ta'mir ustaxonasi", False, False, ""), ("OMBOR", "Ehtiyot qismlar ombori", False, False, "")]
        for i, (code, name, perim, haz, req) in enumerate(spec):
            z[code] = Zone.objects.create(code=code, name=name, is_perimeter=perim, hazardous=haz,
                                          required_qualification=req, order=i)
        rules = {"operations": ["BOSHQ", "MASH-ZAL", "PS-110", "MAMURIY"], "maintenance": ["USTAXONA", "OMBOR", "MAMURIY"],
                 "management": ["MAMURIY", "BOSHQ", "MASH-ZAL"], "administration": ["MAMURIY"],
                 "security": ["MAMURIY", "BOSHQ", "USTAXONA", "OMBOR"]}
        for cat, codes in rules.items():
            for c in codes:
                ZoneRule.objects.create(zone=z[c], category=cat)
        kinds = {"KPP": "turnstile", "MAMURIY": "qr", "BOSHQ": "face", "MASH-ZAL": "card", "PS-110": "card",
                 "USTAXONA": "card", "OMBOR": "card"}
        for code, zone in z.items():
            _raw, digest, prefix = generate_key()  # demo terminallar kalitlari saqlanmaydi; kerak bo'lsa yangilanadi
            Device.objects.create(code=f"T-{code}", name=f"{zone.name} terminali", zone=zone, kind=kinds[code],
                                  key_hash=digest, key_prefix=prefix, last_seen=self.now)
        for emp in e["all"]:
            uid = f"{secrets.randbelow(16**8):08X}"
            Credential.objects.create(kind="card", identifier_hash=credential_hash("card", uid), hint=uid[-4:],
                                      employee=emp)
        return z

    def access_history(self, e, z, days):
        """SKUD tarixi: smena jadvali bo'yicha kirish-chiqish (tabel shu ma'lumotdan shakllanadi)."""
        rnd = random.Random(7)
        tz = timezone.get_current_timezone()
        kpp, boshq = z["KPP"], z["BOSHQ"]
        dev_kpp = kpp.devices.first()
        late_emp = e["crews"]["A"][1]
        absent_emp = e["crews"]["D"][4]
        start_day = self.today - timedelta(days=days)
        creds = {c.employee_id: c for c in Credential.objects.filter(employee__isnull=False)}
        for a in ShiftAssignment.objects.filter(date__gte=start_day, date__lte=self.today).select_related("shift", "employee"):
            s0 = datetime.combine(a.date, a.shift.start_time, tz)
            s1 = s0 + timedelta(hours=a.shift.hours)
            if s0 > self.now:
                continue
            if a.employee_id == absent_emp.id and a.date == self.today - timedelta(days=3):
                continue
            arrive = s0 - timedelta(minutes=rnd.randint(5, 25))
            if a.employee_id == late_emp.id and (self.today - a.date).days in (2, 9):
                arrive = s0 + timedelta(minutes=rnd.randint(20, 40))
            leave = s1 + timedelta(minutes=rnd.randint(3, 20))
            cred = creds.get(a.employee_id)
            register_attempt(device=dev_kpp, zone=kpp, direction="in", credential=cred, at=arrive, simulated=True)
            if a.employee.category == "operations":
                register_attempt(device=boshq.devices.first(), zone=boshq, direction="in", credential=cred,
                                 at=arrive + timedelta(minutes=4), simulated=True)
            if leave < self.now:
                if a.employee.category == "operations":
                    register_attempt(device=boshq.devices.first(), zone=boshq, direction="out", credential=cred,
                                     at=leave - timedelta(minutes=4), simulated=True)
                register_attempt(device=dev_kpp, zone=kpp, direction="out", credential=cred, at=leave, simulated=True)
        # Kunduzgi ma'muriy xodimlar (dushanba–juma, 09:00–18:00)
        for emp in [e["director"], e["chief"], e["maint_manager"], e["energy"], e["hr"]]:
            d = start_day
            while d <= self.today:
                if d.weekday() < 5:
                    a0 = datetime.combine(d, time(8, 40), tz) + timedelta(minutes=rnd.randint(0, 25))
                    a1 = datetime.combine(d, time(18, 0), tz) + timedelta(minutes=rnd.randint(0, 40))
                    if a0 < self.now:
                        register_attempt(device=dev_kpp, zone=kpp, direction="in", credential=creds[emp.id], at=a0,
                                         simulated=True)
                    if a1 < self.now:
                        register_attempt(device=dev_kpp, zone=kpp, direction="out", credential=creds[emp.id], at=a1,
                                         simulated=True)
                d += timedelta(days=1)
        # Mehmon (pudratchi) va ruxsatsiz urinish
        host = e["chief"]
        admin = User.objects.filter(role="admin").first()
        vp = VisitorPass.objects.create(number=f"M-{self.today.year}-0001", full_name="Sherzod Rasulov",
                                        organization="«GidroServis» MChJ (pudratchi)", purpose="Zatvor yuritmasini ko'rik",
                                        is_contractor=True, host=host, valid_from=self.now - timedelta(hours=3),
                                        valid_to=self.now + timedelta(days=5), created_by=admin)
        vp.zones.add(z["KPP"], z["USTAXONA"])
        qr = Credential.objects.create(kind="qr", identifier_hash=credential_hash("qr", secrets.token_urlsafe(12)),
                                       hint="QR01", visitor_pass=vp)
        register_attempt(device=dev_kpp, zone=kpp, direction="in", credential=qr, at=self.now - timedelta(hours=2),
                         simulated=True)
        register_attempt(device=z["MASH-ZAL"].devices.first(), zone=z["MASH-ZAL"], direction="in",
                         credential=creds[e["crews"]["B"][3].id], at=self.now - timedelta(hours=5), simulated=True)
        for d in range(1, days):
            generate_timesheet(self.today - timedelta(days=d))

    # ------------------------------------------------------------------ EAM
    def maintenance(self, units, e):
        eq = {}
        for u in units:
            eq[u.code] = Equipment.objects.create(code=u.code, name=f"Gidroagregat №{u.order} (PL-turbina + SV generator)",
                                                  kind="unit", location="Mashina zali", scada_unit=u,
                                                  manufacturer="(0-bosqichda aniqlanadi)", serial=f"GA{u.order}-1987",
                                                  commissioned_on=date(1987, 6, 1) if u.code != "GA-2" else date(2025, 11, 20),
                                                  operating_hours=u.operating_hours)
        for code, name, kind, loc in [("TR-1", "Blok transformatori T-1 (63 MVA)", "transformer", "Ochiq taqsimlash qurilmasi"),
                                      ("TR-2", "Blok transformatori T-2 (63 MVA)", "transformer", "Ochiq taqsimlash qurilmasi"),
                                      ("ORU-110", "110 kV ochiq taqsimlash qurilmasi", "switchgear", "110 kV podstansiya"),
                                      ("ZT-1", "Suv qabul qilish zatvori №1", "gate", "To'g'on"),
                                      ("NS-1", "Drenaj nasosi №1", "pump", "Mashina zali, -2 qavat")]:
            eq[code] = Equipment.objects.create(code=code, name=name, kind=kind, location=loc,
                                                commissioned_on=date(1987, 6, 1))
        plans = []
        for u in units:
            last = {"GA-1": 17100, "GA-2": 0, "GA-3": 22300}[u.code]
            plans.append(MaintenancePlan.objects.create(
                equipment=eq[u.code], title="Podshipniklarni ko'rik va moylash", trigger="hours", interval_hours=2000,
                last_done_hours=last, last_done_at=self.now - timedelta(days=60),
                required_qualification="hydro_unit_repair", estimated_hours=6))
            MaintenancePlan.objects.create(equipment=eq[u.code], title="Kapital ta'mir", trigger="hours",
                                           interval_hours=40000, last_done_hours=max(0, last - 15000),
                                           required_qualification="hydro_unit_repair", estimated_hours=600)
        for code in ("TR-1", "TR-2"):
            MaintenancePlan.objects.create(equipment=eq[code], title="Transformator moyini tahlil qilish",
                                           trigger="calendar", interval_days=180,
                                           last_done_at=self.now - timedelta(days=176 if code == "TR-1" else 40),
                                           required_qualification="electrical_safety", estimated_hours=3)
        MaintenancePlan.objects.create(equipment=eq["ORU-110"], title="Rele himoyasini tekshirish", trigger="calendar",
                                       interval_days=365, last_done_at=self.now - timedelta(days=372),
                                       required_qualification="relay_protection", estimated_hours=16)
        MaintenancePlan.objects.create(equipment=eq["NS-1"], title="Nasos zichlagichlarini almashtirish",
                                       trigger="calendar", interval_days=90, last_done_at=self.now - timedelta(days=30),
                                       estimated_hours=4)
        parts = [("PDSH-6330", "Podshipnik 6330 (yo'naltiruvchi)", "dona", 2, 2, "18500000", 45, "podshipnik"),
                 ("PDSH-23140", "Podshipnik 23140 (tayanch)", "dona", 3, 1, "26000000", 60, "podshipnik"),
                 ("MF-200", "Moy filtri MF-200", "dona", 14, 6, "850000", 14, "moy filtri"),
                 ("TM-46", "Turbina moyi TP-46", "litr", 640, 400, "42000", 21, "moy"),
                 ("ZCH-120", "Val zichlagichi 120 mm", "dona", 3, 4, "2300000", 30, "zichlagich"),
                 ("RL-110", "Himoya relesi (110 kV)", "dona", 2, 1, "9800000", 60, "rele"),
                 ("DT-VIB", "Tebranish datchigi", "dona", 4, 2, "3400000", 30, "datchik"),
                 ("IZ-110", "Tayanch izolyator 110 kV", "dona", 6, 4, "1900000", 40, "izolyator")]
        sp = {}
        for code, name, uom, q, mn, cost, lead, tags in parts:
            sp[code] = SparePart.objects.create(code=code, name=name, uom=uom, quantity=q, min_quantity=mn,
                                                unit_cost=Decimal(cost), lead_time_days=lead, tags=tags,
                                                location="Ombor, A-qator")
            StockMovement.objects.create(part=sp[code], delta=q, kind="receipt", note="Boshlang'ich qoldiq")
        # Tarixiy yopilgan naryadlar (xarajat va tarix hisobotlari uchun)
        tech = e["crews"]["A"][2]
        for i, (code, title, days_ago, labor, part, qty) in enumerate([
            ("GA-1", "Moy filtrlarini almashtirish", 40, 5, "MF-200", 2),
            ("GA-3", "Podshipniklarni ko'rik va moylash", 75, 6, "TM-46", 60),
            ("TR-2", "Transformator moyini tahlil qilish", 40, 3, None, 0),
            ("NS-1", "Nasos zichlagichlarini almashtirish", 30, 4, "ZCH-120", 1)], 1):
            closed = self.now - timedelta(days=days_ago)
            wo = WorkOrder.objects.create(number=next_wo_number(), title=title, kind="planned",
                                          priority="normal", status="closed", equipment=eq[code], assignee=tech,
                                          required_qualification="", started_at=closed - timedelta(hours=labor + 1),
                                          completed_at=closed - timedelta(hours=1), closed_at=closed,
                                          due_at=closed + timedelta(days=2), labor_hours=labor,
                                          completion_notes="Ish rejaga muvofiq bajarildi.",
                                          labor_cost=Decimal(labor) * tech.hourly_rate, source="ppr")
            WorkOrderEvent.objects.create(work_order=wo, module="eam", text="Naryad yopildi (tarixiy ma'lumot)")
            if part:
                WorkOrderPart.objects.create(work_order=wo, part=sp[part], quantity_planned=qty, quantity_used=qty)
                wo.parts_cost = Decimal(qty) * sp[part].unit_cost
                wo.save(update_fields=["parts_cost"])
        d = Defect.objects.create(number=next_defect_number(), equipment=eq["ZT-1"], severity="medium",
                                  title="Zatvor yuritmasida begona shovqin",
                                  description="Ko'tarishda yuritma reduktoridan davriy shovqin eshitiladi. Pudratchi ko'rigi rejalashtirilgan.",
                                  source="manual")
        wo = WorkOrder.objects.create(number=next_wo_number(), title="Zatvor yuritmasi reduktorini ko'rik",
                                      kind="corrective", priority="normal", equipment=eq["ZT-1"], defect=d,
                                      due_at=self.now + timedelta(days=4), description=d.description)
        WorkOrderEvent.objects.create(work_order=wo, module="eam", text=f"Nuqson {d.number} bo'yicha naryad ochildi")

    # ------------------------------------------------------------------ Foydalanuvchilar
    def users(self, e):
        spec = [("admin", "admin", "Tizim administratori", None), ("rahbar", "management", None, e["director"]),
                ("smena", "shift_lead", None, e["crews"]["A"][0]), ("dispetcher", "dispatcher", None, e["crews"]["A"][1]),
                ("energetik", "energy", None, e["energy"]), ("tamir", "maint_manager", None, e["maint_manager"]),
                ("tamirchi", "technician", None, e["crews"]["A"][2]), ("kadrlar", "hr", None, e["hr"]),
                ("qoriqlash", "security", None, e["crews"]["A"][4])]
        out = []
        for username, role, name, emp in spec:
            pw = "Gn-" + secrets.token_urlsafe(12)
            u = User(username=username, role=role, full_name=name or emp.full_name)
            u.set_password(pw)
            u.save()
            if emp:
                emp.user = u
                emp.save(update_fields=["user"])
            out.append((username, role, pw))
        return out

    def alerts_history(self, units):
        """O'tgan smenalardagi tasdiqlangan signallar (javob vaqti ko'rsatkichi uchun)."""
        dispatcher = User.objects.get(username="dispetcher")
        p = Parameter.objects.get(unit=units[0], code="bearing_temp")
        for days_ago, resp in [(6, 95), (4, 140), (2, 60)]:
            t = self.now - timedelta(days=days_ago, hours=3)
            a = Alert.objects.create(module="scada", category="param_thermal", severity="warning",
                                     title=f"GA-1: {p.name} — 70.6 °C", message="Ogohlantirish chegarasi (tarixiy).",
                                     dedup_key=f"hist:{days_ago}", status="cleared", cleared_at=t + timedelta(minutes=30),
                                     acknowledged=True, ack_by=dispatcher, ack_at=t + timedelta(seconds=resp),
                                     ack_comment="Yuklama kamaytirildi, kuzatuvda.", simulated=True)
            Alert.objects.filter(pk=a.pk).update(created_at=t)
