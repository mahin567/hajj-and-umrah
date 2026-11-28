"""Add one review and publish it (approved) straight away.

    python manage.py add_review                      # adds the built-in SAMPLE review
    python manage.py add_review --name "Rahim U." --rating 5 --text "Their real words here"

With no options it adds a clearly named sample, so you can see how a published review looks on the site.
Delete the sample in the admin panel (Reviews) before the site goes live, and add real customers' reviews instead.
Only publish reviews that a real customer gave you.
"""
from django.core.management.base import BaseCommand, CommandError

from core.models import Review

SAMPLE_NAME = "Sample customer"
SAMPLE_TEXT = (
    "The team explained every step of our Umrah in simple Bangla, from the visa to the hotel near the Haram. "
    "Transport was on time in Makkah and Madinah, and our guide stayed with the family the whole trip. "
    "We always knew who to call, and there were no surprise costs."
)


class Command(BaseCommand):
    help = "Create one approved (published) review."

    def add_arguments(self, parser):
        parser.add_argument("--name", default=SAMPLE_NAME)
        parser.add_argument("--rating", type=int, default=5)
        parser.add_argument("--text", default=SAMPLE_TEXT)

    def handle(self, *args, **o):
        if not 1 <= o["rating"] <= 5:
            raise CommandError("--rating must be 1 to 5.")
        if len(o["name"]) > 80 or len(o["text"]) > 1500:
            raise CommandError("Name is up to 80 characters and the review up to 1500.")
        r, made = Review.objects.get_or_create(name=o["name"], text=o["text"], defaults=dict(rating=o["rating"], approved=True))
        if not made and not r.approved:
            r.approved = True
            r.save(update_fields=["approved"])
        self.stdout.write(self.style.SUCCESS(f"{'Added and published' if made else 'Already exists, now published'}: {r}"))
