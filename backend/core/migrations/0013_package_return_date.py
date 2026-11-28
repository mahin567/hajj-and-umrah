from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0012_uploaded_image"),
    ]

    operations = [
        migrations.AddField(
            model_name="package",
            name="return_date",
            field=models.DateField(
                blank=True,
                help_text="Umrah: the day the group flies back.",
                null=True,
            ),
        ),
    ]
