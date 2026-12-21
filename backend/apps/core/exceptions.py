"""Xatolarni bir xil formatda qaytarish; ichki tafsilotlar foydalanuvchiga chiqmaydi."""
import logging

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_handler

logger = logging.getLogger("gidronazorat")


def exception_handler(exc, context):
    if isinstance(exc, DjangoValidationError):
        exc = exceptions.ValidationError(getattr(exc, "message_dict", None) or exc.messages)
    response = drf_handler(exc, context)
    if response is None:
        logger.exception("Kutilmagan xato", exc_info=exc)
        return Response({"detail": "Ichki xato yuz berdi."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    if isinstance(exc, exceptions.Throttled):
        response.data = {"detail": "So'rovlar soni cheklovdan oshdi. Birozdan keyin urinib ko'ring."}
    elif isinstance(exc, exceptions.NotAuthenticated):
        response.data = {"detail": "Tizimga kirish talab qilinadi."}
    elif isinstance(exc, exceptions.PermissionDenied) and response.data.get("detail") == "You do not have permission to perform this action.":
        response.data = {"detail": "Bu amal uchun sizda ruxsat yo'q."}
    return response
