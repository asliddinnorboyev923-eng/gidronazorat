import csv
import io
from datetime import timedelta

from django.http import HttpResponse
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response

from apps.audit import service as audit
from apps.audit.mixins import AuditedModelMixin
from apps.core.permissions import ModulePermission, module_permission, read_permission
from apps.core.utils import parse_dt

from . import gateway, service
from .models import DispatchExport, Meter, MeterReading, ProductionPlan


def _period(request, default_days=1):
    now = timezone.localtime()
    end = parse_dt(request.query_params.get("to"), now)
    start = parse_dt(request.query_params.get("from"), now.replace(hour=0, minute=0, second=0, microsecond=0)
                     - timedelta(days=default_days - 1))
    if start >= end:
        raise serializers.ValidationError("Davr noto'g'ri: boshlanish tugashdan oldin bo'lishi kerak.")
    if end - start > timedelta(days=366 * 3):
        raise serializers.ValidationError("Davr 3 yildan oshmasligi kerak.")
    return start, end


class MeterSerializer(serializers.ModelSerializer):
    unit_code = serializers.CharField(source="unit.code", read_only=True, default=None)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    online = serializers.SerializerMethodField()
    missing_24h = serializers.SerializerMethodField()

    class Meta:
        model = Meter
        fields = ["id", "code", "name", "kind", "kind_label", "unit", "unit_code", "serial", "model_name",
                  "accuracy_class", "certified", "verification_due", "interval_min", "last_reading_at", "online",
                  "missing_24h", "is_simulated"]

    def get_online(self, obj):
        return bool(obj.last_reading_at and timezone.now() - obj.last_reading_at <= timedelta(hours=1))

    def get_missing_24h(self, obj):
        now = timezone.now()
        return len(service.gaps(obj, now - timedelta(hours=24), service.align(now) - service.INTERVAL))


class MeterViewSet(AuditedModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin,
                   viewsets.GenericViewSet):
    serializer_class = MeterSerializer
    permission_classes = [ModulePermission]
    rbac_module = "energy"
    audit_label = "Hisoblagich"
    queryset = Meter.objects.select_related("unit")
    http_method_names = ["get", "patch", "post"]

    @action(detail=True, methods=["get"])
    def gaps(self, request, pk=None):
        meter = self.get_object()
        start, end = _period(request, default_days=7)
        end = min(end, service.align(timezone.now()) - service.INTERVAL)
        return Response({"meter": meter.code, "ranges": service.gap_ranges(meter, start, end)})

    @action(detail=True, methods=["post"])
    def backfill(self, request, pk=None):
        meter = self.get_object()
        start = parse_dt(request.data.get("from"))
        end = parse_dt(request.data.get("to"))
        if not start or not end or start >= end or end - start > timedelta(days=31):
            return Response({"detail": "Davr noto'g'ri (ko'pi bilan 31 kun)."}, status=status.HTTP_400_BAD_REQUEST)
        end = min(end, service.align(timezone.now()))
        try:
            n = service.backfill(meter, start, end)
        except gateway.GatewayNotConfigured as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        audit.log(action="backfill", module="energy", summary=f"{meter.code}: {n} ta interval qayta yuklandi",
                  request=request, obj=meter, changes={"from": start.isoformat(), "to": end.isoformat(), "loaded": n})
        return Response({"loaded": n, "remaining": len(service.gaps(meter, start, end))})

    @action(detail=True, methods=["get"])
    def readings(self, request, pk=None):
        meter = self.get_object()
        start, end = _period(request)
        rows = MeterReading.objects.filter(meter=meter, period_start__gte=start, period_start__lt=end).order_by("period_start")
        return Response([{"id": r.id, "period_start": r.period_start, "active_kwh": r.active_kwh,
                          "reactive_kvarh": r.reactive_kvarh, "source": r.source} for r in rows[:2000]])


class CorrectionSerializer(serializers.Serializer):
    active_kwh = serializers.FloatField(min_value=0, max_value=10_000_000)
    reason = serializers.CharField(min_length=10, max_length=300)


@api_view(["POST"])
@permission_classes([module_permission("energy")])
def correct_reading(request, reading_id: int):
    reading = MeterReading.objects.select_related("meter").filter(pk=reading_id).first()
    if reading is None:
        return Response({"detail": "Yozuv topilmadi."}, status=status.HTTP_404_NOT_FOUND)
    s = CorrectionSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    corr = service.correct(reading, s.validated_data["active_kwh"], s.validated_data["reason"], request.user)
    audit.log(action="correct", module="energy",
              summary=f"{reading.meter.code} {timezone.localtime(reading.period_start):%d.%m %H:%M} tuzatildi",
              request=request, obj=reading,
              changes={"old_kwh": corr.old_kwh, "new_kwh": corr.new_kwh, "reason": corr.reason})
    return Response({"ok": True})


@api_view(["GET"])
@permission_classes([read_permission("energy")])
def balance(request):
    start, end = _period(request)
    return Response(service.balance(start, end))


@api_view(["GET"])
@permission_classes([read_permission("energy")])
def report(request):
    granularity = request.query_params.get("granularity", "day")
    if granularity not in service.TRUNC:
        return Response({"detail": "granularity: hour, day, month yoki year."}, status=status.HTTP_400_BAD_REQUEST)
    defaults = {"hour": 1, "day": 30, "month": 365, "year": 365 * 3}
    start, end = _period(request, default_days=defaults[granularity])
    rows = service.report(granularity, start, end)
    if request.query_params.get("export") == "csv":
        buf = io.StringIO()
        w = csv.writer(buf, delimiter=";")
        w.writerow(["Davr", "Ishlab chiqarish, MVt·soat", "O'z ehtiyoji", "Uzatilgan", "Yo'qotish", "Reja",
                    "Og'ish, %"])
        fmt = {"hour": "%d.%m.%Y %H:00", "day": "%d.%m.%Y", "month": "%m.%Y", "year": "%Y"}[granularity]
        for r in rows:
            w.writerow([timezone.localtime(r["period"]).strftime(fmt), r["generation_mwh"], r["aux_mwh"],
                        r["export_mwh"], r["losses_mwh"], r["plan_mwh"] if r["plan_mwh"] is not None else "",
                        r["deviation_pct"] if r["deviation_pct"] is not None else ""])
        audit.log(action="export", module="energy", summary=f"Energiya hisoboti ({granularity}) eksport qilindi",
                  request=request)
        resp = HttpResponse(buf.getvalue().encode("utf-8-sig"), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="askuye-{granularity}.csv"'
        return resp
    return Response({"granularity": granularity, "from": start, "to": end, "rows": rows})


@api_view(["GET"])
@permission_classes([read_permission("energy")])
def scada_check(request):
    start, end = _period(request)
    return Response(service.scada_meter_check(start, end, raise_alerts=False))


class PlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductionPlan
        fields = ["id", "date", "plan_mwh", "note"]
        extra_kwargs = {"plan_mwh": {"min_value": 0, "max_value": 100000}}


class PlanViewSet(AuditedModelMixin, viewsets.ModelViewSet):
    serializer_class = PlanSerializer
    permission_classes = [ModulePermission]
    rbac_module = "energy"
    audit_label = "Ishlab chiqarish rejasi"
    pagination_class = None

    def get_queryset(self):
        qs = ProductionPlan.objects.all()
        month = self.request.query_params.get("month")  # YYYY-MM
        if month and len(month) == 7:
            try:
                y, m = int(month[:4]), int(month[5:])
                qs = qs.filter(date__year=y, date__month=m)
            except ValueError:
                pass
        return qs


class ExportSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default=None)

    class Meta:
        model = DispatchExport
        fields = ["id", "created_at", "created_by_name", "period_start", "period_end", "status", "detail", "checksum",
                  "rows", "sent_at"]


class ExportViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = ExportSerializer
    permission_classes = [ModulePermission]
    rbac_module = "energy"
    queryset = DispatchExport.objects.select_related("created_by")
    rbac_read_actions = ("download",)

    def create(self, request):
        start = parse_dt(request.data.get("from"))
        end = parse_dt(request.data.get("to"))
        if not start or not end or start >= end or end - start > timedelta(days=31):
            return Response({"detail": "Davr noto'g'ri (ko'pi bilan 31 kun)."}, status=status.HTTP_400_BAD_REQUEST)
        exp = service.build_export(start, end, request.user)
        audit.log(action="dispatch_export", module="energy",
                  summary=f"Dispetcherlik paketi: {exp.rows} qator, holat — {exp.get_status_display()}",
                  request=request, obj=exp, changes={"checksum": exp.checksum})
        return Response(ExportSerializer(exp).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"])
    def download(self, request, pk=None):
        exp = self.get_object()
        audit.log(action="download", module="energy", summary=f"Dispetcherlik paketi yuklab olindi #{exp.id}",
                  request=request, obj=exp)
        resp = HttpResponse(exp.content.encode(), content_type="text/plain; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="askuye-{exp.id}.txt"'
        return resp
