from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
import re
import uuid
from urllib.parse import parse_qs, urlparse

from django.db import models
from django.utils.text import slugify


def _unique_slug(model, text, current_pk=None, fallback="item"):
    """slugify(text), with -2, -3... added if another row already uses it."""
    base = (slugify(text) or fallback)[:70]
    slug, n = base, 2
    while model.objects.filter(slug=slug).exclude(pk=current_pk).exists():
        slug, n = f"{base}-{n}", n + 1
    return slug

phone_validator = RegexValidator(r"^\+?\d{10,15}$", "Enter 10 to 15 digits, optionally starting with +.")


class Package(models.Model):
    KIND = [("umrah", "Umrah"), ("hajj", "Hajj")]
    STATUS = [("draft", "Draft"), ("open", "Open"), ("sold_out", "Sold out"), ("completed", "Completed")]
    METHOD = [("walking", "Walking route"), ("straight", "Straight line"), ("unverified", "Approximate, route not verified")]
    kind = models.CharField(max_length=10, choices=KIND)
    title = models.CharField(max_length=160)
    departure_date = models.DateField(null=True, blank=True)
    return_date = models.DateField(null=True, blank=True, help_text="Umrah: the day the group flies back.")
    duration_days = models.PositiveIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(120)])
    hotel_name = models.CharField(max_length=160, blank=True)
    distance_m = models.PositiveIntegerField(null=True, blank=True)
    distance_method = models.CharField(max_length=12, choices=METHOD, default="unverified")
    price_bdt = models.DecimalField(max_digits=12, decimal_places=0, null=True, blank=True, validators=[MinValueValidator(0)])
    seats_remaining = models.PositiveIntegerField(null=True, blank=True, help_text="Only fill if tracked accurately")
    offer_deadline = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=STATUS, default="draft")
    featured = models.BooleanField(default=False)
    last_verified = models.DateField(null=True, blank=True)
    # --- Hajj programme details (the website's package pages read these) ---
    CATEGORY = [("shifting", "Shifting"), ("non_shifting", "Non-shifting")]
    DURATION = [("long", "Long"), ("short", "Short")]
    PERIOD = [("awal", "Awal Fatra (early)"), ("akhir", "Akhir Fatra (late)")]
    HAJJ_MOVE = [("", "Not stated"), ("no", "No hotel move on the Hajj days"), ("yes", "A move is needed on the Hajj days")]
    slug = models.SlugField(max_length=80, unique=True, null=True, blank=True, help_text="Used in the web address. Leave empty to create it from the title.")
    category = models.CharField(max_length=14, choices=CATEGORY, blank=True, help_text="Shifting: Awal or Akhir Fatra, then Exclusive or Zone based, with a second stay. Non-shifting: long or short, zone based, one stay.")
    is_exclusive = models.BooleanField(default=False, help_text="Shifting packages only: an Exclusive package (fixed premium hotels, always long). Leave off for Zone based packages.")
    duration_type = models.CharField(max_length=5, choices=DURATION, blank=True, help_text="Exclusive packages are always long.")
    travel_period = models.CharField(max_length=5, choices=PERIOD, blank=True, help_text="Shifting packages only. Leave empty for Exclusive and Non-shifting.")
    needs_second_stay = models.BooleanField(default=False, help_text="Set automatically: true only for Shifting packages.")
    flight_window = models.CharField(max_length=120, blank=True, help_text="e.g. 1/7 Dhul Qadah – 15/19 Dhul Hijjah")
    makkah_min_m = models.PositiveIntegerField(null=True, blank=True)
    makkah_max_m = models.PositiveIntegerField(null=True, blank=True, help_text="Leave empty if there is no separate Makkah hotel")
    madinah_min_m = models.PositiveIntegerField(null=True, blank=True)
    madinah_max_m = models.PositiveIntegerField(null=True, blank=True)
    aziziyah_nights = models.PositiveIntegerField(default=0)
    makkah_hotels_text = models.CharField(max_length=300, blank=True)
    madinah_hotels_text = models.CharField(max_length=300, blank=True)
    second_stay_hotels_text = models.CharField(max_length=300, blank=True, help_text="Shifting only: the hotel(s) of the second stay.")
    second_stay_distance_m = models.PositiveIntegerField(null=True, blank=True, help_text="Shifting only: metres from the Haram to the second stay.")
    second_stay_distance_method = models.CharField(max_length=12, choices=METHOD, default="unverified")
    transport_details = models.TextField(blank=True, max_length=600, help_text="Transport between stays (Shifting) or during the stay (Non-shifting).")
    baggage_rules = models.TextField(blank=True, max_length=600, help_text="Baggage rules, mainly for Shifting packages that move between hotels.")
    hajj_days_move = models.CharField(max_length=3, choices=HAJJ_MOVE, blank=True, help_text="Does the pilgrim change hotel on the Hajj days? Leave 'Not stated' if unknown. The website never says 'no move' unless this is set to No.")
    prices = models.JSONField(default=dict, blank=True, help_text='Price per person by people-per-room, e.g. {"4": 970000, "3": 1310000}')
    summary = models.TextField(blank=True, max_length=600)
    # --- Umrah package details (kind "umrah"; Hajj packages leave these empty) ---
    makkah_nights = models.PositiveIntegerField(default=0, validators=[MaxValueValidator(60)])
    madinah_nights = models.PositiveIntegerField(default=0, validators=[MaxValueValidator(60)])
    inclusions = models.TextField(blank=True, max_length=1500, help_text="What the price includes, one item per line (e.g. Return flight, Umrah visa, Hotel breakfast).")
    stay_details = models.TextField(blank=True, max_length=1500, help_text="Stay plan, one line each (e.g. Makkah: 18/20 days before Hajj…). Shown on the package page and in the finder result.")
    sort_order = models.PositiveIntegerField(default=0, help_text="Smaller numbers are shown first")
    created_at = models.DateTimeField(auto_now_add=True, null=True)
    updated_at = models.DateTimeField(auto_now=True, null=True)

    class Meta:
        ordering = ["sort_order", "departure_date", "id"]
        indexes = [models.Index(fields=["kind", "status"])]

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = _unique_slug(Package, self.title, self.pk, "package")
        super().save(*args, **kwargs)

    def __str__(self):
        return self.title


def default_tours():
    """The additional tours offered on "Customize Umrah" until staff change the list in the admin panel (prices start empty = "price on request")."""
    return [{"id": i, "name": n, "note": "", "price": 0, "published": True}
            for i, n in (("taif", "Taif city tour"), ("jeddah", "Jeddah city tour"), ("badr", "Badr city tour"))]


class UmrahPricing(models.Model):
    """One row only. The prices behind the "Customize Umrah" estimator, set by staff in the admin panel.

    `values` maps a price key to a number, e.g. {"air.eco_stop": 78000, "fixed.govt": 9500, "pct.service": 6}.
    The keys are defined by the website (frontend/src/data.js); anything not set here counts as 0.
    """
    values = models.JSONField(default=dict, blank=True)
    # Additional tours: [{"id", "name", "note", "price" (taka per person), "published"}]. Staff add, edit and remove them in the admin panel.
    tours = models.JSONField(default=default_tours, blank=True)
    updated_at = models.DateTimeField(auto_now=True, null=True)

    class Meta:
        verbose_name = "Umrah pricing"
        verbose_name_plural = "Umrah pricing"

    @classmethod
    def load(cls):
        return cls.objects.order_by("id").first() or cls()

    def __str__(self):
        return "Umrah pricing"


class Hotel(models.Model):
    CITY = [("Makkah", "Makkah"), ("Madinah", "Madinah")]
    slug = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=160)
    city = models.CharField(max_length=10, choices=CITY)
    stars = models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(5)])
    distance_m = models.PositiveIntegerField(null=True, blank=True, help_text="Metres to the Haram / Masjid an-Nabawi. Leave empty until measured.")
    distance_method = models.CharField(max_length=12, choices=Package.METHOD, default="unverified")
    address = models.CharField(max_length=250, blank=True)
    last_verified = models.DateField(null=True, blank=True, help_text="When the distance and details were last checked")
    lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True, validators=[MinValueValidator(-90), MaxValueValidator(90)])
    lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True, validators=[MinValueValidator(-180), MaxValueValidator(180)])
    website = models.URLField(blank=True, help_text="Official hotel website (https://...)")
    photos = models.JSONField(default=list, blank=True, help_text="List of image addresses")
    match_text = models.CharField(max_length=160, blank=True, help_text="Text to look for in a package's hotel list, if different from the name (e.g. Mövenpick)")
    published = models.BooleanField(default=True, help_text="Untick to hide from the website")
    sort_order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True, null=True)
    updated_at = models.DateTimeField(auto_now=True, null=True)

    class Meta:
        ordering = ["sort_order", "name"]
        indexes = [models.Index(fields=["city", "published"])]

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = _unique_slug(Hotel, self.name, self.pk, "hotel")
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name} ({self.city})"


class Enquiry(models.Model):
    STATUS = [("new", "New"), ("contacted", "Contacted"), ("quoted", "Quoted"), ("closed", "Closed")]
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=30, validators=[phone_validator])
    email = models.EmailField(blank=True)
    kind = models.CharField(max_length=10, choices=Package.KIND, default="umrah")
    package = models.ForeignKey(Package, null=True, blank=True, on_delete=models.SET_NULL)
    message = models.TextField(blank=True, max_length=2000)
    status = models.CharField(max_length=10, choices=STATUS, default="new")
    admin_note = models.TextField(blank=True, help_text="Private note for staff. Never shown on the website.")
    # An Umrah quotation PDF the visitor sent from the customizer (with their name and phone above). Never shown publicly.
    quotation_ref = models.CharField(max_length=40, blank=True)
    quotation_pdf = models.BinaryField(null=True, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True, null=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "enquiries"
        indexes = [models.Index(fields=["status", "-created_at"])]

    def __str__(self):
        return f"{self.name} ({self.phone})"


class Appointment(models.Model):
    STATUS = [("new", "New"), ("pending", "Pending confirmation"), ("confirmed", "Confirmed"),
              ("completed", "Completed"), ("cancelled", "Cancelled"), ("no_show", "No-show")]
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=30, validators=[phone_validator])
    kind = models.CharField(max_length=10, choices=Package.KIND, default="umrah")
    consultation_type = models.CharField(max_length=60, blank=True)
    preferred_at = models.DateTimeField()
    travellers = models.PositiveIntegerField(default=1, validators=[MinValueValidator(1), MaxValueValidator(50)])
    message = models.TextField(blank=True, max_length=2000)
    status = models.CharField(max_length=10, choices=STATUS, default="new")
    admin_note = models.TextField(blank=True, help_text="Private note for staff. Never shown on the website.")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True, null=True)

    class Meta:
        ordering = ["preferred_at"]
        indexes = [models.Index(fields=["status", "preferred_at"])]

    def __str__(self):
        return f"{self.name} @ {self.preferred_at:%Y-%m-%d %H:%M}"


class Review(models.Model):
    name = models.CharField(max_length=80)
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    text = models.TextField(max_length=1500)
    approved = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["approved", "-created_at"])]

    def __str__(self):
        return f"{self.name}: {self.rating}/5"


class ImportMarker(models.Model):
    """Remembers that the brochure data was imported once, so a restart never brings back rows staff deleted."""
    name = models.CharField(max_length=40, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


_YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def youtube_id(url):
    """The 11-character video id from a YouTube link, or "" if it is not a YouTube video link."""
    try:
        u = urlparse((url or "").strip())
    except ValueError:
        return ""
    host = (u.hostname or "").lower().removeprefix("www.").removeprefix("m.")
    if u.scheme != "https" or host not in ("youtube.com", "youtube-nocookie.com", "youtu.be"):
        return ""
    if host == "youtu.be":
        cand = u.path.strip("/").split("/")[0]
    elif u.path == "/watch":
        cand = (parse_qs(u.query).get("v") or [""])[0]
    else:
        parts = [p for p in u.path.split("/") if p]
        cand = parts[1] if len(parts) > 1 and parts[0] in ("embed", "shorts", "live", "v") else ""
    return cand if _YT_ID.match(cand) else ""


class Post(models.Model):
    """Blog: written articles and YouTube videos."""
    KIND = [("article", "Written article"), ("video", "YouTube video")]
    kind = models.CharField(max_length=7, choices=KIND, default="article")
    title = models.CharField(max_length=200)
    slug = models.SlugField(max_length=80, unique=True, blank=True)
    summary = models.CharField(max_length=300, blank=True)
    body = models.TextField(blank=True, max_length=30000, help_text="Plain text. A blank line starts a new paragraph.")
    cover_url = models.CharField(max_length=500, blank=True, help_text="Optional picture address (https://… or /file.jpg)")
    youtube_url = models.URLField(blank=True, help_text="For videos: the YouTube link")
    published = models.BooleanField(default=False)
    published_at = models.DateField(null=True, blank=True, help_text="Shown on the site; newest first")
    created_at = models.DateTimeField(auto_now_add=True, null=True)
    updated_at = models.DateTimeField(auto_now=True, null=True)

    class Meta:
        ordering = ["-published_at", "-id"]
        indexes = [models.Index(fields=["published", "kind"])]

    @property
    def youtube_video_id(self):
        return youtube_id(self.youtube_url)

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = _unique_slug(Post, self.title, self.pk, "post")
        super().save(*args, **kwargs)

    def __str__(self):
        return self.title


class Achievement(models.Model):
    """Numbers and certifications shown on the home page. Only what staff enter is shown."""
    value = models.CharField(max_length=30, blank=True, help_text="Optional big number or word, e.g. 5,000+ or 15 years")
    title = models.CharField(max_length=200)
    note = models.TextField(max_length=1500, blank=True, help_text="Optional longer text")
    image_url = models.CharField(max_length=500, blank=True, help_text="Optional picture address (https://… or /images/…)")
    published = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "id"]

    def __str__(self):
        return f"{self.value} {self.title}"


class UploadedImage(models.Model):
    """A picture staff uploaded from their computer (blog covers). Stored in the database so it survives restarts,
    redeploys and backups on any host, with no file storage to set up."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    data = models.BinaryField()
    content_type = models.CharField(max_length=20)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.id} ({self.content_type})"


class TrustLicence(models.Model):
    """One row only. The licence details shown in the Trust Centre, on the home page and on quotation PDFs."""
    number = models.CharField(max_length=80, blank=True, help_text="e.g. HAB-1234")
    authority = models.CharField(max_length=160, blank=True, help_text="Who issued it")
    valid_until = models.CharField(max_length=60, blank=True, help_text="e.g. 31 Dec 2027")
    verify_url = models.CharField(max_length=500, blank=True, help_text="Official directory page, must start with https://")
    updated_at = models.DateTimeField(auto_now=True, null=True)

    class Meta:
        verbose_name = "Trust Centre licence"
        verbose_name_plural = "Trust Centre licence"

    @classmethod
    def load(cls):
        return cls.objects.order_by("id").first() or cls.objects.create()

    def __str__(self):
        return f"Licence {self.number or '(not set)'}"


class TrustPolicy(models.Model):
    """A written policy in the Trust Centre (booking, cancellation, refund, privacy ...). Blank paragraphs = a line break."""
    title = models.CharField(max_length=120)
    body = models.TextField(max_length=6000, blank=True, help_text="Leave a blank line between paragraphs")
    published = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "id"]
        verbose_name_plural = "Trust Centre policies"

    def __str__(self):
        return self.title


class TrustPerson(models.Model):
    """A Shariah board member or a team member shown in the Trust Centre."""
    GROUP = [("board", "Shariah board"), ("team", "Team")]
    group = models.CharField(max_length=5, choices=GROUP, default="team")
    name = models.CharField(max_length=120)
    role = models.CharField(max_length=120, blank=True)
    bio = models.TextField(max_length=1000, blank=True)
    photo_url = models.CharField(max_length=500, blank=True, help_text="Optional picture address (https://… or /images/…)")
    published = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["group", "sort_order", "id"]
        verbose_name_plural = "Trust Centre people"

    def __str__(self):
        return f"{self.name} ({self.group})"
