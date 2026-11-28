from django.db import migrations


def to_shifting(apps, schema_editor):
    """The brochure marks the Exclusive package as Shifting (a long, Awal Fatra package). There is no separate Exclusive type."""
    apps.get_model("core", "Package").objects.filter(package_type="exclusive").update(package_type="shifting")


class Migration(migrations.Migration):
    dependencies = [("core", "0008_fill_stay_details")]
    operations = [migrations.RunPython(to_shifting, migrations.RunPython.noop)]
