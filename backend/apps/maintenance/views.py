from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import Count, Q
from django.http import FileResponse
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import SAFE_METHODS
from rest_framework.response import Response

from apps.audit import service as audit
from apps.audit.mixins import AuditedModelMixin
from apps.core import rbac
from apps.core.files import sha256_file, validate_upload
from apps.core.permissions import ModulePermission, read_permission
from apps.core.utils import parse_dt
from apps.hr.models import Employee

from . import service
from .models import (
    Defect, Equipment, EquipmentDocument, MaintenancePlan, SparePart, StockMovement, WorkOrder, WorkOrderEvent,
    WorkOrderPart,
)

CONTENT_TYPES = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp",
                 "pdf": "application/pdf"}


def _serve(file_field, filename: str, inline: bool = True):
    ext = file_field.name.rsplit(".", 1)[-1].lower()
    resp = FileResponse(file_field.open("rb"), content_type=CONTENT_TYPES.get(ext, "application/octet-stream"))
    resp["Content-Disposition"] = f'{"inline" if inline else "attachment"}; filename="{filename}.{ext}"'
    resp["X-Content-Type-Options"] = "nosniff"
    return resp


class ManagerWritePermission(ModulePermission):
    """O'qish — EAM o'quvchilari; yozish — faqat ta'mir xizmati rahbarlari."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if request.method in SAFE_METHODS or getattr(view, "action", None) in getattr(view, "rbac_read_actions", ()):
            return True
        return request.user.role in rbac.MAINTENANCE_MANAGERS


class EAMBase(AuditedModelMixin, viewsets.ModelViewSet):
    permission_classes = [ManagerWritePermission]
    rbac_module = "maintenance"


# --- Uskunalar reyestri -------------------------------------------------------------
class DocumentSerializer(serializers.ModelSerializer):
    uploaded_by_name = serializers.CharField(source="uploaded_by.full_name", read_only=True)

    class Meta:
        model = EquipmentDocument
        fields = ["id", "title", "uploaded_by_name", "uploaded_at", "sha256"]


class EquipmentSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    scada_unit_code = serializers.CharField(source="scada_unit.code", read_only=True, default=None)
    open_work_orders = serializers.IntegerField(read_only=True, default=0)
    open_defects = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Equipment
        fields = ["id", "code", "name", "kind", "kind_label", "location", "scada_unit", "scada_unit_code",
                  "manufacturer", "model_name", "serial", "commissioned_on", "operating_hours", "status",
                  "status_label", "notes", "open_work_orders", "open_defects"]
        read_only_fields = ["operating_hours"]


class EquipmentViewSet(EAMBase):
    serializer_class = EquipmentSerializer
    audit_label = "Uskuna"
    rbac_read_actions = ("history", "document")

    def get_queryset(self):
        qs = Equipment.objects.select_related("scada_unit").annotate(
            open_work_orders=Count("work_orders", filter=Q(work_orders__status__in=WorkOrder.OPEN_STATUSES), distinct=True),
            open_defects=Count("defects", filter=Q(defects__status__in=["open", "in_work"]), distinct=True),
        )
        p = self.request.query_params
        if p.get("q"):
            qs = qs.filter(Q(name__icontains=p["q"][:100]) | Q(code__icontains=p["q"][:100]))
        if p.get("kind"):
            qs = qs.filter(kind=p["kind"])
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        return qs

    def destroy(self, request, *args, **kwargs):
        return Response({"detail": "Uskuna o'chirilmaydi — holatini «Hisobdan chiqarilgan» qiling."},
                        status=status.HTTP_405_METHOD_NOT_ALLOWED)

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        eq = self.get_object()
        wos = eq.work_orders.select_related("assignee").order_by("-created_at")[:100]
        return Response({
            "work_orders": [{"id": w.id, "number": w.number, "title": w.title, "kind": w.kind, "status": w.status,
                             "status_label": w.get_status_display(), "created_at": w.created_at,
                             "closed_at": w.closed_at, "assignee": w.assignee.full_name if w.assignee else None,
                             "labor_hours": w.labor_hours} for w in wos],
            "defects": [{"id": d.id, "number": d.number, "title": d.title, "severity": d.severity, "status": d.status,
                         "reported_at": d.reported_at} for d in eq.defects.order_by("-reported_at")[:100]],
            "plans": [{"id": p.id, "title": p.title, **{k: v for k, v in p.due_info().items()}}
                      for p in eq.plans.filter(active=True)],
            "documents": DocumentSerializer(eq.documents.select_related("uploaded_by").order_by("-uploaded_at"), many=True).data,
        })

    @action(detail=True, methods=["post"], url_path="documents")
    def upload_document(self, request, pk=None):
        eq = self.get_object()
        f = request.FILES.get("file")
        title = str(request.data.get("title", "")).strip()[:150]
        if not title:
            raise ValidationError({"title": "Hujjat nomini kiriting."})
        validate_upload(f, kind="document")
        doc = EquipmentDocument.objects.create(equipment=eq, title=title, file=f, sha256=sha256_file(f),
                                               uploaded_by=request.user)
        audit.log(action="upload", module="maintenance", summary=f"Hujjat yuklandi: {eq.code} — {title}",
                  request=request, obj=doc, changes={"sha256": doc.sha256})
        return Response(DocumentSerializer(doc).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"], url_path=r"documents/(?P<doc_id>\d+)")
    def document(self, request, pk=None, doc_id=None):
        eq = self.get_object()
        doc = eq.documents.filter(pk=doc_id).first()
        if doc is None:
            return Response({"detail": "Hujjat topilmadi."}, status=status.HTTP_404_NOT_FOUND)
        return _serve(doc.file, f"{eq.code}-{doc.id}", inline=False)


# --- PPR ------------------------------------------------------------------------------
class PlanSerializer(serializers.ModelSerializer):
    equipment_code = serializers.CharField(source="equipment.code", read_only=True)
    equipment_name = serializers.CharField(source="equipment.name", read_only=True)
    trigger_label = serializers.CharField(source="get_trigger_display", read_only=True)
    due = serializers.SerializerMethodField()
    open_work_order = serializers.SerializerMethodField()

    class Meta:
        model = MaintenancePlan
        fields = ["id", "equipment", "equipment_code", "equipment_name", "title", "trigger", "trigger_label",
                  "interval_hours", "interval_days", "last_done_at", "last_done_hours", "required_qualification",
                  "estimated_hours", "active", "due", "open_work_order"]

    def get_due(self, obj):
        return obj.due_info()

    def get_open_work_order(self, obj):
        wo = obj.work_orders.filter(status__in=WorkOrder.OPEN_STATUSES).values("id", "number").first()
        return wo

    def validate(self, attrs):
        trigger = attrs.get("trigger", getattr(self.instance, "trigger", None))
        if trigger == "hours" and not attrs.get("interval_hours", getattr(self.instance, "interval_hours", None)):
            raise serializers.ValidationError({"interval_hours": "Ishlagan soat oralig'ini kiriting."})
        if trigger == "calendar" and not attrs.get("interval_days", getattr(self.instance, "interval_days", None)):
            raise serializers.ValidationError({"interval_days": "Kunlar oralig'ini kiriting."})
        return attrs


class PlanViewSet(EAMBase):
    serializer_class = PlanSerializer
    audit_label = "PPR rejasi"
    pagination_class = None

    def get_queryset(self):
        qs = MaintenancePlan.objects.select_related("equipment").prefetch_related("work_orders")
        if self.request.query_params.get("equipment"):
            qs = qs.filter(equipment_id=self.request.query_params["equipment"])
        return qs

    @action(detail=True, methods=["post"], url_path="create-work-order")
    def create_work_order(self, request, pk=None):
        plan = self.get_object()
        wo = service.create_from_plan(plan, request.user)
        audit.log(action="create", module="maintenance", summary=f"PPR bo'yicha naryad: {wo.number}", request=request,
                  obj=wo)
        return Response({"id": wo.id, "number": wo.number}, status=status.HTTP_201_CREATED)


# --- Ombor -----------------------------------------------------------------------------
class PartSerializer(serializers.ModelSerializer):
    reserved = serializers.SerializerMethodField()
    available = serializers.SerializerMethodField()
    below_min = serializers.SerializerMethodField()

    class Meta:
        model = SparePart
        fields = ["id", "code", "name", "uom", "quantity", "min_quantity", "unit_cost", "lead_time_days", "location",
                  "tags", "reserved", "available", "below_min"]
        read_only_fields = ["quantity"]
        extra_kwargs = {"min_quantity": {"min_value": 0}, "unit_cost": {"min_value": 0}}

    def get_reserved(self, obj):
        return obj.reserved

    def get_available(self, obj):
        return obj.available

    def get_below_min(self, obj):
        return obj.quantity <= obj.min_quantity


def _decimal(value, field: str) -> Decimal:
    try:
        d = Decimal(str(value))
    except (InvalidOperation, TypeError):
        raise ValidationError({field: "Son kiriting."})
    if not d.is_finite():
        raise ValidationError({field: "Son kiriting."})
    return d


class PartViewSet(EAMBase):
    serializer_class = PartSerializer
    audit_label = "Ehtiyot qism"
    rbac_read_actions = ("movements",)

    def get_queryset(self):
        qs = SparePart.objects.all()
        p = self.request.query_params
        if p.get("q"):
            qs = qs.filter(Q(name__icontains=p["q"][:100]) | Q(code__icontains=p["q"][:100]) | Q(tags__icontains=p["q"][:100]))
        if p.get("low") == "true":
            from django.db.models import F

            qs = qs.filter(quantity__lte=F("min_quantity"))
        return qs

    def destroy(self, request, *args, **kwargs):
        part = self.get_object()
        if part.movements.exists() or WorkOrderPart.objects.filter(part=part).exists():
            return Response({"detail": "Harakati bor qismni o'chirib bo'lmaydi."}, status=status.HTTP_409_CONFLICT)
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"])
    def receipt(self, request, pk=None):
        """Omborga kirim (yoki inventarizatsiya tuzatishi)."""
        kind = request.data.get("kind", "receipt")
        if kind not in ("receipt", "adjust"):
            raise ValidationError({"kind": "receipt yoki adjust."})
        qty = _decimal(request.data.get("quantity"), "quantity")
        note = str(request.data.get("note", "")).strip()[:200]
        if kind == "receipt" and qty <= 0:
            raise ValidationError({"quantity": "Kirim miqdori musbat bo'lishi kerak."})
        if kind == "adjust" and not note:
            raise ValidationError({"note": "Inventarizatsiya sababini kiriting."})
        with transaction.atomic():
            part = SparePart.objects.select_for_update().get(pk=self.get_object().pk)
            if part.quantity + qty < 0:
                raise ValidationError({"quantity": "Qoldiq manfiy bo'lib qoladi."})
            part.quantity += qty
            part.save(update_fields=["quantity"])
            StockMovement.objects.create(part=part, delta=qty, kind=kind, user=request.user, note=note)
        service.check_part_stock(part)
        audit.log(action=kind, module="maintenance", summary=f"Ombor {kind}: {part.name} {qty:+} {part.uom}",
                  request=request, obj=part, changes={"quantity": str(qty), "note": note})
        return Response(PartSerializer(part).data)

    @action(detail=True, methods=["get"])
    def movements(self, request, pk=None):
        part = self.get_object()
        rows = part.movements.select_related("user", "work_order")[:200]
        return Response([{"ts": m.ts, "delta": m.delta, "kind": m.kind, "kind_label": m.get_kind_display(),
                          "note": m.note, "user": m.user.full_name if m.user else None,
                          "work_order": m.work_order.number if m.work_order else None} for m in rows])


# --- Nuqsonlar ---------------------------------------------------------------------------
class DefectSerializer(serializers.ModelSerializer):
    equipment_code = serializers.CharField(source="equipment.code", read_only=True)
    equipment_name = serializers.CharField(source="equipment.name", read_only=True)
    reported_by_name = serializers.CharField(source="reported_by.full_name", read_only=True, default=None)
    severity_label = serializers.CharField(source="get_severity_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    source_label = serializers.CharField(source="get_source_display", read_only=True)
    has_photo = serializers.SerializerMethodField()
    work_order = serializers.SerializerMethodField()
    photo = serializers.ImageField(write_only=True, required=False)

    class Meta:
        model = Defect
        fields = ["id", "number", "equipment", "equipment_code", "equipment_name", "title", "description", "severity",
                  "severity_label", "status", "status_label", "source", "source_label", "reported_by_name",
                  "reported_at", "has_photo", "photo", "work_order"]
        read_only_fields = ["number", "source", "status"]

    def get_has_photo(self, obj):
        return bool(obj.photo)

    def get_work_order(self, obj):
        return obj.work_orders.values("id", "number", "status").first()

    def validate_photo(self, value):
        validate_upload(value, kind="image")
        return value


class DefectViewSet(AuditedModelMixin, viewsets.ModelViewSet):
    """Nuqsonlar jurnali. Ta'mirchi va dispetcher ham nuqson kirita oladi (mobil sahifadan rasm bilan)."""

    serializer_class = DefectSerializer
    permission_classes = [ModulePermission]
    rbac_module = "maintenance"
    audit_label = "Nuqson"
    http_method_names = ["get", "post", "patch"]
    rbac_read_actions = ("photo",)

    def get_queryset(self):
        qs = Defect.objects.select_related("equipment", "reported_by").prefetch_related("work_orders")
        p = self.request.query_params
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        if p.get("equipment"):
            qs = qs.filter(equipment_id=p["equipment"])
        if p.get("mine") == "true":
            qs = qs.filter(reported_by=self.request.user)
        return qs

    def perform_create(self, serializer):
        serializer.validated_data["reported_by"] = self.request.user
        serializer.validated_data["number"] = service.next_defect_number()
        super().perform_create(serializer)
        d = serializer.instance
        if d.severity in ("high", "critical"):
            from apps.alerts import service as alerts

            alerts.raise_alert(module="maintenance", category="defect", severity="warning" if d.severity == "high" else "critical",
                               dedup_key=f"eam:defect:{d.id}", title=f"Yangi nuqson {d.number}: {d.equipment.code} — {d.title}",
                               message=d.description[:500], data={"defect_id": d.id})

    def perform_update(self, serializer):
        if self.request.user.role not in rbac.MAINTENANCE_MANAGERS and serializer.instance.reported_by != self.request.user:
            raise PermissionDenied("Nuqsonni faqat uni kiritgan xodim yoki rahbar o'zgartiradi.")
        super().perform_update(serializer)

    @action(detail=True, methods=["get"])
    def photo(self, request, pk=None):
        d = self.get_object()
        if not d.photo:
            return Response({"detail": "Rasm yo'q."}, status=status.HTTP_404_NOT_FOUND)
        return _serve(d.photo, d.number)

    @action(detail=True, methods=["post"], url_path="create-work-order")
    def create_work_order(self, request, pk=None):
        if request.user.role not in rbac.MAINTENANCE_MANAGERS and request.user.role != "dispatcher":
            raise PermissionDenied("Naryadni rahbar yoki dispetcher ochadi.")
        d = self.get_object()
        if d.work_orders.filter(status__in=WorkOrder.OPEN_STATUSES).exists():
            raise ValidationError("Bu nuqson bo'yicha ochiq naryad mavjud.")
        qual = str(request.data.get("required_qualification", "")) or ""
        wo = WorkOrder.objects.create(
            number=service.next_wo_number(), title=d.title, kind="corrective",
            priority={"critical": "urgent", "high": "high"}.get(d.severity, "normal"), equipment=d.equipment, defect=d,
            description=d.description, required_qualification=qual, created_by=request.user,
            due_at=timezone.now() + timedelta(days={"critical": 1, "high": 3, "medium": 7}.get(d.severity, 14)),
        )
        service.event(wo, "eam", f"Nuqson {d.number} bo'yicha naryad ochildi", request.user)
        audit.log(action="create", module="maintenance", summary=f"Naryad {wo.number} (nuqson {d.number})",
                  request=request, obj=wo)
        return Response({"id": wo.id, "number": wo.number}, status=status.HTTP_201_CREATED)


# --- Naryadlar -------------------------------------------------------------------------
class WOPartSerializer(serializers.ModelSerializer):
    part_code = serializers.CharField(source="part.code", read_only=True)
    part_name = serializers.CharField(source="part.name", read_only=True)
    uom = serializers.CharField(source="part.uom", read_only=True)
    in_stock = serializers.DecimalField(source="part.quantity", max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = WorkOrderPart
        fields = ["id", "part", "part_code", "part_name", "uom", "quantity_planned", "quantity_used", "in_stock"]


class WOEventSerializer(serializers.ModelSerializer):
    module_label = serializers.CharField(source="get_module_display", read_only=True)
    user_name = serializers.CharField(source="user.full_name", read_only=True, default=None)

    class Meta:
        model = WorkOrderEvent
        fields = ["id", "ts", "module", "module_label", "text", "user_name"]


class WorkOrderSerializer(serializers.ModelSerializer):
    equipment_code = serializers.CharField(source="equipment.code", read_only=True)
    equipment_name = serializers.CharField(source="equipment.name", read_only=True)
    assignee_name = serializers.CharField(source="assignee.full_name", read_only=True, default=None)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    priority_label = serializers.CharField(source="get_priority_display", read_only=True)
    defect_number = serializers.CharField(source="defect.number", read_only=True, default=None)
    overdue = serializers.SerializerMethodField()

    class Meta:
        model = WorkOrder
        fields = ["id", "number", "title", "kind", "kind_label", "priority", "priority_label", "status", "status_label",
                  "equipment", "equipment_code", "equipment_name", "defect", "defect_number", "assignee",
                  "assignee_name", "required_qualification", "planned_start", "due_at", "started_at", "completed_at",
                  "closed_at", "created_at", "source", "overdue", "description"]
        read_only_fields = ["number", "status", "assignee", "started_at", "completed_at", "closed_at", "source", "defect"]

    def get_overdue(self, obj):
        return bool(obj.due_at and obj.status in WorkOrder.OPEN_STATUSES and obj.due_at < timezone.now())


class WorkOrderDetailSerializer(WorkOrderSerializer):
    parts = WOPartSerializer(many=True, read_only=True)
    events = WOEventSerializer(many=True, read_only=True)
    can = serializers.SerializerMethodField()

    class Meta(WorkOrderSerializer.Meta):
        fields = WorkOrderSerializer.Meta.fields + [
            "labor_hours", "completion_notes", "downtime_start", "downtime_end", "energy_loss_mwh", "energy_loss_uzs",
            "parts_cost", "labor_cost", "parts", "events", "alert", "can"]

    def get_can(self, obj):
        user = self.context["request"].user
        manager = user.role in rbac.MAINTENANCE_MANAGERS
        is_assignee = bool(obj.assignee and obj.assignee.user_id == user.id)
        write = rbac.can_write(user, "maintenance")
        return {
            "assign": manager and obj.status in ("open", "assigned"),
            "start": write and obj.status == "assigned" and (manager or is_assignee),
            "complete": write and obj.status == "in_progress" and (manager or is_assignee),
            "close": manager and obj.status == "done",
            "cancel": manager and obj.status in ("open", "assigned", "in_progress"),
            "edit_parts": manager and obj.status in ("open", "assigned", "in_progress"),
        }


class WorkOrderViewSet(viewsets.ModelViewSet):
    permission_classes = [ModulePermission]
    rbac_module = "maintenance"
    http_method_names = ["get", "post", "patch"]

    def get_serializer_class(self):
        return WorkOrderDetailSerializer if self.action == "retrieve" else WorkOrderSerializer

    def get_queryset(self):
        qs = WorkOrder.objects.select_related("equipment", "assignee", "defect", "assignee__user")
        if self.action == "retrieve":
            qs = qs.prefetch_related("parts__part", "events__user")
        p = self.request.query_params
        if p.get("status") == "open":
            qs = qs.filter(status__in=WorkOrder.OPEN_STATUSES)
        elif p.get("status"):
            qs = qs.filter(status=p["status"])
        if p.get("kind"):
            qs = qs.filter(kind=p["kind"])
        if p.get("equipment"):
            qs = qs.filter(equipment_id=p["equipment"])
        if p.get("mine") == "true":
            qs = qs.filter(assignee__user=self.request.user)
        if p.get("q"):
            qs = qs.filter(Q(title__icontains=p["q"][:100]) | Q(number__icontains=p["q"][:100]))
        return qs

    def _require_manager(self):
        if self.request.user.role not in rbac.MAINTENANCE_MANAGERS:
            raise PermissionDenied("Bu amal ta'mir xizmati rahbari yoki smena boshlig'iga ruxsat etilgan.")

    def _require_manager_or_assignee(self, wo):
        user = self.request.user
        if user.role in rbac.MAINTENANCE_MANAGERS:
            return
        if not (wo.assignee and wo.assignee.user_id == user.id):
            raise PermissionDenied("Faqat tayinlangan ijrochi yoki rahbar bu amalni bajaradi.")

    def perform_create(self, serializer):
        if self.request.user.role not in rbac.MAINTENANCE_MANAGERS and self.request.user.role != "dispatcher":
            raise PermissionDenied("Naryadni rahbar yoki dispetcher ochadi.")
        wo = serializer.save(number=service.next_wo_number(), created_by=self.request.user)
        service.event(wo, "eam", "Naryad yaratildi", self.request.user)
        audit.log(action="create", module="maintenance", summary=f"Naryad yaratildi: {wo.number}", request=self.request,
                  obj=wo)

    def perform_update(self, serializer):
        self._require_manager()
        if serializer.instance.status in ("closed", "cancelled"):
            raise ValidationError("Yopilgan naryadni o'zgartirib bo'lmaydi.")
        changes = audit.diff(serializer.instance, serializer.validated_data)
        wo = serializer.save()
        audit.log(action="update", module="maintenance", summary=f"Naryad o'zgartirildi: {wo.number}",
                  request=self.request, obj=wo, changes=changes)

    def _done(self, wo, action_name, summary, changes=None):
        audit.log(action=action_name, module="maintenance", summary=f"{wo.number}: {summary}", request=self.request,
                  obj=wo, changes=changes or {})
        wo.refresh_from_db()
        return Response(WorkOrderDetailSerializer(self.get_queryset().get(pk=wo.pk), context={"request": self.request}).data)

    @action(detail=True, methods=["get"], url_path="suggest-assignee")
    def suggest_assignee(self, request, pk=None):
        """Smenadagi malakali ta'mirchilar ro'yxati (HRM dan)."""
        from apps.hr.service import on_shift

        wo = self.get_object()
        today = timezone.localdate()
        on_shift_ids = {a.employee_id for a in on_shift(timezone.now())}
        qs = Employee.objects.filter(status="active", category="maintenance").annotate(
            load=Count("work_orders", filter=Q(work_orders__status__in=["assigned", "in_progress"])))
        out = []
        for e in qs:
            qualified = not wo.required_qualification or e.valid_qualification(wo.required_qualification, today)
            out.append({"id": e.id, "full_name": e.full_name, "position": e.position, "on_shift": e.id in on_shift_ids,
                        "qualified": qualified, "load": e.load})
        out.sort(key=lambda r: (not r["qualified"], not r["on_shift"], r["load"], r["full_name"]))
        return Response(out)

    @action(detail=True, methods=["post"])
    def assign(self, request, pk=None):
        self._require_manager()
        wo = self.get_object()
        try:
            emp = Employee.objects.get(pk=int(request.data.get("employee", 0)))
        except (Employee.DoesNotExist, ValueError, TypeError):
            raise ValidationError({"employee": "Xodim topilmadi."})
        service.assign(wo, emp, request.user)
        return self._done(wo, "assign", f"ijrochi {emp.full_name}")

    @action(detail=True, methods=["post"])
    def start(self, request, pk=None):
        wo = self.get_object()
        self._require_manager_or_assignee(wo)
        take_out = bool(request.data.get("take_out_of_service", False))
        service.start(wo, request.user, take_out)
        return self._done(wo, "start", "ish boshlandi", {"take_out_of_service": take_out})

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        wo = self.get_object()
        self._require_manager_or_assignee(wo)
        try:
            labor = float(request.data.get("labor_hours", 0))
        except (TypeError, ValueError):
            raise ValidationError({"labor_hours": "Son kiriting."})
        used_raw = request.data.get("parts_used") or {}
        if not isinstance(used_raw, dict):
            raise ValidationError({"parts_used": "Noto'g'ri format."})
        used = {int(k): _decimal(v, "parts_used") for k, v in used_raw.items() if str(k).isdigit()}
        notes = str(request.data.get("notes", ""))[:2000]
        if len(notes.strip()) < 5:
            raise ValidationError({"notes": "Bajarilgan ish tavsifini kiriting."})
        service.complete(wo, request.user, labor, notes, used)
        return self._done(wo, "complete", "ish bajarildi", {"labor_hours": labor})

    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        self._require_manager()
        wo = self.get_object()
        service.close(wo, request.user)
        return self._done(wo, "close", "naryad yopildi")

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        self._require_manager()
        wo = self.get_object()
        reason = str(request.data.get("reason", ""))[:300]
        service.cancel(wo, request.user, reason)
        return self._done(wo, "cancel", "bekor qilindi", {"reason": reason})

    @action(detail=True, methods=["post"], url_path="parts")
    def set_part(self, request, pk=None):
        self._require_manager()
        wo = self.get_object()
        if wo.status not in ("open", "assigned", "in_progress"):
            raise ValidationError("Bu holatda qismlarni o'zgartirib bo'lmaydi.")
        try:
            part = SparePart.objects.get(pk=int(request.data.get("part", 0)))
        except (SparePart.DoesNotExist, ValueError, TypeError):
            raise ValidationError({"part": "Qism topilmadi."})
        qty = _decimal(request.data.get("quantity"), "quantity")
        if qty <= 0:
            WorkOrderPart.objects.filter(work_order=wo, part=part).delete()
            service.event(wo, "eam", f"Qism olib tashlandi: {part.name}", request.user)
        else:
            service.reserve_part(wo, part, qty)
        return self._done(wo, "parts", f"qism {part.code}: {qty}")


@api_view(["GET"])
@permission_classes([read_permission("maintenance")])
def eam_summary(request):
    now = timezone.now()
    open_wo = WorkOrder.objects.filter(status__in=WorkOrder.OPEN_STATUSES)
    plans = [p.due_info()["status"] for p in MaintenancePlan.objects.filter(active=True).select_related("equipment")]
    from django.db.models import F

    return Response({
        "open_work_orders": open_wo.count(),
        "emergency_open": open_wo.filter(kind="emergency").count(),
        "overdue_work_orders": open_wo.filter(due_at__lt=now).count(),
        "awaiting_close": open_wo.filter(status="done").count(),
        "open_defects": Defect.objects.filter(status__in=["open", "in_work"]).count(),
        "ppr_overdue": plans.count("overdue"),
        "ppr_due_soon": plans.count("due_soon"),
        "parts_below_min": SparePart.objects.filter(quantity__lte=F("min_quantity")).count(),
        "equipment_under_repair": Equipment.objects.filter(status="under_repair").count(),
    })


@api_view(["GET"])
@permission_classes([read_permission("maintenance")])
def eam_reports(request):
    end = parse_dt(request.query_params.get("to"), timezone.now())
    start = parse_dt(request.query_params.get("from"), end - timedelta(days=90))
    return Response({"from": start, "to": end, "costs": service.cost_report(start, end),
                     "ppr_compliance": service.ppr_compliance(start, end)})
