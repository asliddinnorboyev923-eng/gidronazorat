from django.core.management.base import BaseCommand

from apps.core.device_auth import generate_key
from apps.scada.models import GatewayClient


class Command(BaseCommand):
    help = "Ma'lumot yig'ish shlyuzi uchun kalit yaratadi (kalit faqat bir marta chiqariladi)"

    def add_arguments(self, parser):
        parser.add_argument("name")

    def handle(self, *args, name, **opts):
        raw, digest, prefix = generate_key()
        GatewayClient.objects.create(name=name[:80], key_hash=digest, key_prefix=prefix)
        self.stdout.write(f"Shlyuz: {name}\nKalit (saqlab qo'ying, qayta ko'rsatilmaydi): {raw}")
