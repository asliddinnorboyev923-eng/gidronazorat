from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.audit import service as audit
from apps.scada.models import Unit

from .models import Fault


def _guard(request):
    if not settings.SIMULATION_MODE:
        return Response({"detail": "Simulyatsiya rejimi o'chirilgan."}, status=status.HTTP_404_NOT_FOUND)
    if request.user.role != "admin":
        return Response({"detail": "Faqat administrator."}, status=status.HTTP_403_FORBIDDEN)
    return None


@api_view(["GET", "POST"])
def faults(request):
    """Demo: nosozlik simulyatsiyasini boshlash (5-bo'lim ssenariysini ko'rsatish uchun)."""
    denied = _guard(request)
    if denied:
        return denied
    if request.method == "GET":
        return Response([{"id": f.id, "unit": f.unit.code, "kind": f.kind, "kind_label": f.get_kind_display(),
                          "started_at": f.started_at, "active": f.active}
                         for f in Fault.objects.select_related("unit")[:20]])
    unit = Unit.objects.filter(pk=request.data.get("unit") or 0).first()
    kind = request.data.get("kind")
    if unit is None or kind not in dict(Fault.KINDS):
        return Response({"detail": "Agregat yoki nosozlik turi noto'g'ri."}, status=status.HTTP_400_BAD_REQUEST)
    if Fault.objects.filter(unit=unit, active=True).exists():
        return Response({"detail": "Bu agregatda simulyatsiya allaqachon faol."}, status=status.HTTP_409_CONFLICT)
    f = Fault.objects.create(unit=unit, kind=kind, started_at=timezone.now(), created_by=request.user)
    audit.log(action="simulate_fault", module="scada", summary=f"DEMO: {unit.code} — {f.get_kind_display()} simulyatsiyasi",
              request=request, obj=f)
    return Response({"id": f.id}, status=status.HTTP_201_CREATED)


@api_view(["POST"])
def stop_fault(request, fault_id: int):
    denied = _guard(request)
    if denied:
        return denied
    n = Fault.objects.filter(pk=fault_id, active=True).update(active=False)
    audit.log(action="simulate_stop", module="scada", summary=f"DEMO: simulyatsiya #{fault_id} to'xtatildi",
              request=request)
    return Response({"stopped": n})
