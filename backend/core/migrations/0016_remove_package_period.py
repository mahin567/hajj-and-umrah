from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [("core", "0015_fill_hajj_categories")]

    operations = [migrations.RemoveField("package", "period")]
