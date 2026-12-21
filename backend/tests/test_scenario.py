"""Taklifning 5-bo'limidagi modullararo ssenariy: GA-2 tebranishidan naryad yopilishigacha."""
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.access import service as access
from apps.access.models import AccessGrant, Credential
from apps.alerts.models import Alert, NotificationDelivery, NotificationRecipient
from apps.maintenance import service as eam
from apps.maintenance.models import WorkOrder
from apps.scada import service as scada
from apps.scada.models import Measurement, Parameter


@pytest.mark.django_db(transaction=False)
def test_vibration_alarm_to_closed_work_order(station, make_user, django_capture_on_commit_callbacks, settings):
    unit = station["unit"]
    NotificationRecipient.objects.create(name="Dispetcher", channel="telegram", address="123456789",
                                         modules=["scada"], min_severity="warning")
    # Oldingi 24 soat: barqaror ish (yo'qotishni hisoblash uchun o'rtacha quvvat)
    now = timezone.now()
    power = Parameter.objects.get(unit=unit, code="power_mw")
    Measurement.objects.bulk_create([Measurement(parameter=power, ts=now - timedelta(minutes=10 * i), value=36.0)
                                     for i in range(1, 140)])
    base = {"power_mw": 36, "voltage_kv": 10.5, "current_a": 2200, "speed_rpm": 187.5, "vibration": 2.2,
            "bearing_temp": 60, "oil_temp": 45}

    # 1. SCADA: tebranish avariya chegarasidan oshadi
    with django_capture_on_commit_callbacks(execute=True):
        scada.ingest(now, {**base, "vibration": 8.4, "bearing_temp": 79}, unit=unit)
    alert = Alert.objects.get(module="scada", severity="critical")
    # Telegram kanali: token sozlanmagan — yuborilmagani aniq qayd etiladi (yashirilmaydi)
    d = NotificationDelivery.objects.get(alert=alert)
    assert d.channel == "telegram" and d.status == "skipped"

    # 2–4. AI + EAM + HRM + SKUD
    wo = WorkOrder.objects.get(kind="emergency")
    assert wo.equipment == station["equipment"]
    assert wo.defect and wo.defect.source == "scada"
    assert wo.assignee == station["tech"]  # smenadagi malakali ta'mirchi
    assert wo.due_at - wo.created_at <= timedelta(hours=48, seconds=5)
    modules = list(wo.events.values_list("module", flat=True))
    for m in ("scada", "ai", "eam", "hrm", "skud"):
        assert m in modules
    assert wo.parts.filter(part=station["bearing"]).exists()  # omborda podshipnik zaxiralandi
    grant = AccessGrant.objects.get(work_order=wo)
    assert grant.zone.code == "MASH-ZAL"
    cred = Credential.objects.get(employee=station["tech"])
    _, decision = access.register_attempt(device=None, zone=grant.zone, direction="in", credential=cred)
    assert decision.granted  # SKUD kirishga ruxsat berdi va vaqtni qayd etdi

    # Takroriy signal yangi naryad ochmaydi
    with django_capture_on_commit_callbacks(execute=True):
        scada.ingest(now + timedelta(seconds=5), {**base, "vibration": 8.6, "bearing_temp": 81}, unit=unit)
    assert WorkOrder.objects.filter(kind="emergency").count() == 1

    # 5. Ta'mir: agregat to'xtatiladi, ish bajariladi, naryad yopiladi
    mgr = make_user("mgr", "maint_manager")
    eam.start(wo, mgr, take_out_of_service=True)
    WorkOrder.objects.filter(pk=wo.pk).update(downtime_start=now - timedelta(hours=3))
    wo.refresh_from_db()
    eam.complete(wo, mgr, 6, "Tayanch podshipnik almashtirildi, sentrovka tekshirildi", {})
    eam.close(wo, mgr)
    wo.refresh_from_db()
    assert wo.status == "closed"
    station["bearing"].refresh_from_db()
    assert station["bearing"].quantity == Decimal("1")  # hisobdan chiqarildi
    assert wo.energy_loss_mwh == pytest.approx(36.0 * 3, rel=0.02)  # ASKUYE yo'qotishi
    assert wo.energy_loss_uzs > 0
    grant.refresh_from_db()
    assert grant.revoked
    _, after = access.register_attempt(device=None, zone=grant.zone, direction="in", credential=cred)
    assert not after.granted  # naryad yopilgach ruxsat tugadi
    assert "askuye" in wo.events.values_list("module", flat=True)
