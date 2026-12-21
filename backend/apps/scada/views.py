import csv
import io
from datetime import datetime, time, timedelta

from django.conf import settings
from django.db.models import Count
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action, api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.alerts.models import Alert
from apps.audit import service as audit
from apps.core.device_auth import authenticate_device
from apps.core.permissions import ModulePermission, read_permission
from apps.core.utils import parse_dt

from . import ai, service
from .models import GatewayClient, Parameter, Unit, UnitStateChange


class ParameterSerializer(serializers.ModelSerializer):
    unit_code = serializers.CharField(source="unit.code", read_only=True, default="GES")

    class Meta:
        model = Parameter
        fields = ["id", "unit", "unit_code", "code", "name", "uom", "category", "decimals", "alarm_low", "warn_low",
                  "warn_high", "alarm_high", "last_value", "last_ts", "last_state", "source_address"]
        read_only_fields = ["unit", "code", "name", "uom", "category", "decimals", "last_value", "last_ts",
                            "last_state", "source_address"]

    def validate(self, attrs):
        get = lambda k: attrs.get(k, getattr(self.instance, k, None))  # noqa: E731
        seq = [get("alarm_low"), get("warn_low"), get("warn_high"), get("alarm_high")]
        present = [v for v in seq if v is not None]
        if present != sorted(present):
            raise serializers.ValidationError(
                "Chegaralar tartibi: avariya quyi ≤ ogohl. quyi < ogohl. yuqori ≤ avariya yuqori bo'lishi kerak.")
        return attrs


class ParameterViewSet(mixins.ListModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Parametrlar va ularning ogohlantirish chegaralari (o'zgartirish audit qilinadi)."""

    serializer_class = ParameterSerializer
    permission_classes = [ModulePermission]
    rbac_module = "scada"
    http_method_names = ["get", "patch"]

    def get_queryset(self):
        qs = Parameter.objects.select_related("unit")
        unit = self.request.query_params.get("unit")
        if unit == "station":
            qs = qs.filter(unit__isnull=True)
        elif unit:
            qs = qs.filter(unit_id=unit)
        return qs

    def perform_update(self, serializer):
        changes = audit.diff(serializer.instance, serializer.validated_data)
        p = serializer.save()
        audit.log(action="update", module="scada", summary=f"Chegaralar o'zgartirildi: {p}", request=self.request,
                  obj=p, changes=changes)


def _unit_payload(unit: Unit, params: list[Parameter]) -> dict:
    vals = {p.code: p for p in params}

    def v(code):
        p = vals.get(code)
        return None if p is None else {"value": p.last_value, "state": p.last_state, "uom": p.uom,
                                        "decimals": p.decimals, "name": p.name, "id": p.id}

    return {
        "id": unit.id, "code": unit.code, "name": unit.name, "rated_mw": unit.rated_mw,
        "state": "no_data" if service.is_stale(unit.last_data_at) else unit.state,
        "state_since": unit.state_since, "last_data_at": unit.last_data_at,
        "operating_hours": round(unit.operating_hours, 1),
        "load_pct": round((vals["power_mw"].last_value or 0) / unit.rated_mw * 100, 1) if "power_mw" in vals and unit.rated_mw else None,
        "values": {code: v(code) for code in vals},
    }


@api_view(["GET"])
@permission_classes([read_permission("scada")])
def overview(request):
    units = list(Unit.objects.all())
    params = list(Parameter.objects.select_related("unit").all())
    by_unit: dict = {}
    for p in params:
        by_unit.setdefault(p.unit_id, []).append(p)
    station = {p.code: {"value": p.last_value, "state": p.last_state, "uom": p.uom, "name": p.name,
                        "decimals": p.decimals, "id": p.id} for p in by_unit.get(None, [])}
    unit_data = [_unit_payload(u, by_unit.get(u.id, [])) for u in units]
    total_power = sum((u["values"].get("power_mw") or {}).get("value") or 0 for u in unit_data if u["state"] != "no_data")
    alarms = Alert.objects.filter(module="scada", acknowledged=False).values("severity").annotate(n=Count("id"))
    last = max((u.last_data_at for u in units if u.last_data_at), default=None)
    return Response({
        "station": settings.STATION_NAME,
        "mode": "monitoring_only",
        "simulated": settings.SIMULATION_MODE,
        "last_update": last,
        "stale": service.is_stale(last),
        "total_power_mw": round(total_power, 2),
        "installed_mw": sum(u.rated_mw for u in units),
        "units": unit_data,
        "hydro": station,
        "unacked_alarms": {row["severity"]: row["n"] for row in alarms},
    })


@api_view(["GET"])
@permission_classes([read_permission("scada")])
def trends(request):
    try:
        param = Parameter.objects.select_related("unit").get(pk=int(request.query_params.get("parameter", "0")))
    except (Parameter.DoesNotExist, ValueError):
        return Response({"detail": "Parametr topilmadi."}, status=status.HTTP_404_NOT_FOUND)
    end = parse_dt(request.query_params.get("to"), timezone.now())
    start = parse_dt(request.query_params.get("from"), end - timedelta(hours=24))
    if start >= end or end - start > timedelta(days=366 * 5):
        return Response({"detail": "Davr noto'g'ri."}, status=status.HTTP_400_BAD_REQUEST)
    try:
        points = int(request.query_params.get("points", "300"))
    except ValueError:
        points = 300
    return Response({"parameter": ParameterSerializer(param).data, "from": start, "to": end,
                     "points": service.series(param, start, end, points)})


@api_view(["GET"])
@permission_classes([read_permission("scada")])
def diagnosis(request, unit_id: int):
    unit = Unit.objects.filter(pk=unit_id).first()
    if unit is None:
        return Response({"detail": "Agregat topilmadi."}, status=status.HTTP_404_NOT_FOUND)
    return Response(ai.diagnose_unit(unit))


@api_view(["GET"])
@permission_classes([read_permission("scada")])
def forecast(request):
    return Response(ai.forecast_tomorrow())


def shift_bounds(day, shift: str):
    tz = timezone.get_current_timezone()
    if shift == "night":
        start = datetime.combine(day, time(20, 0), tz)
        return start, start + timedelta(hours=12)
    start = datetime.combine(day, time(8, 0), tz)
    return start, start + timedelta(hours=12)


def build_shift_report(day, shift: str) -> dict:
    start, end = shift_bounds(day, shift)
    end_eff = min(end, timezone.now())
    units = []
    for u in Unit.objects.all():
        changes = UnitStateChange.objects.filter(unit=u, ts__gte=start, ts__lt=end).count()
        units.append({
            "unit": u.code,
            "generation_mwh": round(service.energy_from_power(u, start, end_eff), 2) if end_eff > start else 0,
            "avg_power_mw": round(service.average_power(u, start, end_eff), 2) if end_eff > start else 0,
            "state_changes": changes,
        })
    alerts = Alert.objects.filter(module="scada", created_at__gte=start, created_at__lt=end).select_related("ack_by")
    alert_rows = [{
        "time": a.created_at, "severity": a.severity, "title": a.title,
        "acknowledged_by": a.ack_by.full_name if a.ack_by else None, "ack_at": a.ack_at,
        "response_seconds": a.response_seconds, "comment": a.ack_comment,
    } for a in alerts.order_by("created_at")]
    resp = [r["response_seconds"] for r in alert_rows if r["response_seconds"] is not None]
    return {
        "date": day.isoformat(), "shift": shift, "from": start, "to": end,
        "units": units,
        "total_generation_mwh": round(sum(u["generation_mwh"] for u in units), 2),
        "alarms": alert_rows,
        "alarms_total": len(alert_rows),
        "alarms_critical": sum(1 for r in alert_rows if r["severity"] == "critical"),
        "unacknowledged": sum(1 for r in alert_rows if r["acknowledged_by"] is None),
        "avg_response_seconds": int(sum(resp) / len(resp)) if resp else None,
    }


@api_view(["GET"])
@permission_classes([read_permission("scada")])
def shift_report(request):
    now = timezone.localtime()
    default_shift = "day" if 8 <= now.hour < 20 else "night"
    default_day = now.date() if now.hour >= 8 else (now - timedelta(days=1)).date()
    d = parse_dt(request.query_params.get("date"))
    day = timezone.localtime(d).date() if d else default_day
    shift = request.query_params.get("shift", default_shift)
    if shift not in {"day", "night"}:
        shift = "day"
    report = build_shift_report(day, shift)
    if request.query_params.get("export") == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["Smena hisoboti", report["date"], "kunduzgi" if shift == "day" else "tungi"])
        w.writerow([])
        w.writerow(["Agregat", "Ishlab chiqarish, MVt·soat", "O'rtacha quvvat, MVt", "Holat o'zgarishlari"])
        for u in report["units"]:
            w.writerow([u["unit"], u["generation_mwh"], u["avg_power_mw"], u["state_changes"]])
        w.writerow(["Jami", report["total_generation_mwh"]])
        w.writerow([])
        w.writerow(["Vaqt", "Daraja", "Signal", "Tasdiqladi", "Javob vaqti, s", "Izoh"])
        for a in report["alarms"]:
            w.writerow([timezone.localtime(a["time"]).strftime("%d.%m.%Y %H:%M:%S"), a["severity"], a["title"],
                        a["acknowledged_by"] or "", a["response_seconds"] or "", a["comment"]])
        audit.log(action="export", module="scada", summary=f"Smena hisoboti eksport qilindi: {report['date']} {shift}",
                  request=request)
        resp = HttpResponse(buf.getvalue().encode("utf-8-sig"), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="smena-{report["date"]}-{shift}.csv"'
        return resp
    return Response(report)


@api_view(["GET"])
@permission_classes([read_permission("scada")])
def availability(request):
    """Agregatlar tayyorligi: davr ichida ishlayotgan/ogohlantirish holatidagi ulush (%)."""
    end = parse_dt(request.query_params.get("to"), timezone.now())
    start = parse_dt(request.query_params.get("from"), end - timedelta(days=30))
    out = []
    for u in Unit.objects.all():
        changes = list(UnitStateChange.objects.filter(unit=u, ts__lt=end).order_by("ts").values_list("ts", "state"))
        prev_state = None
        for ts, st in changes:
            if ts <= start:
                prev_state = st
        timeline = [(start, prev_state)] + [(ts, st) for ts, st in changes if start < ts < end] + [(end, None)]
        up = down = 0.0
        for (t0, s0), (t1, _s1) in zip(timeline, timeline[1:]):
            dur = (t1 - t0).total_seconds()
            if s0 in ("running", "warning", "alarm"):
                up += dur
            elif s0 in ("stopped",):
                down += dur
        total = up + down
        out.append({"unit": u.code, "available_pct": round(up / total * 100, 2) if total else None,
                    "running_hours": round(up / 3600, 1), "stopped_hours": round(down / 3600, 1)})
    return Response({"from": start, "to": end, "units": out})


class IngestThrottle(ScopedRateThrottle):
    scope = "device"


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([IngestThrottle])
def gateway_ingest(request):
    """Shlyuzdan o'lchovlarni qabul qilish (2-qatlam → 3-qatlam).

    Tana: {"ts": ISO, "unit": "GA-1" | null, "values": {"power_mw": 31.2, ...}, "quality": "good"}
    """
    gw = authenticate_device(request, GatewayClient)
    data = request.data if isinstance(request.data, dict) else {}
    values = data.get("values")
    if not isinstance(values, dict) or not values or len(values) > 100:
        return Response({"detail": "values noto'g'ri."}, status=status.HTTP_400_BAD_REQUEST)
    ts = parse_dt(data.get("ts"), timezone.now())
    if abs((timezone.now() - ts).total_seconds()) > 7 * 24 * 3600:
        return Response({"detail": "Vaqt belgisi ruxsat etilgan oraliqdan tashqarida."}, status=400)
    unit = None
    if data.get("unit"):
        unit = Unit.objects.filter(code=str(data["unit"])[:10]).first()
        if unit is None:
            return Response({"detail": "Agregat topilmadi."}, status=status.HTTP_400_BAD_REQUEST)
    quality = data.get("quality") if data.get("quality") in {"good", "bad", "simulated"} else "good"
    n = service.ingest(ts, values, unit=unit, quality=quality)
    return Response({"accepted": n, "gateway": gw.name})
