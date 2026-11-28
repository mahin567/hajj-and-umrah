from django.db import migrations


def split_old_fields(apps, schema_editor):
    """Old `period` meant two things at once (Awal = long, Akhir = short, and the travel period).
    Now: duration_type says long/short, travel_period (Awal/Akhir) is kept only for Shifting packages,
    and the Exclusive package becomes its own category (long only, no travel period, no second stay)."""
    Package = apps.get_model("core", "Package")
    for p in Package.objects.filter(kind="hajj"):
        if p.period:
            p.duration_type = "long" if p.period == "awal" else "short"
        if p.slug == "exclusive-hajj-2027" and p.category == "shifting":
            p.category = "exclusive"
            p.duration_type = "long"
        p.travel_period = p.period if p.category == "shifting" else ""
        p.needs_second_stay = p.category == "shifting"
        p.save(update_fields=["category", "duration_type", "travel_period", "needs_second_stay"])


def restore_old_fields(apps, schema_editor):
    Package = apps.get_model("core", "Package")
    for p in Package.objects.filter(kind="hajj"):
        p.period = p.travel_period or ("awal" if p.duration_type == "long" else "akhir" if p.duration_type == "short" else "")
        if p.category == "exclusive":
            p.category = "shifting"
        p.save(update_fields=["period", "category"])


class Migration(migrations.Migration):

    dependencies = [("core", "0014_hajj_categories_and_hotel_fields")]

    operations = [migrations.RunPython(split_old_fields, restore_old_fields)]
