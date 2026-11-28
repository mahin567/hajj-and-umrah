"""Copy the Hajj packages and hotels that used to be hard-coded in the website into the database.

    python manage.py import_site_data            # first run: import. Later runs do nothing.
    python manage.py import_site_data --update   # re-import: add missing rows and reset matching rows to the brochure values

It imports only once per database, so a restart or redeploy never brings back packages or hotels that staff
deleted, and never overwrites their edits. Rows are matched by slug. Data lives in core/seed_data/*.json.
"""
import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from core.models import Hotel, ImportMarker, Package

DATA = Path(__file__).resolve().parents[2] / "seed_data"


def _load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


class Command(BaseCommand):
    help = "Import the brochure's Hajj packages and hotels into the database (idempotent)."

    def add_arguments(self, parser):
        parser.add_argument("--update", action="store_true", help="overwrite existing imported rows with the original values")

    @transaction.atomic
    def handle(self, *args, **opts):
        for model, rows in ((Package, _load("packages.json")), (Hotel, _load("hotels.json"))):
            name = model.__name__.lower()
            if ImportMarker.objects.filter(name=name).exists() and not opts["update"]:
                self.stdout.write(f"{model.__name__}: already imported earlier, nothing to do.")
                continue
            made = updated = kept = 0
            for row in rows:
                row = dict(row)
                slug = row.pop("slug")
                obj = model.objects.filter(slug=slug).first()
                if obj is None:
                    model.objects.create(slug=slug, **row)
                    made += 1
                elif opts["update"]:
                    for k, v in row.items():
                        setattr(obj, k, v)
                    obj.save()
                    updated += 1
                else:
                    kept += 1
            ImportMarker.objects.get_or_create(name=name)
            self.stdout.write(f"{model.__name__}: {made} added, {updated} updated, {kept} left as they are.")
