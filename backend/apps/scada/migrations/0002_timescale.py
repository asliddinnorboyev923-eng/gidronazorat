"""TimescaleDB mavjud bo'lsa, scada_measurement jadvalini hypertable'ga aylantiradi.

Kengaytma bo'lmasa (masalan, oddiy PostgreSQL yoki test muhiti), hech narsa qilmaydi.
"""
from django.db import migrations


def forwards(apps, schema_editor):
    conn = schema_editor.connection
    if conn.vendor != "postgresql":
        return
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_available_extensions WHERE name = 'timescaledb'")
        if cur.fetchone() is None:
            return
        cur.execute("CREATE EXTENSION IF NOT EXISTS timescaledb")
        cur.execute("ALTER TABLE scada_measurement DROP CONSTRAINT IF EXISTS scada_measurement_pkey")
        cur.execute("ALTER TABLE scada_measurement ADD PRIMARY KEY (id, ts)")
        cur.execute("SELECT create_hypertable('scada_measurement', 'ts', chunk_time_interval => INTERVAL '7 days', "
                    "migrate_data => true, if_not_exists => true)")
        cur.execute("ALTER TABLE scada_measurement SET (timescaledb.compress, "
                    "timescaledb.compress_segmentby = 'parameter_id')")
        cur.execute("SELECT add_compression_policy('scada_measurement', INTERVAL '30 days', if_not_exists => true)")


class Migration(migrations.Migration):
    atomic = False
    dependencies = [("scada", "0001_initial")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
