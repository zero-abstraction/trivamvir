from django.db import migrations


def apply_postgis(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute('CREATE EXTENSION IF NOT EXISTS postgis;')
    schema_editor.execute(
        'ALTER TABLE games_game ADD COLUMN IF NOT EXISTS location geography(Point, 4326);'
    )
    schema_editor.execute(
        'UPDATE games_game '
        'SET location = ST_SetSRID(ST_MakePoint(longitude::double precision, latitude::double precision), 4326)::geography '
        'WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND location IS NULL;'
    )
    schema_editor.execute(
        'CREATE INDEX IF NOT EXISTS games_game_location_gist_idx ON games_game USING GIST (location);'
    )


def reverse_postgis(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute('DROP INDEX IF EXISTS games_game_location_gist_idx;')
    schema_editor.execute('ALTER TABLE games_game DROP COLUMN IF EXISTS location;')


class Migration(migrations.Migration):

    dependencies = [
        ('games', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(apply_postgis, reverse_postgis),
    ]
