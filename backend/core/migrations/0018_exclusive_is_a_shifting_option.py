from django.db import migrations


def exclusive_becomes_a_shifting_option(apps, schema_editor):
    """Exclusive sits under Shifting (Awal/Akhir Fatra, then Exclusive or Zone based).
    Packages saved as category 'exclusive' become Shifting + is_exclusive, long, with a second stay.
    Their travel period was Awal before the category change, so an empty one is set back to Awal."""
    Package = apps.get_model("core", "Package")
    for p in Package.objects.filter(category="exclusive"):
        p.category = "shifting"
        p.is_exclusive = True
        p.duration_type = "long"
        p.travel_period = p.travel_period or "awal"
        p.needs_second_stay = True
        p.save(update_fields=["category", "is_exclusive", "duration_type", "travel_period", "needs_second_stay"])


def back_to_exclusive_category(apps, schema_editor):
    Package = apps.get_model("core", "Package")
    for p in Package.objects.filter(is_exclusive=True):
        p.category = "exclusive"
        p.travel_period = ""
        p.needs_second_stay = False
        p.save(update_fields=["category", "travel_period", "needs_second_stay"])


class Migration(migrations.Migration):

    dependencies = [("core", "0017_package_is_exclusive")]

    operations = [migrations.RunPython(exclusive_becomes_a_shifting_option, back_to_exclusive_category)]
