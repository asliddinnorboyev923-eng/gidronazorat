from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.alerts import service as alerts

from .models import Defect, Equipment, MaintenancePlan, SparePart, StockMovement, WorkOrder, WorkOrderEvent, WorkOrderPart


def _next_number(model, prefix: str) -> str:
    year = timezone.localtime().year
    last = (model.objects.filter(number__startswith=f"{prefix}-{year}-").order_by("-number")
            .values_list("number", flat=True).first())
    n = int(last.rsplit("-", 1)[1]) + 1 if last else 1
    return f"{prefix}-{year}-{n:04d}"


def next_defect_number() -> str:
    return _next_number(Defect, "ND")


def next_wo_number() -> str:
    return _next_number(WorkOrder, "NR")


def q(value) -> str:
    """Miqdorni ortiqcha nollarsiz ko'rsatish: 3.00 → 3, 2.50 → 2.5."""
    d = Decimal(str(value)).normalize()
    return f"{d:f}"


def event(wo: WorkOrder, module: str, text: str, user=None):
    return WorkOrderEvent.objects.create(work_order=wo, module=module, text=text[:400], user=user)


def reserve_part(wo: WorkOrder, part: SparePart, qty) -> tuple[WorkOrderPart, bool]:
    qty = Decimal(str(qty))
    available = part.available
    line, _ = WorkOrderPart.objects.update_or_create(work_order=wo, part=part, defaults={"quantity_planned": qty})
    enough = available >= qty
    event(wo, "eam", f"Ombor: {part.name} — kerak {q(qty)} {part.uom}, mavjud {q(available)} {part.uom}"
                     f" ({'yetarli' if enough else 'YETARLI EMAS'})")
    if not enough:
        alerts.raise_alert(module="maintenance", category="stock_shortage", severity="warning",
                           dedup_key=f"eam:shortage:{part.id}:{wo.id}",
                           title=f"{wo.number}: omborda «{part.name}» yetarli emas",
                           message=f"Kerak {q(qty)}, mavjud {q(available)}. Yetkazib berish muddati ~{part.lead_time_days} kun.",
                           data={"part_id": part.id, "work_order_id": wo.id})
    return line, enough


@transaction.atomic
def create_from_plan(plan: MaintenancePlan, user) -> WorkOrder:
    if WorkOrder.objects.filter(plan=plan, status__in=WorkOrder.OPEN_STATUSES).exists():
        raise ValidationError("Bu PPR bo'yicha ochiq naryad mavjud.")
    info = plan.due_info()
    wo = WorkOrder.objects.create(
        number=next_wo_number(), title=plan.title, kind="planned", priority="normal", equipment=plan.equipment,
        plan=plan, required_qualification=plan.required_qualification, created_by=user, source="ppr",
        due_at=info.get("next_due_date"), description=f"PPR: {plan.get_trigger_display()}",
    )
    event(wo, "eam", "PPR rejasidan naryad yaratildi", user)
    return wo


@transaction.atomic
def assign(wo: WorkOrder, employee, user=None) -> WorkOrder:
    from apps.hr.service import is_qualified

    if wo.status not in ("open", "assigned"):
        raise ValidationError("Faqat ochiq naryadga ijrochi tayinlanadi.")
    if employee.status != "active":
        raise ValidationError("Xodim faol emas.")
    if employee.category != "maintenance":
        raise ValidationError("Naryad faqat ta'mir xizmati xodimiga tayinlanadi.")
    if not is_qualified(employee, wo.required_qualification, timezone.localdate()):
        raise ValidationError("Xodimda talab qilinadigan amaldagi malaka/ruxsatnoma yo'q (EAM da ishga faqat malakali "
                              "xodim tayinlanadi).")
    wo.assignee = employee
    wo.status = "assigned"
    wo.save(update_fields=["assignee", "status"])
    event(wo, "hrm", f"Ijrochi tayinlandi: {employee.full_name} ({employee.position})", user)
    return wo


@transaction.atomic
def start(wo: WorkOrder, user, take_out_of_service: bool) -> WorkOrder:
    if wo.status != "assigned":
        raise ValidationError("Naryadni boshlash uchun avval ijrochi tayinlanishi kerak.")
    now = timezone.now()
    wo.status = "in_progress"
    wo.started_at = now
    fields = ["status", "started_at"]
    if take_out_of_service:
        wo.downtime_start = now
        fields.append("downtime_start")
        Equipment.objects.filter(pk=wo.equipment_id).update(status="under_repair")
    wo.save(update_fields=fields)
    if wo.defect_id:
        Defect.objects.filter(pk=wo.defect_id).update(status="in_work")
    event(wo, "eam", "Ish boshlandi" + (" — uskuna ta'mirga chiqarildi" if take_out_of_service else ""), user)
    return wo


@transaction.atomic
def complete(wo: WorkOrder, user, labor_hours: float, notes: str, used: dict[int, Decimal]) -> WorkOrder:
    if wo.status != "in_progress":
        raise ValidationError("Faqat bajarilayotgan naryad yakunlanadi.")
    if labor_hours <= 0 or labor_hours > 1000:
        raise ValidationError({"labor_hours": "Mehnat sarfi (soat) noto'g'ri."})
    now = timezone.now()
    for line in wo.parts.select_related("part"):
        q = used.get(line.part_id, line.quantity_planned)
        if q < 0:
            raise ValidationError("Sarflangan miqdor manfiy bo'lishi mumkin emas.")
        line.quantity_used = q
        line.save(update_fields=["quantity_used"])
    wo.status = "done"
    wo.completed_at = now
    wo.labor_hours = labor_hours
    wo.completion_notes = notes[:2000]
    fields = ["status", "completed_at", "labor_hours", "completion_notes"]
    if wo.downtime_start and not wo.downtime_end:
        wo.downtime_end = now
        fields.append("downtime_end")
    wo.save(update_fields=fields)
    event(wo, "eam", f"Ish bajarildi ({labor_hours} soat). Rahbar tasdig'i kutilmoqda.", user)
    return wo


@transaction.atomic
def close(wo: WorkOrder, user) -> WorkOrder:
    """Naryadni yopish: qismlar hisobdan chiqariladi, vaqtinchalik ruxsatlar bekor qilinadi, yo'qotish hisoblanadi."""
    from apps.access.service import revoke_work_order_grants
    from apps.energy.service import downtime_loss

    if wo.status != "done":
        raise ValidationError("Faqat bajarilgan naryad yopiladi.")
    now = timezone.now()
    parts_cost = Decimal("0")
    for line in wo.parts.select_related("part").select_for_update():
        qty = line.quantity_used if line.quantity_used is not None else line.quantity_planned
        if qty <= 0:
            continue
        part = SparePart.objects.select_for_update().get(pk=line.part_id)
        if part.quantity < qty:
            raise ValidationError(f"Omborda «{part.name}» yetarli emas ({q(part.quantity)} < {q(qty)}). Avval kirim qiling.")
        part.quantity -= qty
        part.save(update_fields=["quantity"])
        StockMovement.objects.create(part=part, delta=-qty, kind="issue", work_order=wo, user=user,
                                     note=f"Naryad {wo.number}")
        parts_cost += qty * part.unit_cost
        event(wo, "eam", f"Ombordan hisobdan chiqarildi: {part.name} — {q(qty)} {part.uom} (qoldiq {q(part.quantity)})", user)
        check_part_stock(part)
    wo.parts_cost = parts_cost
    rate = wo.assignee.hourly_rate if wo.assignee else Decimal("0")
    wo.labor_cost = Decimal(str(wo.labor_hours)) * rate
    revoked = revoke_work_order_grants(wo)
    if revoked:
        event(wo, "skud", f"Naryad bo'yicha vaqtinchalik ruxsatlar bekor qilindi ({revoked} ta)", user)
    if wo.downtime_start and wo.downtime_end and wo.equipment.scada_unit_id:
        loss = downtime_loss(wo.equipment.scada_unit, wo.downtime_start, wo.downtime_end)
        wo.energy_loss_mwh = loss["mwh"]
        wo.energy_loss_uzs = loss["uzs"]
        event(wo, "askuye", f"To'xtash davri {loss['hours']} soat: ishlab chiqarish yo'qotishi {loss['mwh']} MVt·soat "
                            f"(≈ {loss['uzs']:,.0f} so'm)".replace(",", " "), user)
    wo.status = "closed"
    wo.closed_at = now
    wo.save(update_fields=["status", "closed_at", "parts_cost", "labor_cost", "energy_loss_mwh", "energy_loss_uzs"])
    Equipment.objects.filter(pk=wo.equipment_id, status="under_repair").update(status="in_service")
    if wo.defect_id:
        Defect.objects.filter(pk=wo.defect_id).update(status="resolved")
    if wo.plan_id:
        plan = wo.plan
        plan.last_done_at = wo.completed_at or now
        plan.last_done_hours = wo.equipment.operating_hours
        plan.save(update_fields=["last_done_at", "last_done_hours"])
        alerts.clear_alert(f"eam:ppr:{plan.id}")
    event(wo, "eam", "Naryad yopildi", user)
    return wo


@transaction.atomic
def cancel(wo: WorkOrder, user, reason: str) -> WorkOrder:
    from apps.access.service import revoke_work_order_grants

    if wo.status in ("closed", "cancelled"):
        raise ValidationError("Naryad allaqachon yopilgan.")
    if len(reason.strip()) < 5:
        raise ValidationError({"reason": "Bekor qilish sababini kiriting."})
    wo.status = "cancelled"
    wo.closed_at = timezone.now()
    wo.save(update_fields=["status", "closed_at"])
    revoke_work_order_grants(wo)
    Equipment.objects.filter(pk=wo.equipment_id, status="under_repair").update(status="in_service")
    event(wo, "eam", f"Bekor qilindi: {reason[:300]}", user)
    return wo


def check_part_stock(part: SparePart):
    key = f"eam:stock:{part.id}"
    if part.quantity <= part.min_quantity:
        order_by = timezone.localdate()
        alerts.raise_alert(module="maintenance", category="low_stock", severity="warning", dedup_key=key,
                           title=f"Ombor: «{part.name}» minimal zaxiradan kam ({q(part.quantity)} {part.uom})",
                           message=f"Minimal zaxira {q(part.min_quantity)} {part.uom}. Yetkazib berish ~{part.lead_time_days} "
                                   f"kun — buyurtmani {order_by:%d.%m.%Y} gacha bering.",
                           data={"part_id": part.id})
    else:
        alerts.clear_alert(key)


def stock_check() -> int:
    n = 0
    for part in SparePart.objects.all():
        check_part_stock(part)
        n += 1
    return n


def ppr_reminders() -> int:
    n = 0
    for plan in MaintenancePlan.objects.filter(active=True).select_related("equipment"):
        info = plan.due_info()
        key = f"eam:ppr:{plan.id}"
        if info["status"] in ("due_soon", "overdue"):
            has_wo = WorkOrder.objects.filter(plan=plan, status__in=WorkOrder.OPEN_STATUSES).exists()
            label = "muddati o'tgan" if info["status"] == "overdue" else "yaqinlashmoqda"
            when = timezone.localtime(info["next_due_date"]).strftime("%d.%m.%Y") if info.get("next_due_date") else "—"
            alerts.raise_alert(
                module="maintenance", category="ppr_due", dedup_key=key,
                severity="warning",
                title=f"PPR {label}: {plan}",
                message=f"Reja sanasi: {when}." + (" Naryad ochilgan." if has_wo else " Naryad hali ochilmagan."),
                data={"plan_id": plan.id})
            n += 1
        else:
            alerts.clear_alert(key)
    return n


def cost_report(start, end) -> list[dict]:
    rows = (WorkOrder.objects.filter(status="closed", closed_at__gte=start, closed_at__lt=end)
            .values("equipment__code", "equipment__name")
            .annotate(parts=Sum("parts_cost"), labor=Sum("labor_cost"), loss=Sum("energy_loss_uzs"),
                      hours=Sum("labor_hours")))
    out = []
    for r in rows:
        out.append({"equipment": r["equipment__code"], "name": r["equipment__name"],
                    "parts_cost": float(r["parts"] or 0), "labor_cost": float(r["labor"] or 0),
                    "labor_hours": round(r["hours"] or 0, 1), "energy_loss_uzs": float(r["loss"] or 0),
                    "total": float((r["parts"] or 0) + (r["labor"] or 0))})
    return sorted(out, key=lambda x: -x["total"])


def ppr_compliance(start, end) -> dict:
    planned = WorkOrder.objects.filter(kind="planned", due_at__gte=start, due_at__lt=end).exclude(status="cancelled")
    total = planned.count()
    on_time = sum(1 for wo in planned if wo.completed_at and wo.due_at and wo.completed_at <= wo.due_at)
    return {"planned": total, "on_time": on_time, "pct": round(on_time / total * 100, 1) if total else None}
