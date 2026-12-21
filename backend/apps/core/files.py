"""Yuklanadigan fayllarni tekshirish va maxfiy saqlash.

Fayl nomi foydalanuvchidan olinmaydi (tasodifiy nom), turi kengaytma va
"magic bytes" bo'yicha tekshiriladi, hajmi cheklanadi. Fayllar ommaviy URL
orqali emas, faqat ruxsat tekshiruvidan o'tgan view orqali beriladi.
"""
from __future__ import annotations

import hashlib
import secrets

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible
from rest_framework.exceptions import ValidationError

IMAGE_SIGNATURES = {
    b"\xff\xd8\xff": "jpg",
    b"\x89PNG\r\n\x1a\n": "png",
    b"RIFF": "webp",
}
DOC_SIGNATURES = {b"%PDF-": "pdf", **IMAGE_SIGNATURES}


@deconstructible
class PrivateStorage(FileSystemStorage):
    def __init__(self, **kwargs):
        super().__init__(location=settings.PRIVATE_MEDIA_ROOT, base_url=None, **kwargs)


private_storage = PrivateStorage()


def _detect(head: bytes, signatures: dict[bytes, str]) -> str | None:
    for sig, ext in signatures.items():
        if head.startswith(sig):
            if ext == "webp" and head[8:12] != b"WEBP":
                continue
            return ext
    return None


def validate_upload(file, kind: str = "image") -> str:
    """Faylni tekshiradi va xavfsiz kengaytmani qaytaradi."""
    if file is None:
        raise ValidationError("Fayl yuborilmadi.")
    if file.size > settings.MAX_UPLOAD_BYTES:
        raise ValidationError(f"Fayl hajmi {settings.MAX_UPLOAD_BYTES // (1024 * 1024)} MB dan oshmasligi kerak.")
    head = file.read(16)
    file.seek(0)
    ext = _detect(head, IMAGE_SIGNATURES if kind == "image" else DOC_SIGNATURES)
    if ext is None:
        allowed = "JPG, PNG, WEBP" if kind == "image" else "PDF, JPG, PNG, WEBP"
        raise ValidationError(f"Fayl turi qabul qilinmaydi. Ruxsat etilgan: {allowed}.")
    if ext in {"jpg", "png", "webp"}:
        from PIL import Image

        try:
            img = Image.open(file)
            img.verify()
        except Exception as exc:  # noqa: BLE001
            raise ValidationError("Rasm fayli buzilgan yoki noto'g'ri.") from exc
        finally:
            file.seek(0)
    return ext


def _random_name(prefix: str, filename: str) -> str:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    if ext not in {"jpg", "jpeg", "png", "webp", "pdf"}:
        ext = "bin"
    return f"{prefix}/{secrets.token_hex(16)}.{ext}"


def defect_photo_path(instance, filename):
    return _random_name("defects", filename)


def equipment_doc_path(instance, filename):
    return _random_name("equipment-docs", filename)


def sha256_file(file) -> str:
    h = hashlib.sha256()
    for chunk in file.chunks():
        h.update(chunk)
    file.seek(0)
    return h.hexdigest()
