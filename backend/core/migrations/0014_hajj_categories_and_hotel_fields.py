from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [("core", "0013_package_return_date")]

    operations = [
        migrations.RenameField("package", "package_type", "category"),
        migrations.AlterField("package", "category", models.CharField(
            blank=True, max_length=14, choices=[("exclusive", "Exclusive"), ("shifting", "Shifting"), ("non_shifting", "Non-shifting")],
            help_text="Exclusive: long only. Shifting: long or short, with a travel period and a second stay. Non-shifting: long or short, one stay.")),
        migrations.AddField("package", "duration_type", models.CharField(
            blank=True, max_length=5, choices=[("long", "Long"), ("short", "Short")], help_text="Exclusive is always long.")),
        migrations.AddField("package", "travel_period", models.CharField(
            blank=True, max_length=5, choices=[("awal", "Awal Fatra (early)"), ("akhir", "Akhir Fatra (late)")],
            help_text="Shifting packages only. Leave empty for Exclusive and Non-shifting.")),
        migrations.AddField("package", "needs_second_stay", models.BooleanField(default=False, help_text="Set automatically: true only for Shifting packages.")),
        migrations.AddField("package", "second_stay_hotels_text", models.CharField(blank=True, max_length=300, help_text="Shifting only: the hotel(s) of the second stay.")),
        migrations.AddField("package", "second_stay_distance_m", models.PositiveIntegerField(blank=True, null=True, help_text="Shifting only: metres from the Haram to the second stay.")),
        migrations.AddField("package", "second_stay_distance_method", models.CharField(
            default="unverified", max_length=12,
            choices=[("walking", "Walking route"), ("straight", "Straight line"), ("unverified", "Approximate, route not verified")])),
        migrations.AddField("package", "transport_details", models.TextField(blank=True, max_length=600, help_text="Transport between stays (Shifting) or during the stay (Non-shifting).")),
        migrations.AddField("package", "baggage_rules", models.TextField(blank=True, max_length=600, help_text="Baggage rules, mainly for Shifting packages that move between hotels.")),
        migrations.AddField("package", "hajj_days_move", models.CharField(
            blank=True, max_length=3, choices=[("", "Not stated"), ("no", "No hotel move on the Hajj days"), ("yes", "A move is needed on the Hajj days")],
            help_text="Does the pilgrim change hotel on the Hajj days? Leave 'Not stated' if unknown. The website never says 'no move' unless this is set to No.")),
        migrations.AddField("hotel", "address", models.CharField(blank=True, max_length=250)),
        migrations.AddField("hotel", "last_verified", models.DateField(blank=True, null=True, help_text="When the distance and details were last checked")),
    ]
