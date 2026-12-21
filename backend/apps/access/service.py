"""SKUD qaror mexanizmi va hududdagi odamlar ro'yxati."""
from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.alerts import service as alerts
from apps.core.crypto import sha256_hex

from .models import AccessEvent, AccessGrant, Credential, Device, VisitorPass, Zone, ZoneRule


@dataclass
class Decision:
    granted: bool
    reason: str
    text: str


def credential_hash(kind: str, identifier: str) -> str:
    return sha256_hex(f"{kind}:{identifier.strip().upper()}")


def decide(*, zone: Zone, direction: str, employee=None, visitor: VisitorPass | None = None, at=None) -> Decision:
    at = at or timezone.now()
    if direction == "out":
        # Chiqish har doim ochiq (evakuatsiya xavfsizligi), lekin qayd etiladi.
        return Decision(True, "exit", "Chiqish")
    if employee is not None:
        if employee.status != "active":
            return Decision(False, "inactive", "Xodim faol emas (ta'til yoki ishdan bo'shagan)")
        if zone.hazardous and zone.required_qualification:
            if not employee.valid_qualification(zone.required_qualification, timezone.localtime(at).date()):
                return Decision(False, "qualification", "Attestatsiya/ruxsatnoma muddati o'tgan yoki mavjud emas")
        if zone.is_perimeter:
            return Decision(True, "employee", "Xodim")
        if ZoneRule.objects.filter(zone=zone, category=employee.category).exists():
            return Decision(True, "rule", "Lavozim bo'yicha ruxsat")
        grant = AccessGrant.objects.filter(zone=zone, employee=employee, revoked=False, valid_from__lte=at,
                                           valid_to__gte=at).first()
        if grant:
            return Decision(True, "grant", grant.reason[:200])
        return Decision(False, "no_permission", "Ushbu zonaga ruxsat yo'q")
    if visitor is not None:
        if visitor.revoked:
            return Decision(False, "revoked", "Ruxsatnoma bekor qilingan")
        if not (visitor.valid_from <= at <= visitor.valid_to):
            return Decision(False, "expired", "Ruxsatnoma muddati tashqarisida")
        if not visitor.zones.filter(pk=zone.pk).exists():
            return Decision(False, "no_permission", "Ruxsatnomada bu zona ko'rsatilmagan")
        return Decision(True, "visitor", "Mehmon ruxsatnomasi")
    return Decision(False, "unknown_credential", "Noma'lum karta/identifikator")


@transaction.atomic
def register_attempt(*, device: Device | None, zone: Zone, direction: str, credential: Credential | None,
                     hint: str = "", at=None, simulated: bool = False) -> tuple[AccessEvent, Decision]:
    at = at or timezone.now()
    employee = credential.employee if credential and credential.active else None
    visitor = credential.visitor_pass if credential and credential.active else None
    if credential is not None and not credential.active:
        decision = Decision(False, "credential_blocked", "Karta bloklangan")
    else:
        decision = decide(zone=zone, direction=direction, employee=employee, visitor=visitor, at=at)
    event = AccessEvent.objects.create(ts=at, device=device, zone=zone, direction=direction, employee=employee,
                                       visitor_pass=visitor, credential_hint=(credential.hint if credential else hint)[:8],
                                       granted=decision.granted, reason=decision.reason,
                                       reason_text=decision.text, simulated=simulated)
    if not decision.granted:
        who = employee.full_name if employee else (visitor.full_name if visitor else f"karta …{hint[-4:]}")
        bucket = int(at.timestamp() // 600)  # 10 daqiqa ichidagi takroriy urinishlar bitta ogohlantirish
        alerts.raise_alert(
            module="access", category="unauthorized_entry",
            severity="critical" if zone.hazardous else "warning",
            dedup_key=f"access:deny:{credential.id if credential else hint}:{zone.id}:{bucket}",
            title=f"Ruxsatsiz kirish urinishi: {zone.name}",
            message=f"{who} — {decision.text}. Vaqt: {timezone.localtime(at):%d.%m.%Y %H:%M:%S}.",
            data={"event_id": event.id, "zone_id": zone.id}, simulated=simulated,
        )
    return event, decision


def on_site(at=None) -> list[dict]:
    """Hozir hududda kim bor: har bir shaxsning oxirgi ruxsat etilgan hodisasi bo'yicha."""
    at = at or timezone.now()
    since = at - timedelta(hours=36)
    events = (AccessEvent.objects.filter(ts__gte=since, ts__lte=at, granted=True)
              .select_related("zone", "employee", "visitor_pass", "employee__department").order_by("ts"))
    last_perimeter: dict = {}
    last_zone: dict = {}
    for e in events:
        key = ("e", e.employee_id) if e.employee_id else ("v", e.visitor_pass_id)
        if key[1] is None:
            continue
        if e.zone.is_perimeter:
            last_perimeter[key] = e
            if e.direction == "out":
                last_zone.pop(key, None)
        elif e.direction == "in":
            last_zone[key] = e
        elif e.direction == "out" and key in last_zone and last_zone[key].zone_id == e.zone_id:
            last_zone.pop(key, None)
    out = []
    for key, e in last_perimeter.items():
        if e.direction != "in":
            continue
        inner = last_zone.get(key)
        person = e.employee or e.visitor_pass
        out.append({
            "type": "employee" if key[0] == "e" else "visitor",
            "id": key[1],
            "full_name": person.full_name,
            "detail": (e.employee.position if e.employee else f"{e.visitor_pass.organization} · mehmon"),
            "department": e.employee.department.name if e.employee else None,
            "entered_at": e.ts,
            "zone": inner.zone.name if inner else "Hudud",
            "zone_id": inner.zone_id if inner else e.zone_id,
            "zone_hazardous": bool(inner and inner.zone.hazardous),
        })
    out.sort(key=lambda r: (r["zone"], r["full_name"]))
    return out


def next_pass_number() -> str:
    year = timezone.localtime().year
    n = VisitorPass.objects.filter(number__startswith=f"M-{year}-").count() + 1
    return f"M-{year}-{n:04d}"


def issue_visitor_qr(visitor: VisitorPass) -> str:
    """Mehmon uchun QR token yaratadi. Token faqat bir marta ko'rsatiladi, bazada xesh saqlanadi."""
    token = secrets.token_urlsafe(18)
    Credential.objects.create(kind="qr", identifier_hash=credential_hash("qr", token), hint=token[-4:],
                              visitor_pass=visitor)
    return token


def grant_for_work_order(work_order, employee, zone: Zone, until) -> AccessGrant:
    return AccessGrant.objects.create(zone=zone, employee=employee, valid_from=timezone.now(), valid_to=until,
                                      source="work_order", work_order=work_order,
                                      reason=f"Naryad {work_order.number}: {work_order.title}"[:200])


def revoke_work_order_grants(work_order) -> int:
    return AccessGrant.objects.filter(work_order=work_order, revoked=False).update(revoked=True)
