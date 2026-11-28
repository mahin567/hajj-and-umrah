from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0020_remove_hotel_nusuk_approved")]
    operations = [
        migrations.AddField("enquiry", "quotation_ref", models.CharField(blank=True, max_length=40)),
        migrations.AddField("enquiry", "quotation_pdf", models.BinaryField(blank=True, editable=False, null=True)),
    ]
