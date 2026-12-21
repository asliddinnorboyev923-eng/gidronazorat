import csv
import io
from datetime import timedelta

from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action, api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.audit import service as audit
from apps.audit.mixins import AuditedModelMixin
from apps.core.device_auth import authenticate_device, generate_key
from apps.core.permissions import ModulePermission, read_permission
from apps.core.utils import parse_dt
from apps.hr.models import Employee

from . import service
from .models import AccessEvent, AccessGrant, Credential, Device, VisitorPass, Zone, ZoneRule


class AccessBase(AuditedModelMixin, viewsets.ModelViewSet):
    permission_classes = [ModulePermission]
    rbac_module = "access"


class ZoneSerializer(serializers.ModelSerializer):
    rules = serializers.SerializerMethodField()
    required_qualification_label = serializers.CharField(source="get_required_qualification_display", read_only=True)

    class Meta:
        model = Zone
        fields = ["id", "code", "name", "is_perimeter", "hazardous", "required_qualification",
                  "required_qualification_label", "capacity", "rules"]

    def get_rules(self, obj):
        return list(obj.rules.values_list("category", flat=True))

    def validate(self, attrs):
        hazardous = attrs.get("hazardous", getattr(self.instance, "hazardous", False))
        req = attrs.get("required_qualification", getattr(self.instance, "required_qualification", ""))
        if hazardous and not req:
            raise serializers.ValidationError({"required_qualification": "Xavfli zona uchun talab qilinadigan "
                                                                         "ruxsatnoma turini tanlang."})
        return attrs


class ZoneViewSet(AccessBase):
    serializer_class = ZoneSerializer
    queryset = Zone.objects.prefetch_related("rules")
    pagination_class = None
    audit_label = "Zona"

    @action(detail=True, methods=["post"], url_path="rules")
    def set_rules(self, request, pk=None):
        from apps.hr.models import CATEGORIES

        zone = self.get_object()
        cats = request.data.get("categories")
        valid = {c for c, _ in CATEGORIES}
        if not isinstance(cats, list) or not set(cats) <= valid:
            raise ValidationError({"categories": "Noto'g'ri toifa."})
        with transaction.atomic():
            old = sorted(zone.rules.values_list("category", flat=True))
            zone.rules.all().delete()
            ZoneRule.objects.bulk_create([ZoneRule(zone=zone, category=c) for c in set(cats)])
        audit.log(action="update", module="access", summary=f"Zona ruxsatlari o'zgartirildi: {zone.name}",
                  request=request, obj=zone, changes={"old": old, "new": sorted(set(cats))})
        return Response(ZoneSerializer(zone).data)


class DeviceSerializer(serializers.ModelSerializer):
    zone_name = serializers.CharField(source="zone.name", read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    online = serializers.SerializerMethodField()

    class Meta:
        model = Device
        fields = ["id", "code", "name", "zone", "zone_name", "kind", "kind_label", "key_prefix", "active", "last_seen",
                  "online"]
        read_only_fields = ["key_prefix", "last_seen"]

    def get_online(self, obj):
        return bool(obj.last_seen and timezone.now() - obj.last_seen < timedelta(minutes=10))


class DeviceViewSet(AccessBase):
    serializer_class = DeviceSerializer
    queryset = Device.objects.select_related("zone")
    pagination_class = None
    audit_label = "Terminal"
    http_method_names = ["get", "post", "patch"]

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        raw, digest, prefix = generate_key()
        device = s.save(key_hash=digest, key_prefix=prefix)
        audit.log(action="create", module="access", summary=f"Terminal qo'shildi: {device.code}", request=request,
                  obj=device)
        return Response({**DeviceSerializer(device).data, "api_key": raw,
                         "notice": "Kalit faqat hozir ko'rsatiladi. Uni terminal sozlamasiga kiriting."},
                        status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="rotate-key")
    def rotate_key(self, request, pk=None):
        device = self.get_object()
        raw, digest, prefix = generate_key()
        device.key_hash, device.key_prefix = digest, prefix
        device.save(update_fields=["key_hash", "key_prefix"])
        audit.log(action="rotate_key", module="access", summary=f"Terminal kaliti yangilandi: {device.code}",
                  request=request, obj=device)
        return Response({"api_key": raw, "notice": "Kalit faqat hozir ko'rsatiladi."})


class GrantSerializer(serializers.ModelSerializer):
    zone_name = serializers.CharField(source="zone.name", read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    work_order_number = serializers.CharField(source="work_order.number", read_only=True, default=None)
    active = serializers.SerializerMethodField()

    class Meta:
        model = AccessGrant
        fields = ["id", "zone", "zone_name", "employee", "employee_name", "valid_from", "valid_to", "source",
                  "work_order", "work_order_number", "reason", "revoked", "active"]
        read_only_fields = ["source", "work_order", "revoked"]

    def get_active(self, obj):
        now = timezone.now()
        return not obj.revoked and obj.valid_from <= now <= obj.valid_to

    def validate(self, attrs):
        if attrs.get("valid_to") and attrs.get("valid_from") and attrs["valid_to"] <= attrs["valid_from"]:
            raise serializers.ValidationError({"valid_to": "Tugash vaqti boshlanishdan keyin bo'lishi kerak."})
        if attrs.get("valid_to") and attrs.get("valid_from") and attrs["valid_to"] - attrs["valid_from"] > timedelta(days=366):
            raise serializers.ValidationError({"valid_to": "Individual ruxsat 1 yildan oshmasligi kerak."})
        return attrs


class GrantViewSet(AccessBase):
    serializer_class = GrantSerializer
    audit_label = "Individual ruxsat"
    http_method_names = ["get", "post"]

    def get_queryset(self):
        qs = AccessGrant.objects.select_related("zone", "employee", "work_order")
        if self.request.query_params.get("active") == "true":
            now = timezone.now()
            qs = qs.filter(revoked=False, valid_from__lte=now, valid_to__gte=now)
        return qs

    def perform_create(self, serializer):
        serializer.validated_data["created_by"] = self.request.user
        super().perform_create(serializer)

    @action(detail=True, methods=["post"])
    def revoke(self, request, pk=None):
        g = self.get_object()
        g.revoked = True
        g.save(update_fields=["revoked"])
        audit.log(action="revoke", module="access", summary=f"Ruxsat bekor qilindi: {g.employee} — {g.zone}",
                  request=request, obj=g)
        return Response(GrantSerializer(g).data)


class VisitorSerializer(serializers.ModelSerializer):
    host_name = serializers.CharField(source="host.full_name", read_only=True)
    zone_names = serializers.SerializerMethodField()
    state = serializers.SerializerMethodField()

    class Meta:
        model = VisitorPass
        fields = ["id", "number", "full_name", "organization", "purpose", "is_contractor", "host", "host_name", "zones",
                  "zone_names", "valid_from", "valid_to", "revoked", "state", "created_at"]
        read_only_fields = ["number", "revoked"]

    def get_zone_names(self, obj):
        return [z.name for z in obj.zones.all()]

    def get_state(self, obj):
        now = timezone.now()
        if obj.revoked:
            return "revoked"
        if now < obj.valid_from:
            return "upcoming"
        if now > obj.valid_to:
            return "expired"
        return "active"

    def validate(self, attrs):
        vf, vt = attrs.get("valid_from"), attrs.get("valid_to")
        if vf and vt:
            if vt <= vf:
                raise serializers.ValidationError({"valid_to": "Tugash vaqti boshlanishdan keyin bo'lishi kerak."})
            limit = timedelta(days=90 if attrs.get("is_contractor") else 1)
            if vt - vf > limit:
                raise serializers.ValidationError({"valid_to": "Mehmon uchun ko'pi bilan 1 kun, pudratchi uchun 90 kun."})
        zones = attrs.get("zones") or []
        if any(z.hazardous for z in zones):
            raise serializers.ValidationError({"zones": "Mehmonlarga xavfli zonaga mustaqil ruxsat berilmaydi. "
                                                        "Kuzatuvchi xodim bilan kirish tartibi qo'llanadi."})
        return attrs


def _qr_svg(data: str) -> str:
    import io

    import qrcode
    import qrcode.image.svg

    buf = io.BytesIO()
    qrcode.make(data, image_factory=qrcode.image.svg.SvgPathImage, box_size=8).save(buf)
    return buf.getvalue().decode()


class VisitorViewSet(AccessBase):
    serializer_class = VisitorSerializer
    audit_label = "Mehmon ruxsatnomasi"
    http_method_names = ["get", "post"]

    def get_queryset(self):
        qs = VisitorPass.objects.select_related("host").prefetch_related("zones")
        if self.request.query_params.get("state") == "active":
            now = timezone.now()
            qs = qs.filter(revoked=False, valid_from__lte=now, valid_to__gte=now)
        return qs

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            perimeter = Zone.objects.filter(is_perimeter=True)
            visitor = s.save(number=service.next_pass_number(), created_by=request.user)
            visitor.zones.add(*perimeter)
            token = service.issue_visitor_qr(visitor)
        audit.log(action="create", module="access", summary=f"Mehmon ruxsatnomasi: {visitor.number} {visitor.full_name}",
                  request=request, obj=visitor)
        return Response({**VisitorSerializer(visitor).data, "qr_token": token, "qr_svg": _qr_svg(token),
                         "notice": "QR kod faqat hozir ko'rsatiladi. Uni chop eting yoki mehmonga yuboring."},
                        status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def revoke(self, request, pk=None):
        v = self.get_object()
        v.revoked = True
        v.save(update_fields=["revoked"])
        Credential.objects.filter(visitor_pass=v).update(active=False)
        audit.log(action="revoke", module="access", summary=f"Ruxsatnoma bekor qilindi: {v.number}", request=request, obj=v)
        return Response(VisitorSerializer(v).data)


class CredentialSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True, default=None)
    identifier = serializers.CharField(write_only=True, min_length=4, max_length=64)

    class Meta:
        model = Credential
        fields = ["id", "kind", "identifier", "hint", "employee", "employee_name", "active", "issued_at"]
        read_only_fields = ["hint", "active"]

    def validate(self, attrs):
        if not attrs.get("employee"):
            raise serializers.ValidationError({"employee": "Xodimni tanlang."})
        h = service.credential_hash(attrs["kind"], attrs["identifier"])
        if Credential.objects.filter(identifier_hash=h).exists():
            raise serializers.ValidationError({"identifier": "Bu identifikator allaqachon biriktirilgan."})
        attrs["identifier_hash"] = h
        attrs["hint"] = attrs.pop("identifier").strip()[-4:]
        return attrs


class CredentialViewSet(AccessBase):
    serializer_class = CredentialSerializer
    audit_label = "Kirish vositasi"
    http_method_names = ["get", "post"]

    def get_queryset(self):
        qs = Credential.objects.filter(employee__isnull=False).select_related("employee")
        if self.request.query_params.get("employee"):
            qs = qs.filter(employee_id=self.request.query_params["employee"])
        return qs

    @action(detail=True, methods=["post"])
    def block(self, request, pk=None):
        c = self.get_object()
        c.active = False
        c.save(update_fields=["active"])
        audit.log(action="block", module="access", summary=f"Karta bloklandi: …{c.hint} ({c.employee})",
                  request=request, obj=c)
        return Response(CredentialSerializer(c).data)


class EventSerializer(serializers.ModelSerializer):
    zone_name = serializers.CharField(source="zone.name", read_only=True)
    person = serializers.SerializerMethodField()
    device_code = serializers.CharField(source="device.code", read_only=True, default=None)

    class Meta:
        model = AccessEvent
        fields = ["id", "ts", "zone", "zone_name", "device_code", "direction", "person", "credential_hint", "granted",
                  "reason", "reason_text", "simulated"]

    def get_person(self, obj):
        if obj.employee:
            return {"type": "employee", "id": obj.employee_id, "name": obj.employee.full_name}
        if obj.visitor_pass:
            return {"type": "visitor", "id": obj.visitor_pass_id, "name": obj.visitor_pass.full_name}
        return None


class EventViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = EventSerializer
    permission_classes = [ModulePermission]
    rbac_module = "access"

    def get_queryset(self):
        qs = AccessEvent.objects.select_related("zone", "employee", "visitor_pass", "device")
        p = self.request.query_params
        if p.get("granted") in {"true", "false"}:
            qs = qs.filter(granted=p["granted"] == "true")
        if p.get("zone"):
            qs = qs.filter(zone_id=p["zone"])
        if p.get("employee"):
            qs = qs.filter(employee_id=p["employee"])
        start = parse_dt(p.get("from"))
        end = parse_dt(p.get("to"))
        if start:
            qs = qs.filter(ts__gte=start)
        if end:
            qs = qs.filter(ts__lt=end)
        return qs


@api_view(["GET"])
@permission_classes([read_permission("access")])
def on_site(request):
    people = service.on_site()
    if request.query_params.get("export") == "csv":
        buf = io.StringIO()
        w = csv.writer(buf, delimiter=";")
        w.writerow([f"Evakuatsiya ro'yxati — {timezone.localtime():%d.%m.%Y %H:%M}"])
        w.writerow(["№", "F.I.Sh.", "Turi", "Lavozim/tashkilot", "Joylashuv", "Kirgan vaqti", "Belgi"])
        for i, p in enumerate(people, 1):
            w.writerow([i, p["full_name"], "Xodim" if p["type"] == "employee" else "Mehmon", p["detail"], p["zone"],
                        timezone.localtime(p["entered_at"]).strftime("%H:%M"), ""])
        audit.log(action="export", module="access", summary="Evakuatsiya ro'yxati yuklab olindi", request=request)
        resp = HttpResponse(buf.getvalue().encode("utf-8-sig"), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="evakuatsiya.csv"'
        return resp
    by_zone: dict = {}
    for p in people:
        by_zone.setdefault(p["zone"], 0)
        by_zone[p["zone"]] += 1
    return Response({"total": len(people), "employees": sum(1 for p in people if p["type"] == "employee"),
                     "visitors": sum(1 for p in people if p["type"] == "visitor"), "by_zone": by_zone,
                     "people": people, "generated_at": timezone.now()})


@api_view(["GET"])
@permission_classes([read_permission("access")])
def access_summary(request):
    since = timezone.now() - timedelta(hours=24)
    denied = AccessEvent.objects.filter(ts__gte=since, granted=False)
    return Response({
        "denied_24h": denied.count(),
        "denied_hazardous_24h": denied.filter(zone__hazardous=True).count(),
        "events_24h": AccessEvent.objects.filter(ts__gte=since).count(),
        "visitors_active": VisitorPass.objects.filter(revoked=False, valid_from__lte=timezone.now(),
                                                      valid_to__gte=timezone.now()).count(),
        "devices_offline": sum(1 for d in Device.objects.filter(active=True)
                               if not d.last_seen or timezone.now() - d.last_seen > timedelta(minutes=10)),
    })


class DeviceThrottle(ScopedRateThrottle):
    scope = "device"


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([DeviceThrottle])
def device_check(request):
    """Terminal so'rovi: {"kind": "card", "identifier": "...", "direction": "in"} → ruxsat/rad.

    Qurilma kaliti bilan autentifikatsiya. Javob tezkor bo'lishi kerak (turniket ochiladi/ochilmaydi).
    """
    device = authenticate_device(request, Device)
    data = request.data if isinstance(request.data, dict) else {}
    kind = data.get("kind")
    identifier = str(data.get("identifier", ""))[:64]
    direction = data.get("direction", "in")
    if kind not in {"card", "qr", "face"} or len(identifier) < 4 or direction not in {"in", "out"}:
        return Response({"detail": "So'rov noto'g'ri."}, status=status.HTTP_400_BAD_REQUEST)
    cred = Credential.objects.select_related("employee", "visitor_pass").filter(
        identifier_hash=service.credential_hash(kind, identifier)).first()
    event, decision = service.register_attempt(device=device, zone=device.zone, direction=direction, credential=cred,
                                               hint=identifier[-4:])
    return Response({"granted": decision.granted, "reason": decision.reason, "text": decision.text, "event": event.id})
