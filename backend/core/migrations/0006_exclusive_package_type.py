from django.db import migrations


def mark_exclusive(apps, schema_editor):
    """The brochure's Exclusive package was first imported as 'shifting'. Fix only a row still carrying that value."""
    apps.get_model("core", "Package").objects.filter(slug="exclusive-hajj-2027", package_type="shifting").update(package_type="exclusive")


class Migration(migrations.Migration):
    dependencies = [("core", "0005_blog_achievements_exclusive")]
    operations = [migrations.RunPython(mark_exclusive, migrations.RunPython.noop)]
