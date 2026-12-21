"""DRF ruxsat klasslari — modul darajasidagi RBAC."""
from rest_framework.permissions import SAFE_METHODS, BasePermission

from . import rbac


class ModulePermission(BasePermission):
    """View'dagi `rbac_module` atributi bo'yicha: GET — o'qish, qolgani — yozish.

    View `rbac_write_actions` / `rbac_read_actions` bilan alohida amallar
    uchun darajani aniqlashtirishi mumkin.
    """

    message = "Bu amal uchun sizda ruxsat yo'q."

    def has_permission(self, request, view):
        module = getattr(view, "rbac_module", None)
        if module is None:
            return False
        action = getattr(view, "action", None)
        read_actions = getattr(view, "rbac_read_actions", ())
        if request.method in SAFE_METHODS or (action and action in read_actions):
            return rbac.can_read(request.user, module)
        return rbac.can_write(request.user, module)


def module_permission(module: str):
    """Funksional APIView'lar uchun qulay fabrika."""

    class _Perm(ModulePermission):
        def has_permission(self, request, view):
            view.rbac_module = module
            return super().has_permission(request, view)

    _Perm.__name__ = f"ModulePermission_{module}"
    return _Perm


class ReadModule(BasePermission):
    module = ""

    def has_permission(self, request, view):
        return rbac.can_read(request.user, self.module)


def read_permission(module: str):
    return type(f"Read_{module}", (ReadModule,), {"module": module})
