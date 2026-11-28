from django.contrib import admin

from .models import Achievement, Appointment, Enquiry, Hotel, Package, Post, Review, TrustLicence, TrustPerson, TrustPolicy, UmrahPricing


@admin.register(Package)
class PackageAdmin(admin.ModelAdmin):
    list_display = ("title", "kind", "category", "duration_type", "travel_period", "departure_date", "return_date", "price_bdt", "status", "featured", "sort_order", "last_verified")
    list_filter = ("kind", "status", "category", "duration_type", "featured")
    list_editable = ("status", "featured", "sort_order")
    search_fields = ("title", "hotel_name", "slug")
    date_hierarchy = "departure_date"


@admin.register(Enquiry)
class EnquiryAdmin(admin.ModelAdmin):
    list_display = ("name", "phone", "kind", "package", "status", "created_at")
    list_filter = ("kind", "status")
    search_fields = ("name", "phone", "email", "message")
    readonly_fields = ("created_at", "updated_at", "quotation_ref")
    exclude = ("quotation_pdf",)
    date_hierarchy = "created_at"


@admin.register(Appointment)
class AppointmentAdmin(admin.ModelAdmin):
    list_display = ("name", "phone", "kind", "consultation_type", "preferred_at", "travellers", "status")
    list_filter = ("kind", "status", "consultation_type")
    search_fields = ("name", "phone", "message")
    readonly_fields = ("created_at", "updated_at")
    date_hierarchy = "preferred_at"


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ("name", "rating", "approved", "created_at")
    list_filter = ("approved", "rating")
    search_fields = ("name", "text")
    actions = ["approve", "unapprove"]

    @admin.action(description="Approve selected reviews")
    def approve(self, request, queryset):
        queryset.update(approved=True)

    @admin.action(description="Hide selected reviews")
    def unapprove(self, request, queryset):
        queryset.update(approved=False)


@admin.register(Hotel)
class HotelAdmin(admin.ModelAdmin):
    list_display = ("name", "city", "stars", "distance_m", "distance_method", "published", "sort_order")
    list_filter = ("city", "published")
    list_editable = ("published", "sort_order")
    search_fields = ("name", "slug")


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ("title", "kind", "published", "published_at")
    list_filter = ("kind", "published")
    search_fields = ("title",)


@admin.register(Achievement)
class AchievementAdmin(admin.ModelAdmin):
    list_display = ("value", "title", "published", "sort_order")
    list_editable = ("published", "sort_order")


@admin.register(UmrahPricing)
class UmrahPricingAdmin(admin.ModelAdmin):
    list_display = ("__str__", "updated_at")


@admin.register(TrustLicence)
class TrustLicenceAdmin(admin.ModelAdmin):
    list_display = ("number", "authority", "valid_until")


@admin.register(TrustPolicy)
class TrustPolicyAdmin(admin.ModelAdmin):
    list_display = ("title", "published", "sort_order")
    list_editable = ("published", "sort_order")


@admin.register(TrustPerson)
class TrustPersonAdmin(admin.ModelAdmin):
    list_display = ("name", "group", "role", "published", "sort_order")
    list_filter = ("group", "published")
    list_editable = ("published", "sort_order")
