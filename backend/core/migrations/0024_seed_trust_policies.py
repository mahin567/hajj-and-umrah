from django.db import migrations

# The four policies the Trust Centre had before it became editable in the admin panel. Only added when there are none.
POLICIES = [
    ("Booking policy", "Prices on this website are estimates. A written, confirmed quotation is given after we confirm availability."),
    ("Cancellation policy", ""),
    ("Refund policy", ""),
    ("Privacy policy", "When you use our enquiry or appointment forms, we receive what you type (for example your name, phone number and message) so our team can reply to you.\n\nPlease do not send passport, card or bank numbers through these forms.\n\nAt the moment this website does not run analytics or advertising trackers."),
]


def seed(apps, schema_editor):
    Policy = apps.get_model("core", "TrustPolicy")
    if Policy.objects.exists():
        return
    for i, (title, body) in enumerate(POLICIES):
        Policy.objects.create(title=title, body=body, sort_order=i)


class Migration(migrations.Migration):
    dependencies = [("core", "0023_trust_centre")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
