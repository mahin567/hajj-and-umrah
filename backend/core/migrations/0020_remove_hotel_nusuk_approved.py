from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("core", "0019_fix_short_hajj_days")]
    operations = [migrations.RemoveField("hotel", "nusuk_approved")]
