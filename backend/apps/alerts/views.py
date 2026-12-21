from django.db.models import Avg, Count, F, Q
from django.utils import timezone
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.audit import service as audit
from apps.audit.mixins import AuditedModelMixin
from apps.core import rbac
from apps.core.permissions import ModulePermission

from . import service
from .models import Alert, NotificationDelivery, NotificationRecipient


class DeliverySerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationDelivery
        fields = ["channel", "recipient_name", "address_masked", "status", "detail", "created_at"]


class AlertSerializer(serializers.ModelSerializer):
    ack_by_name = serializers.CharField(source="ack_by.full_name", read_only=True, default=None)
    deliveries = DeliverySerializer(many=True, read_only=True)
    response_seconds = serializers.IntegerField(read_only=True)
    can_ack = serializers.SerializerMethodField()

    class Meta:
        model = Alert
        fields = ["id", "created_at", "last_seen_at", "module", "category", "severity", "title", "message",
                  "status", "cleared_at", "occurrences", "acknowledged", "ack_by_name", "ack_at", "ack_comment",
                  "data", "simulated", "deliveries", "response_seconds", "can_ack"]

    def get_can_ack(self, obj):
        return rbac.can_write(self.context["request"].user, obj.module) and not obj.acknowledged


class AlertViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = AlertSerializer

    def get_queryset(self):
        modules = [m for m in rbac.readable_modules(self.request.user) if m in {"scada", "energy", "maintenance", "hr", "access"}]
        qs = Alert.objects.filter(module__in=modules).select_related("ack_by").prefetch_related("deliveries")
        p = self.request.query_params
        if p.get("module"):
            qs = qs.filter(module=p["module"])
        if p.get("severity"):
            qs = qs.filter(severity=p["severity"])
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        if p.get("acknowledged") in {"true", "false"}:
            qs = qs.filter(acknowledged=p["acknowledged"] == "true")
        if p.get("open") == "true":  # tasdiqlanmagan yoki hali faol
            qs = qs.filter(Q(acknowledged=False) | Q(status="active"))
        if p.get("q"):
            qs = qs.filter(title__icontains=p["q"][:100])
        return qs

    @action(detail=True, methods=["post"])
    def acknowledge(self, request, pk=None):
        alert = self.get_object()
        if not rbac.can_write(request.user, alert.module):
            raise PermissionDenied("Bu modul ogohlantirishini tasdiqlash huquqingiz yo'q.")
        comment = str(request.data.get("comment", ""))[:300]
        service.acknowledge(alert, request.user, comment)
        audit.log(action="acknowledge", module=alert.module, summary=f"Kvitirovka: {alert.title}", request=request,
                  obj=alert, changes={"comment": comment})
        return Response(self.get_serializer(alert).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        qs = self.get_queryset()
        unacked = qs.filter(acknowledged=False)
        by_module = {row["module"]: row["n"] for row in unacked.values("module").annotate(n=Count("id"))}
        latest_critical = unacked.filter(severity="critical").order_by("-created_at").values("id", "title", "created_at").first()
        since = timezone.now() - timezone.timedelta(days=30)
        avg_resp = (qs.filter(acknowledged=True, created_at__gte=since, severity="critical")
                    .aggregate(v=Avg(F("ack_at") - F("created_at")))["v"])
        return Response({
            "unacknowledged": unacked.count(),
            "critical": unacked.filter(severity="critical").count(),
            "warning": unacked.filter(severity="warning").count(),
            "active": qs.filter(status="active").count(),
            "by_module": by_module,
            "latest_critical": latest_critical,
            "avg_response_seconds_30d": int(avg_resp.total_seconds()) if avg_resp else None,
        })


class RecipientSerializer(serializers.ModelSerializer):
    masked_address = serializers.CharField(read_only=True)
    address = serializers.CharField(write_only=True, max_length=64)

    class Meta:
        model = NotificationRecipient
        fields = ["id", "name", "channel", "address", "masked_address", "modules", "min_severity", "active"]

    def validate_modules(self, value):
        allowed = {"scada", "energy", "maintenance", "hr", "access"}
        if not isinstance(value, list) or not set(value) <= allowed:
            raise serializers.ValidationError("Noto'g'ri modul ro'yxati.")
        return value

    def validate(self, attrs):
        import re

        addr = attrs.get("address")
        channel = attrs.get("channel", getattr(self.instance, "channel", None))
        if addr is not None:
            if channel == "sms" and not re.fullmatch(r"\+?\d{9,15}", addr):
                raise serializers.ValidationError({"address": "Telefon raqami noto'g'ri formatda."})
            if channel == "telegram" and not re.fullmatch(r"-?\d{5,20}", addr):
                raise serializers.ValidationError({"address": "Telegram chat ID raqam bo'lishi kerak."})
        return attrs


class RecipientViewSet(AuditedModelMixin, viewsets.ModelViewSet):
    """Telegram/SMS qabul qiluvchilar — faqat administrator boshqaradi."""

    serializer_class = RecipientSerializer
    permission_classes = [ModulePermission]
    rbac_module = "users"
    audit_label = "Xabar oluvchi"
    queryset = NotificationRecipient.objects.all()
