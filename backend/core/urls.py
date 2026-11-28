from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import admin_api, api

router = DefaultRouter(trailing_slash=True)  # private admin-panel endpoints, staff login required
router.register("packages", admin_api.PackageViewSet, basename="manage-packages")
router.register("hotels", admin_api.HotelViewSet, basename="manage-hotels")
router.register("posts", admin_api.PostViewSet, basename="manage-posts")
router.register("achievements", admin_api.AchievementViewSet, basename="manage-achievements")
router.register("enquiries", admin_api.EnquiryViewSet, basename="manage-enquiries")
router.register("appointments", admin_api.AppointmentViewSet, basename="manage-appointments")
router.register("reviews", admin_api.ReviewViewSet, basename="manage-reviews")
router.register("trust-policies", admin_api.TrustPolicyViewSet, basename="manage-trust-policies")
router.register("trust-people", admin_api.TrustPersonViewSet, basename="manage-trust-people")
router.register("users", admin_api.StaffUserViewSet, basename="manage-users")

urlpatterns = [
    path("packages/", api.PackageList.as_view()),
    path("hotels/", api.HotelList.as_view()),
    path("images/<uuid:pk>/", api.image_view),
    path("umrah-pricing/", api.UmrahPricingView.as_view()),
    path("posts/", api.PostList.as_view()),
    path("posts/<slug:slug>/", api.PostDetail.as_view()),
    path("achievements/", api.AchievementList.as_view()),
    path("enquiries/", api.EnquiryCreate.as_view()),
    path("quotations/", api.QuotationCreate.as_view()),
    path("appointments/", api.AppointmentCreate.as_view()),
    path("reviews/", api.ReviewList.as_view()),
    path("trust/", api.TrustView.as_view()),
    path("manage/login/", admin_api.LoginView.as_view()),
    path("manage/logout/", admin_api.LogoutView.as_view()),
    path("manage/me/", admin_api.MeView.as_view()),
    path("manage/trust-licence/", admin_api.TrustLicenceAdminView.as_view()),
    path("manage/umrah-pricing/", admin_api.UmrahPricingAdminView.as_view()),
    path("manage/upload-image/", admin_api.ImageUploadView.as_view()),
    path("manage/stats/", admin_api.StatsView.as_view()),
    path("manage/", include(router.urls)),
]
