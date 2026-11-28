"""Public API used by the website (/api/...). No login needed; abuse is limited by throttling and validation."""
import re
from datetime import timedelta

from django.conf import settings
from django.http import Http404, HttpResponse, JsonResponse
from django.utils import timezone
from rest_framework import generics, serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView, exception_handler as drf_exception_handler

from . import notifications, whatsapp
from .models import Achievement, Appointment, Enquiry, Hotel, Package, Post, Review, TrustLicence, TrustPerson, TrustPolicy, UmrahPricing, UploadedImage

PHONE_RE = re.compile(r"^\+?\d{10,15}$")


def exception_handler(exc, context):
    """Always answer with JSON, and never leak a stack trace."""
    return drf_exception_handler(exc, context)


def healthz(request):
    """Used by the hosting platform to check the app is alive."""
    return JsonResponse({"status": "ok"})


def image_view(request, pk):
    """GET /api/images/<uuid>/ : a picture uploaded in the admin panel. The id is random and never changes the picture."""
    img = UploadedImage.objects.filter(pk=pk).first()
    if not img:
        raise Http404
    resp = HttpResponse(bytes(img.data), content_type=img.content_type)
    resp["Cache-Control"] = "public, max-age=31536000, immutable"
    resp["X-Content-Type-Options"] = "nosniff"
    resp["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return resp


# ------------------------------------------------------------------ throttles
class FormThrottle(AnonRateThrottle):
    scope = "public_form"  # spam protection for everything visitors can submit


class ReadThrottle(AnonRateThrottle):
    scope = "public_read"


# ------------------------------------------------------------------ serializers
def clean_phone(value):
    value = re.sub(r"[\s\-()]", "", value or "")
    if not PHONE_RE.match(value):
        raise serializers.ValidationError("Enter a phone number with 10 to 15 digits, for example 01712345678.")
    return value


class CleanTextMixin:
    """Trim whitespace and reject names/messages that are empty after trimming."""

    def validate_name(self, value):
        value = " ".join(value.split())
        if len(value) < 2:
            raise serializers.ValidationError("Please enter your name.")
        return value

    def validate_phone(self, value):
        return clean_phone(value)


class PhoneField(serializers.CharField):
    """Accepts '01712 345678' / '+880-1712-345678' and stores digits only (cleaned before validation)."""

    def __init__(self, **kw):
        super().__init__(max_length=30, **kw)


class PackageSerializer(serializers.ModelSerializer):
    class Meta:
        model = Package
        fields = [
            "id", "kind", "title", "departure_date", "return_date", "duration_days", "hotel_name", "distance_m",
            "distance_method", "price_bdt", "seats_remaining", "offer_deadline", "status", "featured", "last_verified",
            "slug", "category", "is_exclusive", "duration_type", "travel_period", "needs_second_stay", "flight_window", "makkah_min_m", "makkah_max_m", "madinah_min_m", "madinah_max_m",
            "makkah_nights", "madinah_nights", "inclusions", "aziziyah_nights", "makkah_hotels_text", "madinah_hotels_text", "prices", "summary", "stay_details", "sort_order",
            "second_stay_hotels_text", "second_stay_distance_m", "second_stay_distance_method", "transport_details", "baggage_rules", "hajj_days_move",
        ]


class HotelSerializer(serializers.ModelSerializer):
    class Meta:
        model = Hotel
        fields = ["id", "slug", "name", "city", "stars", "distance_m", "distance_method", "lat", "lng", "website", "photos", "match_text", "address", "last_verified", "sort_order"]


class EnquirySerializer(CleanTextMixin, serializers.ModelSerializer):
    phone = PhoneField()
    package = serializers.PrimaryKeyRelatedField(
        queryset=Package.objects.exclude(status="draft"), required=False, allow_null=True
    )
    website = serializers.CharField(write_only=True, required=False, allow_blank=True)  # honeypot, see create()

    class Meta:
        model = Enquiry
        fields = ["name", "phone", "email", "kind", "package", "message", "website"]

    def create(self, validated_data):
        validated_data.pop("website", None)
        return super().create(validated_data)


class AppointmentSerializer(CleanTextMixin, serializers.ModelSerializer):
    phone = PhoneField()
    website = serializers.CharField(write_only=True, required=False, allow_blank=True)  # honeypot

    class Meta:
        model = Appointment
        fields = ["name", "phone", "kind", "consultation_type", "preferred_at", "travellers", "message", "website"]

    def validate_preferred_at(self, value):
        now = timezone.now()
        if value < now + timedelta(minutes=settings.BOOKING_MIN_NOTICE_MINUTES):
            raise serializers.ValidationError("Please choose a time in the future.")
        if value > now + timedelta(days=settings.BOOKING_MAX_DAYS_AHEAD):
            raise serializers.ValidationError(f"Appointments can be booked up to {settings.BOOKING_MAX_DAYS_AHEAD} days ahead.")
        return value

    def validate(self, attrs):
        dup = Appointment.objects.filter(phone=attrs["phone"], preferred_at=attrs["preferred_at"]).exclude(
            status__in=["cancelled", "no_show"]
        )
        if dup.exists():
            raise serializers.ValidationError({"preferred_at": "You already requested this time. We will contact you to confirm."})
        return attrs

    def create(self, validated_data):
        validated_data.pop("website", None)
        return super().create(validated_data)


class ReviewSerializer(serializers.ModelSerializer):
    """Public, read-only. Reviews are written by staff in the admin panel (see admin_api.ReviewAdminSerializer)."""

    class Meta:
        model = Review
        fields = ["id", "name", "rating", "text", "created_at"]
        read_only_fields = fields


class HoneypotCreateMixin:
    """Bots fill every field, including the hidden `website` one. Pretend it worked and save nothing."""

    on_created = None

    def create(self, request, *args, **kwargs):
        if str(request.data.get("website", "")).strip():
            return Response({}, status=status.HTTP_201_CREATED)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        obj = serializer.save()
        if self.on_created:
            self.on_created(obj)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class PackageList(generics.ListAPIView):
    """GET /api/packages/?kind=umrah|hajj&status=open&featured=1  ->  plain JSON array. Drafts are never public."""

    serializer_class = PackageSerializer
    throttle_classes = [ReadThrottle]
    pagination_class = None

    def get_queryset(self):
        qs = Package.objects.exclude(status="draft")
        q = self.request.query_params
        kind, st = q.get("kind"), q.get("status")
        if kind in dict(Package.KIND):
            qs = qs.filter(kind=kind)
        if st in dict(Package.STATUS) and st != "draft":
            qs = qs.filter(status=st)
        if q.get("featured", "").lower() in {"1", "true", "yes"}:
            qs = qs.filter(featured=True)
        return qs


class PostListSerializer(serializers.ModelSerializer):
    youtube_id = serializers.CharField(source="youtube_video_id", read_only=True)

    class Meta:
        model = Post
        fields = ["id", "kind", "title", "slug", "summary", "cover_url", "youtube_id", "published_at"]


class PostDetailSerializer(PostListSerializer):
    class Meta(PostListSerializer.Meta):
        fields = PostListSerializer.Meta.fields + ["body"]


class PostList(generics.ListAPIView):
    """GET /api/posts/?kind=article|video  ->  published posts (no body text)."""
    serializer_class = PostListSerializer
    throttle_classes = [ReadThrottle]
    pagination_class = None

    def get_queryset(self):
        qs = Post.objects.filter(published=True)
        kind = self.request.query_params.get("kind")
        return qs.filter(kind=kind) if kind in dict(Post.KIND) else qs


class PostDetail(generics.RetrieveAPIView):
    serializer_class = PostDetailSerializer
    throttle_classes = [ReadThrottle]
    lookup_field = "slug"
    queryset = Post.objects.filter(published=True)


class AchievementList(generics.ListAPIView):
    class _S(serializers.ModelSerializer):
        class Meta:
            model = Achievement
            fields = ["id", "value", "title", "note", "image_url"]

    serializer_class = _S
    throttle_classes = [ReadThrottle]
    pagination_class = None
    queryset = Achievement.objects.filter(published=True)


class HotelList(generics.ListAPIView):
    """GET /api/hotels/?city=Makkah  ->  plain JSON array of published hotels."""

    serializer_class = HotelSerializer
    throttle_classes = [ReadThrottle]
    pagination_class = None

    def get_queryset(self):
        qs = Hotel.objects.filter(published=True)
        city = self.request.query_params.get("city")
        return qs.filter(city=city) if city in dict(Hotel.CITY) else qs


class UmrahPricingView(generics.GenericAPIView):
    """GET /api/umrah-pricing/  ->  {"values": {"air.eco_stop": 78000, ...}, "tours": [{"id", "name", "note", "price"}]}. Keys staff never set are simply absent (= 0)."""

    throttle_classes = [ReadThrottle]
    serializer_class = serializers.Serializer

    def get(self, request):
        row = UmrahPricing.load()
        tours = [{k: t.get(k) for k in ("id", "name", "note", "price")} for t in (row.tours or []) if t.get("published", True)]
        return Response({"values": row.values or {}, "tours": tours})


class EnquiryCreate(HoneypotCreateMixin, generics.CreateAPIView):
    serializer_class = EnquirySerializer
    throttle_classes = [FormThrottle]
    on_created = staticmethod(notifications.new_enquiry)


class QuotationCreate(APIView):
    """POST /api/quotations/ (multipart): a visitor sends the Umrah quotation PDF from the customizer, with their name and phone.
    It is saved as an enquiry (so staff see it in the Inbox with the PDF attached) and forwarded to the company WhatsApp when that is set up."""

    throttle_classes = [FormThrottle]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        if str(request.data.get("website", "")).strip():
            return Response({}, status=status.HTTP_201_CREATED)  # honeypot
        errors = {}
        name = (request.data.get("name") or "").strip()
        if len(name) < 2:
            errors["name"] = "Please enter your name."
        try:
            phone = clean_phone(request.data.get("phone"))
        except serializers.ValidationError as e:
            phone, errors["phone"] = "", e.detail[0]
        pdf = request.FILES.get("pdf")
        data = b""
        if not pdf:
            errors["pdf"] = "The quotation PDF is missing."
        elif pdf.size > settings.QUOTATION_PDF_MAX_BYTES:
            errors["pdf"] = "The PDF is too large."
        else:
            data = pdf.read()
            if not data.startswith(b"%PDF-"):
                errors["pdf"] = "That file is not a PDF."
        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)
        ref = re.sub(r"[^A-Za-z0-9-]", "", str(request.data.get("ref", "")))[:40]
        summary = str(request.data.get("message", "")).strip()[:1500]
        e = Enquiry.objects.create(name=name[:120], phone=phone, kind="umrah", quotation_ref=ref, quotation_pdf=data,
                                   message=f"Umrah quotation PDF {ref}".strip() + (f"\n{summary}" if summary else ""))
        notifications.new_enquiry(e)
        whatsapp.forward_quotation(e)
        return Response({"ref": ref}, status=status.HTTP_201_CREATED)


class AppointmentCreate(HoneypotCreateMixin, generics.CreateAPIView):
    serializer_class = AppointmentSerializer
    throttle_classes = [FormThrottle]
    on_created = staticmethod(notifications.new_appointment)


class ReviewList(generics.ListAPIView):
    """GET lists published reviews only. There is no public POST: only staff write reviews (/api/manage/reviews/)."""

    serializer_class = ReviewSerializer
    throttle_classes = [ReadThrottle]
    pagination_class = None

    def get_queryset(self):
        return Review.objects.filter(approved=True)


class TrustView(APIView):
    """GET /api/trust/ : everything on the Trust Centre page, written by staff in the admin panel. Hidden items are never sent."""

    throttle_classes = [ReadThrottle]

    def get(self, request):
        lic = TrustLicence.objects.order_by("id").first()
        people = list(TrustPerson.objects.filter(published=True).values("id", "group", "name", "role", "bio", "photo_url"))
        return Response({
            "licence": {"number": lic.number, "authority": lic.authority, "valid_until": lic.valid_until, "verify_url": lic.verify_url} if lic
                       else {"number": "", "authority": "", "valid_until": "", "verify_url": ""},
            "policies": list(TrustPolicy.objects.filter(published=True).values("id", "title", "body")),
            "board": [p for p in people if p["group"] == "board"],
            "team": [p for p in people if p["group"] == "team"],
        })
