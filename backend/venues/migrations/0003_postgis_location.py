from django.db import migrations


def apply_postgis(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute('CREATE EXTENSION IF NOT EXISTS postgis;')
    schema_editor.execute(
        'ALTER TABLE venues_venue ADD COLUMN IF NOT EXISTS location geography(Point, 4326);'
    )
    schema_editor.execute(
        'UPDATE venues_venue '
        'SET location = ST_SetSRID(ST_MakePoint(longitude::double precision, latitude::double precision), 4326)::geography '
        'WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND location IS NULL;'
    )
    schema_editor.execute(
        'CREATE INDEX IF NOT EXISTS venues_venue_location_gist_idx ON venues_venue USING GIST (location);'
    )


def reverse_postgis(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute('DROP INDEX IF EXISTS venues_venue_location_gist_idx;')
    schema_editor.execute('ALTER TABLE venues_venue DROP COLUMN IF EXISTS location;')


class Migration(migrations.Migration):

    dependencies = [
        ('venues', '0002_venue_amenities_venue_opening_hours_text_venuecourt_and_more'),
    ]

    operations = [
        migrations.RunPython(apply_postgis, reverse_postgis),
    ]
