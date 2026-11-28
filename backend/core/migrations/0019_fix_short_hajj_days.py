from django.db import migrations

# The two short packages are named "17-Day" and "14-Day" but were stored as 18 and 15 days, so the cards said
# "18 days" under a "17-Day" title. The name is what the brochure sells, so the stored days now match it.
FIX = {"short-17-day-2027": (18, 17), "short-14-day-2027": (15, 14)}


def forwards(apps, schema_editor):
    Package = apps.get_model("core", "Package")
    for slug, (old, new) in FIX.items():
        Package.objects.filter(slug=slug, duration_days=old).update(duration_days=new)  # only untouched rows: staff edits are kept


def backwards(apps, schema_editor):
    Package = apps.get_model("core", "Package")
    for slug, (old, new) in FIX.items():
        Package.objects.filter(slug=slug, duration_days=new).update(duration_days=old)


class Migration(migrations.Migration):
    dependencies = [("core", "0018_exclusive_is_a_shifting_option")]
    operations = [migrations.RunPython(forwards, backwards)]
