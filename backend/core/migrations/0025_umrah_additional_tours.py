import core.models
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0024_seed_trust_policies")]

    operations = [
        migrations.AddField(
            model_name="umrahpricing",
            name="tours",
            field=models.JSONField(blank=True, default=core.models.default_tours),
        ),
    ]
