"""Modullararo ssenariy (taklif, 5-bo'lim).

1. SCADA avariya signali (tebranish/harorat) → ogohlantirish markazi → Telegram/SMS.
2. AI moduli trendni tahlil qiladi: ehtimoliy sabab va 48 soat ichida ko'rik tavsiyasi.
3. EAM avtomatik nuqson va naryad ochadi, omborda kerakli qism borligini tekshiradi.
4. HRM dan hozirgi smenadagi malakali ta'mirchi tanlanadi, SKUD unga mashina zaliga
   naryad muddatigacha vaqtinchalik ruxsat beradi.
5. Naryad yopilganda (maintenance.service.close) qism hisobdan chiqariladi, ruxsat
   bekor qilinadi va ASKUYE to'xtash davridagi yo'qotishni hisoblaydi.
"""
from __future__ import annotations

import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.alerts.models import Alert

logger = logging.getLogger("gidronazorat.incident")

MACHINE_HALL_CODE = "MASH-ZAL"
REPAIR_QUALIFICATION = "hydro_unit_repair"


@transaction.atomic
def on_critical_scada_alarm(alert_id: int):
    from apps.access.models import Zone
    from apps.access.service import grant_for_work_order
    from apps.hr.service import pick_qualified_technician
    from apps.maintenance import service as eam
    from apps.maintenance.models import Defect, Equipment, SparePart, WorkOrder
    from apps.scada.ai import diagnose_unit
    from apps.scada.models import Parameter

    alert = Alert.objects.select_for_update().filter(pk=alert_id).first()
    if alert is None or alert.data.get("work_order_id"):
        return None
    param = Parameter.objects.select_related("unit").filter(pk=alert.data.get("parameter_id")).first()
    if param is None or param.unit is None:
        return None
    unit = param.unit
    equipment = Equipment.objects.filter(scada_unit=unit, kind="unit").first()
    if equipment is None:
        logger.warning("Agregat %s uchun EAM uskunasi topilmadi", unit.code)
        return None

    # Bitta agregat uchun bir vaqtda bitta avariyaviy naryad: mavjud bo'lsa, unga bog'laymiz.
    existing = WorkOrder.objects.filter(equipment=equipment, kind="emergency",
                                        status__in=WorkOrder.OPEN_STATUSES).first()
    if existing:
        eam.event(existing, "scada", f"Takroriy signal: {alert.title}")
        alert.data = {**alert.data, "work_order_id": existing.id, "work_order_number": existing.number}
        alert.save(update_fields=["data"])
        return existing

    diag = diagnose_unit(unit)
    now = timezone.now()
    due = now + timedelta(hours=48)

    defect = Defect.objects.create(
        number=eam.next_defect_number(), equipment=equipment, severity="critical", source="scada", alert=alert,
        title=f"{param.name}: avariya chegarasidan oshdi",
        description=(f"{alert.title}. {alert.message}\n\nAI xulosasi: {diag['probable_cause'] or 'sabab aniqlanmadi'}. "
                     f"{diag['recommendation']}"),
    )
    wo = WorkOrder.objects.create(
        number=eam.next_wo_number(), title=f"{unit.code}: {diag['probable_cause'] or param.name + ' — tekshirish'}",
        kind="emergency", priority="urgent", equipment=equipment, defect=defect, alert=alert,
        required_qualification=REPAIR_QUALIFICATION, due_at=due, source="scada",
        description=f"SCADA avariyasi asosida avtomatik ochildi.\n{diag['recommendation']}",
    )
    eam.event(wo, "scada", f"Avariya signali: {alert.title}. Ogohlantirish markaziga tushdi va sozlangan kanallar (ekran, Telegram, SMS) orqali yuborildi.")
    if diag["probable_cause"]:
        conf = f", ishonch {int(diag['confidence'] * 100)}%" if diag.get("confidence") else ""
        eam.event(wo, "ai", f"Ehtimoliy sabab: {diag['probable_cause']} ({diag['evidence']}{conf}). "
                            f"{diag['recommendation']}")
    else:
        eam.event(wo, "ai", f"Trend tahlili: xavf darajasi — {diag['risk']}. {diag['recommendation']}")
    eam.event(wo, "eam", f"Nuqson {defect.number} va avariyaviy naryad {wo.number} avtomatik ochildi. Muddat: 48 soat.")

    part_name = diag.get("suggested_part")
    if part_name:
        part = SparePart.objects.filter(tags__icontains=part_name.lower()).order_by("-quantity").first() or \
            SparePart.objects.filter(name__icontains=part_name).order_by("-quantity").first()
        if part:
            eam.reserve_part(wo, part, 1)
        else:
            eam.event(wo, "eam", f"Omborda «{part_name}» turidagi qism ro'yxatda yo'q — ta'minot bo'limiga murojaat kerak.")

    tech = pick_qualified_technician(REPAIR_QUALIFICATION, now)
    if tech:
        eam.assign(wo, tech)
        zone = Zone.objects.filter(code=MACHINE_HALL_CODE).first()
        if zone:
            grant_for_work_order(wo, tech, zone, due)
            eam.event(wo, "skud", f"{tech.full_name} uchun «{zone.name}» zonasiga {timezone.localtime(due):%d.%m %H:%M} "
                                  f"gacha vaqtinchalik ruxsat berildi. Kirish vaqti SKUD jurnalida qayd etiladi.")
    else:
        eam.event(wo, "hrm", "Hozirgi smenada malakali ta'mirchi topilmadi — rahbar ijrochini qo'lda tayinlashi kerak.")

    alert.data = {**alert.data, "work_order_id": wo.id, "work_order_number": wo.number,
                  "ai": {k: diag[k] for k in ("risk", "probable_cause", "recommendation", "confidence")}}
    alert.save(update_fields=["data"])
    return wo
