"""Private API for the React admin panel (/api/manage/...).

Everything here needs a staff account. Sign in with POST /api/manage/login/ to get a token,
then send it as  Authorization: Token <key>.  The public website never calls these endpoints.
Tokens expire after ADMIN_TOKEN_TTL_HOURS (default 12).
"""
import csv
import re
from datetime import timedelta

from django.conf import settings
import uuid

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import BooleanField, ExpressionWrapper, Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import exceptions, mixins, permissions, serializers, viewsets
from rest_framework.authentication import TokenAuthentication
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .security import LOCKED_MESSAGE, clear_failures, client_ip, is_locked, record_failure
from .models import Achievement, Appointment, Enquiry, Hotel, Package, Post, Review, TrustLicence, TrustPerson, TrustPolicy, UmrahPricing, UploadedImage, youtube_id


class ExpiringTokenAuthentication(TokenAuthentication):
    def authenticate_credentials(self, key):
        user, token = super().authenticate_credentials(key)
        if token.created < timezone.now() - timedelta(hours=settings.ADMIN_TOKEN_TTL_HOURS):
            token.delete()
            raise exceptions.AuthenticationFailed("Session expired. Please sign in again.")
        return user, token


STAFF = {"authentication_classes": [ExpiringTokenAuthentication], "permission_classes": [permissions.IsAdminUser]}


class StaffMixin:
    authentication_classes = STAFF["authentication_classes"]
    permission_classes = STAFF["permission_classes"]


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "admin_login"  # slows down password guessing

    def post(self, request):
        username, ip = str(request.data.get("username", "")), client_ip(request)
        if is_locked(ip, username):
            return Response({"detail": LOCKED_MESSAGE}, status=429)
        user = authenticate(username=username, password=str(request.data.get("password", "")))
        if not user or not user.is_staff or not user.is_active:
            record_failure(ip, username)
            return Response({"detail": "Wrong username or password."}, status=400)
        clear_failures(ip, username)
        Token.objects.filter(user=user).delete()  # fresh token on every sign-in, so old ones stop working
        token = Token.objects.create(user=user)
        return Response({"token": token.key, "username": user.get_username(), "is_superuser": user.is_superuser})


class LogoutView(StaffMixin, APIView):
    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=204)


class MeView(StaffMixin, APIView):
    def get(self, request):
        return Response({"username": request.user.get_username(), "is_superuser": request.user.is_superuser})


# ------------------------------------------------------------------ staff accounts (full admins only)
class IsFullAdmin(permissions.BasePermission):
    """Only a full admin (superuser) may create, change or remove staff accounts."""
    message = "Only a full admin can manage users."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.is_active and u.is_staff and u.is_superuser)


def _other_full_admins(excluding_pk):
    return get_user_model().objects.filter(is_superuser=True, is_active=True, is_staff=True).exclude(pk=excluding_pk).exists()


class StaffUserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, allow_blank=True, trim_whitespace=False, max_length=128, style={"input_type": "password"})

    class Meta:
        model = get_user_model()
        fields = ["id", "username", "email", "is_active", "is_superuser", "last_login", "date_joined", "password"]
        read_only_fields = ["id", "last_login", "date_joined"]

    def validate_username(self, value):
        value = value.strip()
        if not re.fullmatch(r"[\w.@+-]{3,150}", value):
            raise serializers.ValidationError("Use 3 or more letters, numbers or . @ + - _ (no spaces).")
        if get_user_model().objects.filter(username__iexact=value).exclude(pk=getattr(self.instance, "pk", None)).exists():
            raise serializers.ValidationError("This username is already taken.")
        return value

    def validate_email(self, value):
        return (value or "").strip().lower()

    def validate(self, attrs):
        me = self.context["request"].user
        password = attrs.get("password", "")
        if self.instance is None and not password:
            raise serializers.ValidationError({"password": "Choose a password for this person."})
        if password:
            try:
                validate_password(password, self.instance or get_user_model()(username=attrs.get("username", ""), email=attrs.get("email", "")))
            except DjangoValidationError as e:
                raise serializers.ValidationError({"password": list(e.messages)})
        if self.instance is not None:
            active = attrs.get("is_active", self.instance.is_active)
            full = attrs.get("is_superuser", self.instance.is_superuser)
            if self.instance.pk == me.pk and not (active and full):
                raise serializers.ValidationError({"detail": "You cannot disable your own account or remove your own full-admin rights."})
            if self.instance.is_superuser and self.instance.is_active and not (active and full) and not _other_full_admins(self.instance.pk):
                raise serializers.ValidationError({"detail": "There must always be at least one active full admin."})
        return attrs

    def create(self, validated):
        password = validated.pop("password")
        user = get_user_model()(**validated, is_staff=True)  # every account made here can sign in to the admin panel
        user.set_password(password)
        user.save()
        return user

    def update(self, instance, validated):
        password = validated.pop("password", "")
        was_ok = instance.is_active and instance.is_superuser
        for k, v in validated.items():
            setattr(instance, k, v)
        if password:
            instance.set_password(password)
        instance.is_staff = True
        instance.save()
        if password or not instance.is_active or (was_ok and not instance.is_superuser):
            Token.objects.filter(user=instance).delete()  # sign out their open sessions
        return instance


class StaffUserViewSet(viewsets.ModelViewSet):
    authentication_classes = STAFF["authentication_classes"]
    permission_classes = [IsFullAdmin]
    serializer_class = StaffUserSerializer
    pagination_class = None
    queryset = get_user_model().objects.filter(is_staff=True).order_by("username")

    def destroy(self, request, *args, **kwargs):
        u = self.get_object()
        if u.pk == request.user.pk:
            return Response({"detail": "You cannot delete your own account."}, status=400)
        if u.is_superuser and u.is_active and not _other_full_admins(u.pk):
            return Response({"detail": "There must always be at least one active full admin."}, status=400)
        u.delete()
        return Response(status=204)


# ------------------------------------------------------------------ serializers
class PackageAdminSerializer(serializers.ModelSerializer):
    class Meta:
        model = Package
        fields = "__all__"
        read_only_fields = ["created_at", "updated_at"]
        extra_kwargs = {"slug": {"required": False, "allow_null": True, "allow_blank": True}}

    def validate_slug(self, value):
        return value or None  # empty -> generated from the title on save

    def validate_inclusions(self, value):
        lines = [" ".join(l.split()) for l in (value or "").splitlines()]
        return "\n".join(l for l in lines if l)

    def validate_prices(self, value):
        """{"4": 970000, ...}: keys are people per room (1-10), values are whole taka."""
        if not isinstance(value, dict):
            raise serializers.ValidationError("Prices must be a list of room size and price.")
        clean = {}
        for k, v in value.items():
            try:
                room, price = int(k), int(v)
            except (TypeError, ValueError):
                raise serializers.ValidationError("Room size and price must be whole numbers.")
            if not 1 <= room <= 10 or not 0 < price <= 100_000_000:
                raise serializers.ValidationError("Room size must be 1-10 and the price above zero.")
            clean[str(room)] = price
        return dict(sorted(clean.items()))

    def validate(self, attrs):
        for lo, hi, label in (("makkah_min_m", "makkah_max_m", "Makkah"), ("madinah_min_m", "madinah_max_m", "Madinah")):
            a = attrs.get(lo, getattr(self.instance, lo, None))
            b = attrs.get(hi, getattr(self.instance, hi, None))
            if a is not None and b is not None and a > b:
                raise serializers.ValidationError({hi: f"{label}: the farthest distance cannot be less than the nearest."})
        dep = attrs.get("departure_date", getattr(self.instance, "departure_date", None))
        ret = attrs.get("return_date", getattr(self.instance, "return_date", None))
        if dep and ret and ret < dep:
            raise serializers.ValidationError({"return_date": "The return date cannot be before the departure date."})
        kind = attrs.get("kind", getattr(self.instance, "kind", None))
        if kind == "umrah":
            # Umrah packages have none of the Hajj programme fields: keep them empty so they never show up by accident.
            attrs.update({"category": "", "is_exclusive": False, "duration_type": "", "travel_period": "", "needs_second_stay": False, "flight_window": "", "aziziyah_nights": 0,
                          "second_stay_hotels_text": "", "second_stay_distance_m": None, "transport_details": "", "baggage_rules": "", "hajj_days_move": ""})
            if not attrs.get("title", getattr(self.instance, "title", "")):
                raise serializers.ValidationError({"title": "Give the package a name."})
        if kind == "hajj":
            # Mirror of the Umrah rule above: Umrah-only fields stay empty on a Hajj package.
            attrs.update({"return_date": None, "makkah_nights": 0, "madinah_nights": 0, "inclusions": "", "hotel_name": "",
                          "distance_m": None, "distance_method": "unverified", "offer_deadline": None})
            self._apply_category_rules(attrs)
        prices = attrs.get("prices", getattr(self.instance, "prices", None))
        if prices and kind == "hajj":
            attrs["price_bdt"] = min(prices.values())  # Hajj: the "from" price is ALWAYS the cheapest room price, so it can never go stale
        elif prices and not attrs.get("price_bdt", getattr(self.instance, "price_bdt", None)):
            attrs["price_bdt"] = min(prices.values())
        return attrs


    def _apply_category_rules(self, attrs):
        """The Hajj package tree:
        Shifting     -> Awal or Akhir Fatra -> Exclusive or Zone based (with a second stay)
        Non-shifting -> Long or Short -> Zone based (one stay, no travel period, no second stay).
        An Exclusive package is a Shifting package that is always long."""
        get = lambda k: attrs.get(k, getattr(self.instance, k, None))
        cat = get("category")
        if cat != "shifting":
            if get("is_exclusive"):
                raise serializers.ValidationError({"is_exclusive": "Exclusive is a Shifting package. Set the category to Shifting first."})
            attrs.update({"is_exclusive": False, "travel_period": "", "needs_second_stay": False, "second_stay_hotels_text": "",
                          "second_stay_distance_m": None, "second_stay_distance_method": "unverified"})
        else:
            attrs["needs_second_stay"] = True
            if get("is_exclusive"):
                attrs["duration_type"] = "long"
        if get("status") in ("open", "sold_out"):
            # The website hides an incomplete Hajj package without saying why, so refuse to publish one here and say what is missing.
            if cat not in ("shifting", "non_shifting"):
                raise serializers.ValidationError({"category": "Choose Shifting or Non-shifting before the package can be Open."})
            if not get("duration_type"):
                raise serializers.ValidationError({"duration_type": "Choose Long or Short for this package."})
            if cat == "shifting" and not get("travel_period"):
                raise serializers.ValidationError({"travel_period": "Choose Awal or Akhir Fatra for a Shifting package."})
            if not get("prices"):
                raise serializers.ValidationError({"prices": "Add at least one room price before the package can be Open."})


class HotelAdminSerializer(serializers.ModelSerializer):
    class Meta:
        model = Hotel
        fields = "__all__"
        read_only_fields = ["created_at", "updated_at"]
        extra_kwargs = {"slug": {"required": False, "allow_blank": True}}

    def validate_website(self, value):
        if value and not value.lower().startswith("https://"):
            raise serializers.ValidationError("The website must start with https://")
        return value

    def validate_photos(self, value):
        if not isinstance(value, list) or len(value) > 12:
            raise serializers.ValidationError("Give up to 12 photo addresses.")
        out = []
        for u in value:
            u = str(u).strip()
            if not u:
                continue
            if not (u.startswith("/") and not u.startswith("//")) and not u.lower().startswith("https://"):
                raise serializers.ValidationError("Each photo must start with https:// or / (a file on this site).")
            out.append(u[:500])
        return out

    def validate(self, attrs):
        lat, lng = attrs.get("lat", getattr(self.instance, "lat", None)), attrs.get("lng", getattr(self.instance, "lng", None))
        if (lat is None) != (lng is None):
            raise serializers.ValidationError({"lng": "Give both latitude and longitude, or neither."})
        return attrs

    def create(self, validated_data):
        if not validated_data.get("slug"):
            validated_data.pop("slug", None)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if "slug" in validated_data and not validated_data["slug"]:
            validated_data.pop("slug")
        return super().update(instance, validated_data)


class EnquiryAdminSerializer(serializers.ModelSerializer):
    package_title = serializers.CharField(source="package.title", read_only=True, default="")
    has_pdf = serializers.BooleanField(read_only=True)  # annotated in the viewset, so listing never loads the PDF bytes

    class Meta:
        model = Enquiry
        exclude = ["quotation_pdf"]  # the PDF is downloaded through /enquiries/<id>/pdf/, never put into the list JSON
        read_only_fields = ["name", "phone", "email", "kind", "package", "message", "quotation_ref", "created_at", "updated_at"]  # staff change status + note only


class AppointmentAdminSerializer(serializers.ModelSerializer):
    class Meta:
        model = Appointment
        fields = "__all__"
        read_only_fields = ["name", "phone", "kind", "consultation_type", "preferred_at", "travellers", "message", "created_at", "updated_at"]


class ReviewAdminSerializer(serializers.ModelSerializer):
    """Staff write the reviews. A review the admin writes is published by default."""

    approved = serializers.BooleanField(default=True)

    class Meta:
        model = Review
        fields = "__all__"
        read_only_fields = ["created_at"]

    def validate_name(self, value):
        value = value.strip()
        if len(value) < 2:
            raise serializers.ValidationError("Enter the customer's name.")
        return value

    def validate_text(self, value):
        value = value.strip()
        if len(value) < 10:
            raise serializers.ValidationError("Please write at least a short sentence.")
        return value


# ------------------------------------------------------------------ viewsets
class FilterMixin:
    """?status=new  ?kind=hajj  ?search=text  ?approved=0|1  (all optional, combinable)."""

    filter_fields = ("status", "kind")
    search_fields = ()

    def get_queryset(self):
        qs = super().get_queryset()
        q = self.request.query_params
        for f in self.filter_fields:
            if q.get(f):
                qs = qs.filter(**{f: q[f]})
        if "approved" in self.filter_fields and q.get("approved") in {"0", "1"}:
            qs = qs.filter(approved=q["approved"] == "1")
        term = q.get("search", "").strip()
        if term and self.search_fields:
            cond = Q()
            for f in self.search_fields:
                cond |= Q(**{f"{f}__icontains": term})
            qs = qs.filter(cond)
        return qs


def _csv_cell(v):
    """Stop spreadsheet formula injection: a cell starting with = + - @ would run as a formula in Excel."""
    s = "" if v is None else str(v)
    return "'" + s if s[:1] in "=+-@\t\r" else s


class CsvExportMixin:
    csv_columns = ()

    @action(detail=False, methods=["get"], url_path="export")
    def export(self, request):
        resp = HttpResponse(content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="{self.basename.replace("manage-", "")}-{timezone.localdate()}.csv"'
        resp.write("﻿")  # BOM so Excel reads Bangla / Arabic names correctly
        w = csv.writer(resp)
        w.writerow(self.csv_columns)
        for obj in self.filter_queryset(self.get_queryset()).iterator():
            w.writerow([_csv_cell(getattr(obj, c)) for c in self.csv_columns])
        return resp


class PackageViewSet(StaffMixin, FilterMixin, viewsets.ModelViewSet):
    queryset = Package.objects.all()
    serializer_class = PackageAdminSerializer
    filter_fields = ("status", "kind")
    search_fields = ("title", "hotel_name")
    pagination_class = None


class HotelViewSet(StaffMixin, FilterMixin, viewsets.ModelViewSet):
    queryset = Hotel.objects.all()
    serializer_class = HotelAdminSerializer
    filter_fields = ("city",)
    search_fields = ("name",)
    pagination_class = None


class PostAdminSerializer(serializers.ModelSerializer):
    youtube_id = serializers.CharField(source="youtube_video_id", read_only=True)

    class Meta:
        model = Post
        fields = "__all__"
        read_only_fields = ["created_at", "updated_at"]
        extra_kwargs = {"slug": {"required": False, "allow_blank": True}}

    def validate_cover_url(self, u):
        u = u.strip()
        if u and not (u.startswith("/") and not u.startswith("//")) and not u.lower().startswith("https://"):
            raise serializers.ValidationError("The picture address must start with https:// or /")
        return u

    def validate(self, attrs):
        kind = attrs.get("kind", getattr(self.instance, "kind", "article"))
        url = attrs.get("youtube_url", getattr(self.instance, "youtube_url", ""))
        if kind == "video" and not youtube_id(url):
            raise serializers.ValidationError({"youtube_url": "Paste a YouTube video link (https://www.youtube.com/watch?v=… or https://youtu.be/…)."})
        if url and not youtube_id(url):
            raise serializers.ValidationError({"youtube_url": "This is not a YouTube video link."})
        if kind == "article" and not (attrs.get("body", getattr(self.instance, "body", "")) or "").strip():
            raise serializers.ValidationError({"body": "An article needs some text."})
        return attrs

    def create(self, data):
        if not data.get("slug"):
            data.pop("slug", None)
        return super().create(data)

    def update(self, inst, data):
        if "slug" in data and not data["slug"]:
            data.pop("slug")
        return super().update(inst, data)


class PostViewSet(StaffMixin, FilterMixin, viewsets.ModelViewSet):
    queryset = Post.objects.all()
    serializer_class = PostAdminSerializer
    filter_fields = ("kind",)
    search_fields = ("title",)
    pagination_class = None


class AchievementAdminSerializer(serializers.ModelSerializer):
    class Meta:
        model = Achievement
        fields = "__all__"

    def validate_image_url(self, u):
        u = u.strip()
        if u and not (u.startswith("/") and not u.startswith("//")) and not u.lower().startswith("https://"):
            raise serializers.ValidationError("The picture address must start with https:// or /")
        return u


class AchievementViewSet(StaffMixin, viewsets.ModelViewSet):
    queryset = Achievement.objects.all()
    serializer_class = AchievementAdminSerializer
    pagination_class = None


def _picture_address(u):
    u = u.strip()
    if u and not (u.startswith("/") and not u.startswith("//")) and not u.lower().startswith("https://"):
        raise serializers.ValidationError("The picture address must start with https:// or /")
    return u


class TrustPolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = TrustPolicy
        fields = "__all__"

    def validate_title(self, v):
        v = v.strip()
        if not v:
            raise serializers.ValidationError("Enter a title.")
        return v


class TrustPolicyViewSet(StaffMixin, viewsets.ModelViewSet):
    queryset = TrustPolicy.objects.all()
    serializer_class = TrustPolicySerializer
    pagination_class = None


class TrustPersonSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrustPerson
        fields = "__all__"

    def validate_name(self, v):
        v = v.strip()
        if len(v) < 2:
            raise serializers.ValidationError("Enter the person's name.")
        return v

    def validate_photo_url(self, u):
        return _picture_address(u)


class TrustPersonViewSet(StaffMixin, viewsets.ModelViewSet):
    queryset = TrustPerson.objects.all()
    serializer_class = TrustPersonSerializer
    pagination_class = None

    def get_queryset(self):
        g = self.request.query_params.get("group")
        return self.queryset.filter(group=g) if g in ("board", "team") else self.queryset


class TrustLicenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrustLicence
        fields = ["number", "authority", "valid_until", "verify_url", "updated_at"]
        read_only_fields = ["updated_at"]

    def validate_verify_url(self, u):
        u = u.strip()
        if u and not u.lower().startswith("https://"):
            raise serializers.ValidationError("The verify link must start with https://")
        return u


class TrustLicenceAdminView(StaffMixin, APIView):
    """GET / PUT /api/manage/trust-licence/ : the one licence record."""

    def get(self, request):
        return Response(TrustLicenceSerializer(TrustLicence.load()).data)

    def put(self, request):
        ser = TrustLicenceSerializer(TrustLicence.load(), data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)


class _Inbox(StaffMixin, FilterMixin, CsvExportMixin, mixins.ListModelMixin, mixins.UpdateModelMixin,
             mixins.DestroyModelMixin, viewsets.GenericViewSet):
    http_method_names = ["get", "patch", "delete", "head", "options"]
    pagination_class = None


class EnquiryViewSet(_Inbox):
    queryset = Enquiry.objects.select_related("package").defer("quotation_pdf").annotate(has_pdf=ExpressionWrapper(Q(quotation_pdf__isnull=False), output_field=BooleanField()))
    serializer_class = EnquiryAdminSerializer
    search_fields = ("name", "phone", "email", "message")
    csv_columns = ("id", "created_at", "name", "phone", "email", "kind", "package", "status", "message", "admin_note")

    @action(detail=True, methods=["get"])
    def pdf(self, request, pk=None):
        """GET /api/manage/enquiries/<id>/pdf/ : the quotation PDF the visitor sent (staff only)."""
        e = self.get_object()
        if not e.quotation_pdf:
            raise exceptions.NotFound("No PDF with this enquiry.")
        r = HttpResponse(bytes(e.quotation_pdf), content_type="application/pdf")
        r["Content-Disposition"] = f'attachment; filename="Umrah-quotation-{e.quotation_ref or e.pk}.pdf"'
        return r


class AppointmentViewSet(_Inbox):
    queryset = Appointment.objects.all()
    serializer_class = AppointmentAdminSerializer
    search_fields = ("name", "phone", "message")
    csv_columns = ("id", "created_at", "name", "phone", "kind", "consultation_type", "preferred_at", "travellers", "status", "message", "admin_note")


class ReviewViewSet(mixins.CreateModelMixin, _Inbox):
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    queryset = Review.objects.all()
    serializer_class = ReviewAdminSerializer
    filter_fields = ("approved",)
    search_fields = ("name", "text")
    csv_columns = ("id", "created_at", "name", "rating", "approved", "text")


PRICE_KEY = re.compile(r"^(air|ground|mk|md|meals|guide|ziyarat|fixed|toggle|qty|pct)\.[a-z0-9_]{1,30}$|^tr\.[a-z0-9_]{1,20}\.[a-z0-9_]{1,20}$|^(rounding|sar_rate)$")


def clean_tours(raw):
    """Validate the additional-tours list sent by staff. Every tour keeps a stable id (new ones get one here)."""
    if not isinstance(raw, list) or len(raw) > 40:
        raise serializers.ValidationError({"tours": "Send the tours as a list (up to 40)."})
    out, seen = [], set()
    for t in raw:
        if not isinstance(t, dict):
            raise serializers.ValidationError({"tours": "Each tour needs a name and a price."})
        name = str(t.get("name", "")).strip()
        if not 2 <= len(name) <= 80:
            raise serializers.ValidationError({"tours": "Each tour needs a name (2 to 80 characters)."})
        price = t.get("price")
        if price in ("", None):
            price = 0
        if isinstance(price, bool):
            raise serializers.ValidationError({"tours": f"Enter a number for the price of {name}."})
        try:
            price = float(price)
        except (TypeError, ValueError):
            raise serializers.ValidationError({"tours": f"Enter a number for the price of {name}."})
        if not 0 <= price <= 100_000_000 or price != price:
            raise serializers.ValidationError({"tours": f"The price of {name} must be between 0 and 100,000,000."})
        tid = str(t.get("id", ""))
        if not re.fullmatch(r"[a-z0-9]{1,20}", tid) or tid in seen:
            tid = uuid.uuid4().hex[:8]
        seen.add(tid)
        out.append({"id": tid, "name": name, "note": str(t.get("note", "")).strip()[:160],
                    "price": int(price) if price == int(price) else round(price, 2), "published": bool(t.get("published", True))})
    return out


class UmrahPricingAdminView(StaffMixin, APIView):
    """GET / PUT /api/manage/umrah-pricing/ . PUT body: {"values": {"air.eco_stop": 78000, ...}, "tours": [...]}.
    `values` replaces all prices. `tours` (optional) replaces the additional-tours list; leave it out to keep the list as it is."""

    def get(self, request):
        row = UmrahPricing.load()
        return Response({"values": row.values or {}, "tours": row.tours or [], "updated_at": row.updated_at})

    def put(self, request):
        raw = request.data.get("values")
        if not isinstance(raw, dict) or len(raw) > 200:
            raise serializers.ValidationError({"values": "Send the prices as a list of name and number."})
        clean = {}
        for k, v in raw.items():
            if not isinstance(k, str) or not PRICE_KEY.match(k):
                raise serializers.ValidationError({"values": f"Unknown price: {str(k)[:40]}"})
            if v in ("", None):
                continue  # empty box = not set = 0
            if isinstance(v, bool):
                raise serializers.ValidationError({k: "Enter a number."})
            try:
                num = float(v)
            except (TypeError, ValueError):
                raise serializers.ValidationError({k: "Enter a number."})
            limit = 100 if k.startswith("pct.") else 1000 if k == "sar_rate" else 100_000_000
            if not 0 <= num <= limit or num != num:
                raise serializers.ValidationError({k: f"Must be between 0 and {limit:,}."})
            if k == "rounding" and num < 1:
                raise serializers.ValidationError({k: "Rounding must be at least 1."})
            clean[k] = int(num) if num == int(num) else round(num, 2)
        row = UmrahPricing.objects.order_by("id").first() or UmrahPricing()
        row.values = clean
        if "tours" in request.data:
            row.tours = clean_tours(request.data["tours"])
        row.save()
        return Response({"values": row.values, "tours": row.tours or [], "updated_at": row.updated_at})


MAX_IMAGE_BYTES = 4 * 1024 * 1024


def sniff_image(data):
    """The real type from the file's first bytes (the file name and the browser's claim are not trusted)."""
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return ""


class ImageUploadView(StaffMixin, APIView):
    """POST /api/manage/upload-image/  (multipart, field "file")  ->  {"path": "/images/<id>/"}. JPEG, PNG or WebP, up to 4 MB."""

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        f = request.FILES.get("file")
        if not f:
            raise serializers.ValidationError({"file": "Choose a picture to upload."})
        if f.size > MAX_IMAGE_BYTES:
            raise serializers.ValidationError({"file": "The picture is too big. Please use one under 4 MB."})
        data = f.read()
        kind = sniff_image(data)
        if not kind:
            raise serializers.ValidationError({"file": "Please upload a JPG, PNG or WebP picture."})
        img = UploadedImage.objects.create(data=data, content_type=kind)
        return Response({"path": f"/images/{img.pk}/"}, status=201)


class StatsView(StaffMixin, APIView):
    def get(self, request):
        now = timezone.now()
        return Response({
            "new_enquiries": Enquiry.objects.filter(status="new").count(),
            "total_enquiries": Enquiry.objects.count(),
            "pending_appointments": Appointment.objects.filter(status__in=["new", "pending"]).count(),
            "upcoming_appointments": Appointment.objects.filter(
                preferred_at__gte=now, preferred_at__lte=now + timedelta(days=7)).exclude(status__in=["cancelled", "no_show"]).count(),
            "reviews_live": Review.objects.filter(approved=True).count(),
            "open_packages": Package.objects.filter(status="open").count(),
            "total_packages": Package.objects.count(),
            "total_hotels": Hotel.objects.count(),
        })
