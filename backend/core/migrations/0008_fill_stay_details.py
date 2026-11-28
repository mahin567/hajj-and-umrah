import json
from pathlib import Path

from django.db import migrations


def fill(apps, schema_editor):
    """Give the brochure packages their stay plan, only where staff have not written one."""
    Package = apps.get_model("core", "Package")
    rows = json.loads((Path(__file__).resolve().parents[1] / "seed_data" / "packages.json").read_text(encoding="utf-8"))
    for r in rows:
        if r.get("stay_details"):
            Package.objects.filter(slug=r["slug"], stay_details="").update(stay_details=r["stay_details"])


class Migration(migrations.Migration):
    dependencies = [("core", "0007_stay_details")]
    operations = [migrations.RunPython(fill, migrations.RunPython.noop)]
