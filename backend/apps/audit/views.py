from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.core.permissions import read_permission

from . import service
from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = ["id", "ts", "username", "action", "module", "object_type", "object_id", "summary", "changes", "ip", "hash"]


class AuditLogViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = AuditLogSerializer
    permission_classes = [read_permission("audit")]

    def get_queryset(self):
        qs = AuditLog.objects.all()
        p = self.request.query_params
        if p.get("module"):
            qs = qs.filter(module=p["module"])
        if p.get("action"):
            qs = qs.filter(action=p["action"])
        if p.get("user"):
            qs = qs.filter(username__icontains=p["user"][:150])
        if p.get("q"):
            qs = qs.filter(summary__icontains=p["q"][:100])
        return qs

    @action(detail=False, methods=["get"])
    def verify(self, request):
        result = service.verify_chain()
        service.log(action="verify", module="audit", summary="Audit zanjiri yaxlitligi tekshirildi", request=request,
                    changes=result)
        return Response(result)
