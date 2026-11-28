"""Optional: forward a visitor's quotation PDF to the company WhatsApp number through the WhatsApp Business Cloud API.

OFF unless all three settings exist (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_NOTIFY_TO). The quotation is always saved in the
admin Inbox first, so a WhatsApp problem can never lose it. Failures are only logged.
Meta's rule: a business can send a free-form document only to a number that wrote to the business in the last 24 hours; otherwise an
approved message template is needed. Set this up in Meta Business Manager first. (Not tested against Meta's live servers here.)
"""
import json
import logging
import threading
import urllib.request
import uuid

from django.conf import settings
from django.db import transaction

log = logging.getLogger(__name__)
GRAPH = "https://graph.facebook.com/v20.0"


def enabled():
    return bool(settings.WHATSAPP_TOKEN and settings.WHATSAPP_PHONE_NUMBER_ID and settings.WHATSAPP_NOTIFY_TO)


def _call(url, data, content_type):
    req = urllib.request.Request(url, data=data, method="POST", headers={"Authorization": f"Bearer {settings.WHATSAPP_TOKEN}", "Content-Type": content_type})
    with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 - fixed https URL
        return json.loads(r.read() or b"{}")


def _send(pdf, filename, caption):
    boundary = uuid.uuid4().hex
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n'.encode(),
             f'--{boundary}\r\nContent-Disposition: form-data; name="type"\r\n\r\napplication/pdf\r\n'.encode(),
             f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\nContent-Type: application/pdf\r\n\r\n'.encode(), pdf,
             f"\r\n--{boundary}--\r\n".encode()]
    media = _call(f"{GRAPH}/{settings.WHATSAPP_PHONE_NUMBER_ID}/media", b"".join(parts), f"multipart/form-data; boundary={boundary}")
    body = {"messaging_product": "whatsapp", "to": settings.WHATSAPP_NOTIFY_TO, "type": "document",
            "document": {"id": media["id"], "filename": filename, "caption": caption[:1000]}}
    _call(f"{GRAPH}/{settings.WHATSAPP_PHONE_NUMBER_ID}/messages", json.dumps(body).encode(), "application/json")


def forward_quotation(enquiry):
    """Send the PDF with the customer's name and phone as the caption. Runs after the database commit, in the background."""
    if not enabled() or not enquiry.quotation_pdf:
        return
    pdf, filename = bytes(enquiry.quotation_pdf), f"Umrah-quotation-{enquiry.quotation_ref or enquiry.pk}.pdf"
    caption = f"Umrah quotation\nName: {enquiry.name}\nPhone: {enquiry.phone}\nRef: {enquiry.quotation_ref or '-'}"

    def run():
        try:
            _send(pdf, filename, caption)
        except Exception:  # noqa: BLE001 - never lose the enquiry because WhatsApp is down
            log.exception("Could not forward quotation %s to WhatsApp", enquiry.pk)

    transaction.on_commit(lambda: threading.Thread(target=run, daemon=True).start())
