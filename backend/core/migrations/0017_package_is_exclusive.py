from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [("core", "0016_remove_package_period")]

    operations = [
        migrations.AddField("package", "is_exclusive", models.BooleanField(
            default=False, help_text="Shifting packages only: an Exclusive package (fixed premium hotels, always long). Leave off for Zone based packages.")),
        migrations.AlterField("package", "category", models.CharField(
            blank=True, max_length=14, choices=[("shifting", "Shifting"), ("non_shifting", "Non-shifting")],
            help_text="Shifting: Awal or Akhir Fatra, then Exclusive or Zone based, with a second stay. Non-shifting: long or short, zone based, one stay.")),
        migrations.AlterField("package", "duration_type", models.CharField(
            blank=True, max_length=5, choices=[("long", "Long"), ("short", "Short")], help_text="Exclusive packages are always long.")),
    ]
