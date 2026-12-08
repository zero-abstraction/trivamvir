from django.db import migrations, models


def apply_postgis(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute('CREATE EXTENSION IF NOT EXISTS postgis;')
    schema_editor.execute(
        'ALTER TABLE profiles_profile ADD COLUMN IF NOT EXISTS location geography(Point, 4326);'
    )
    schema_editor.execute(
        'UPDATE profiles_profile '
        'SET location = ST_SetSRID(ST_MakePoint(longitude::double precision, latitude::double precision), 4326)::geography '
        'WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND location IS NULL;'
    )
    schema_editor.execute(
        'CREATE INDEX IF NOT EXISTS profiles_profile_location_gist_idx ON profiles_profile USING GIST (location);'
    )


def reverse_postgis(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute('DROP INDEX IF EXISTS profiles_profile_location_gist_idx;')
    schema_editor.execute('ALTER TABLE profiles_profile DROP COLUMN IF EXISTS location;')


class Migration(migrations.Migration):

    dependencies = [
        ('profiles', '0003_profile_profile_banner_alter_profile_profile_picture'),
    ]

    operations = [
        migrations.AddField(
            model_name='profile',
            name='latitude',
            field=models.DecimalField(blank=True, decimal_places=6, max_digits=9, null=True),
        ),
        migrations.AddField(
            model_name='profile',
            name='longitude',
            field=models.DecimalField(blank=True, decimal_places=6, max_digits=9, null=True),
        ),
        migrations.RunPython(apply_postgis, reverse_postgis),
    ]
