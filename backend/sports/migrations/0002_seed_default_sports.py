from django.db import migrations


DEFAULT_SPORTS = [
    ('Badminton', 'badminton'),
    ('Football', 'football'),
    ('Cricket', 'cricket'),
    ('Basketball', 'basketball'),
    ('Tennis', 'tennis'),
    ('Volleyball', 'volleyball'),
    ('Table Tennis', 'table_tennis'),
    ('Running', 'running'),
    ('Pickleball', 'pickleball'),
]


def seed_sports(apps, schema_editor):
    Sport = apps.get_model('sports', 'Sport')
    for name, icon in DEFAULT_SPORTS:
        Sport.objects.get_or_create(
            name=name,
            defaults={'icon': icon},
        )


class Migration(migrations.Migration):
    dependencies = [
        ('sports', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(seed_sports, migrations.RunPython.noop),
    ]
