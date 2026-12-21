"""Rahbariyat dashboardi: barcha modullardan yig'ma ko'rsatkichlar (har bir bo'lim RBAC bo'yicha)."""
from datetime import timedelta

from django.conf import settings
from django.db.models import Count, F, Sum
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.core import rbac


@api_view(["GET"])
def dashboard(request):
    user = request.user
    now = timezone.localtime()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = day_start.replace(day=1)
    out: dict = {"generated_at": now, "station": settings.STATION_NAME, "simulated": settings.SIMULATION_MODE}

    if rbac.can_read(user, "scada"):
        from apps.scada import ai
        from apps.scada.models import Parameter, Unit
        from apps.scada.service import is_stale

        units = []
        for u in Unit.objects.all():
            p = Parameter.objects.filter(unit=u, code="power_mw").first()
            units.append({"id": u.id, "code": u.code, "rated_mw": u.rated_mw,
                          "state": "no_data" if is_stale(u.last_data_at) else u.state,
                          "power_mw": p.last_value if p else None})
        out["scada"] = {
            "power_mw": round(sum(x["power_mw"] or 0 for x in units if x["state"] != "no_data"), 2),
            "installed_mw": sum(x["rated_mw"] for x in units),
            "units": units,
        }
        if request.query_params.get("ai") != "false":
            out["ai"] = [{k: d[k] for k in ("unit", "risk", "probable_cause", "recommendation")}
                         for d in (ai.diagnose_unit(u) for u in Unit.objects.all())]
            fc = ai.forecast_tomorrow()
            out["forecast"] = {"date": fc["date"], "total_mwh": fc["total_mwh"], "band_mwh": fc["band_mwh"]}

    if rbac.can_read(user, "energy"):
        from apps.energy import service as energy
        from apps.energy.models import ProductionPlan

        today = energy.balance(day_start, now)
        month = energy.balance(month_start, now)
        plan_today = ProductionPlan.objects.filter(date=now.date()).values_list("plan_mwh", flat=True).first()
        plan_month = ProductionPlan.objects.filter(date__gte=month_start.date(), date__lte=now.date()).aggregate(
            v=Sum("plan_mwh"))["v"]
        elapsed = (now - day_start).total_seconds() / 86400
        out["energy"] = {
            "today_generation_mwh": today["generation_mwh"],
            "today_export_mwh": today["export_mwh"],
            "today_plan_mwh": plan_today,
            "today_plan_to_now_mwh": round(plan_today * elapsed, 1) if plan_today else None,
            "month_generation_mwh": month["generation_mwh"],
            "month_plan_mwh": plan_month,
            "month_losses_pct": month["losses_pct"],
            "month_revenue_uzs": month["revenue_uzs"],
            "today_revenue_uzs": today["revenue_uzs"],
        }

    if rbac.can_read(user, "maintenance"):
        from apps.maintenance.models import MaintenancePlan, SparePart, WorkOrder

        open_wo = WorkOrder.objects.filter(status__in=WorkOrder.OPEN_STATUSES)
        plan_status = [p.due_info()["status"] for p in MaintenancePlan.objects.filter(active=True).select_related("equipment")]
        loss = WorkOrder.objects.filter(closed_at__gte=month_start).aggregate(mwh=Sum("energy_loss_mwh"),
                                                                              uzs=Sum("energy_loss_uzs"))
        out["maintenance"] = {
            "open_work_orders": open_wo.count(),
            "emergency_open": open_wo.filter(kind="emergency").count(),
            "overdue": open_wo.filter(due_at__lt=now).count(),
            "ppr_overdue": plan_status.count("overdue"),
            "ppr_due_soon": plan_status.count("due_soon"),
            "parts_below_min": SparePart.objects.filter(quantity__lte=F("min_quantity")).count(),
            "month_downtime_loss_mwh": round(loss["mwh"] or 0, 2),
            "month_downtime_loss_uzs": round(loss["uzs"] or 0),
        }

    if rbac.can_read(user, "access"):
        from apps.access.models import AccessEvent
        from apps.access.service import on_site

        people = on_site()
        out["access"] = {
            "on_site": len(people),
            "visitors_on_site": sum(1 for p in people if p["type"] == "visitor"),
            "in_hazardous_zones": sum(1 for p in people if p["zone_hazardous"]),
            "denied_24h": AccessEvent.objects.filter(ts__gte=now - timedelta(hours=24), granted=False).count(),
        }

    if rbac.can_read(user, "hr"):
        from apps.hr.models import Employee, Qualification
        from apps.hr.service import on_shift

        out["hr"] = {
            "employees_active": Employee.objects.filter(status="active").count(),
            "on_shift_now": on_shift(now).count(),
            "qualifications_expiring_30d": Qualification.objects.filter(
                expires_on__gte=now.date(), expires_on__lte=now.date() + timedelta(days=30),
                employee__status="active").count(),
        }

    from apps.alerts.models import Alert

    modules = [m for m in rbac.readable_modules(user) if m in {"scada", "energy", "maintenance", "hr", "access"}]
    unacked = Alert.objects.filter(module__in=modules, acknowledged=False)
    out["alerts"] = {
        "unacknowledged": unacked.count(),
        "critical": unacked.filter(severity="critical").count(),
        "by_module": {r["module"]: r["n"] for r in unacked.values("module").annotate(n=Count("id"))},
        "latest": list(unacked.order_by("-created_at").values("id", "module", "severity", "title", "created_at")[:6]),
    }
    return Response(out)
