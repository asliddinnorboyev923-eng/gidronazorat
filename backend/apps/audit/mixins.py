from . import service


class AuditedModelMixin:
    """ModelViewSet uchun: yaratish, o'zgartirish va o'chirishni audit jurnaliga yozadi."""

    audit_label = ""

    def _label(self, obj):
        return f"{self.audit_label or obj._meta.verbose_name}: {obj}"

    def perform_create(self, serializer):
        obj = serializer.save()
        service.log(
            action="create",
            module=self.rbac_module,
            summary=f"Yaratildi — {self._label(obj)}",
            request=self.request,
            obj=obj,
            changes={k: str(v) for k, v in serializer.validated_data.items()},
        )

    def perform_update(self, serializer):
        changes = service.diff(serializer.instance, serializer.validated_data)
        obj = serializer.save()
        service.log(
            action="update",
            module=self.rbac_module,
            summary=f"O'zgartirildi — {self._label(obj)}",
            request=self.request,
            obj=obj,
            changes=changes,
        )

    def perform_destroy(self, instance):
        label = self._label(instance)
        pk = instance.pk
        type_ = instance._meta.label_lower
        instance.delete()
        service.log(
            action="delete",
            module=self.rbac_module,
            summary=f"O'chirildi — {label}",
            request=self.request,
            object_type=type_,
            object_id=str(pk),
        )
