from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from core.models import Appointment, Enquiry, Package, Review

User = get_user_model()


class AdminApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.staff = User.objects.create_user("boss", password="correct-horse-99", is_staff=True)
        self.visitor = User.objects.create_user("guest", password="correct-horse-99", is_staff=False)
        self.enq = Enquiry.objects.create(name="Rahim", phone="01712345678")
        self.review = Review.objects.create(name="A", rating=5, text="Great trip indeed.")

    def login(self, user="boss", pw="correct-horse-99"):
        return self.client.post("/api/manage/login/", {"username": user, "password": pw}, format="json")

    def auth(self):
        token = self.login().json()["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    # ---------- auth
    def test_endpoints_require_login(self):
        for path in ["packages", "hotels", "posts", "achievements", "enquiries", "appointments", "reviews", "stats", "me"]:
            self.assertEqual(self.client.get(f"/api/manage/{path}/").status_code, 401, path)

    def test_login_ok_wrong_password_and_non_staff(self):
        self.assertEqual(self.login().status_code, 200)
        self.assertEqual(self.login(pw="nope").status_code, 400)
        self.assertEqual(self.login("guest").status_code, 400)

    # ---------- security: lock-out and no-store
    def test_wrong_passwords_lock_the_login_but_only_for_that_username(self):
        for _ in range(5):
            self.assertEqual(self.login(pw="nope-nope-nope").status_code, 400)
        self.assertEqual(self.login().status_code, 429)                      # even the right password is refused while locked
        User.objects.create_user("rina", password="correct-horse-99", is_staff=True)
        self.assertEqual(self.login("rina").status_code, 200)               # another person is not affected

    def test_good_login_resets_the_failure_count(self):
        for _ in range(4):
            self.login(pw="nope-nope-nope")
        self.assertEqual(self.login().status_code, 200)
        for _ in range(4):
            self.assertEqual(self.login(pw="nope-nope-nope").status_code, 400)  # counting started again from zero

    def test_django_admin_login_is_locked_too(self):
        for _ in range(5):
            self.client.post("/admin/login/", {"username": "boss", "password": "nope-nope-nope"})
        r = self.client.post("/admin/login/", {"username": "boss", "password": "correct-horse-99"})
        self.assertEqual(r.status_code, 429)

    def test_staff_responses_are_never_cached(self):
        self.auth()
        self.assertEqual(self.client.get("/api/manage/me/")["Cache-Control"], "no-store")
        self.assertEqual(self.client.get("/api/manage/enquiries/")["Cache-Control"], "no-store")

    # ---------- staff accounts
    def owner(self):
        self.staff.is_superuser = True; self.staff.save(); self.auth()

    def test_only_full_admin_manages_users(self):
        self.auth()  # "boss" is staff but not a full admin here
        self.assertEqual(self.client.get("/api/manage/users/").status_code, 403)
        self.assertEqual(self.client.post("/api/manage/users/", {"username": "x1x", "password": "a-brand-new-pass-77"}, format="json").status_code, 403)

    def test_full_admin_creates_staff_who_can_sign_in_but_not_manage_users(self):
        self.owner()
        r = self.client.post("/api/manage/users/", {"username": "Karim", "email": "Karim@Example.com", "password": "a-brand-new-pass-77"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertNotIn("password", r.json())
        u = User.objects.get(username="Karim")
        self.assertTrue(u.is_staff); self.assertFalse(u.is_superuser); self.assertEqual(u.email, "karim@example.com")
        self.client.credentials()
        t = self.login("Karim", "a-brand-new-pass-77")
        self.assertEqual(t.status_code, 200); self.assertFalse(t.json()["is_superuser"])
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {t.json()['token']}")
        self.assertEqual(self.client.get("/api/manage/enquiries/").status_code, 200)   # normal panel access
        self.assertEqual(self.client.get("/api/manage/users/").status_code, 403)       # but not user management

    def test_user_create_validation(self):
        self.owner()
        post = lambda d: self.client.post("/api/manage/users/", d, format="json")
        self.assertIn("password", post({"username": "newguy"}).json())                                         # password required
        self.assertIn("password", post({"username": "newguy", "password": "12345"}).json())                    # weak
        self.assertEqual(post({"username": "ab", "password": "a-brand-new-pass-77"}).status_code, 400)         # too short / bad name
        self.assertEqual(post({"username": "BOSS", "password": "a-brand-new-pass-77"}).status_code, 400)       # taken (any case)

    def test_edit_disable_and_password_change_signs_them_out(self):
        self.owner()
        other = User.objects.create_user("rina", password="correct-horse-99", is_staff=True)
        tok = Token.objects.create(user=other)
        r = self.client.patch(f"/api/manage/users/{other.pk}/", {"password": "a-brand-new-pass-77"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(Token.objects.filter(key=tok.key).exists())
        self.assertEqual(self.login("rina", "a-brand-new-pass-77").status_code, 200)
        self.client.patch(f"/api/manage/users/{other.pk}/", {"is_active": False}, format="json")
        self.auth()
        self.assertEqual(self.login("rina", "a-brand-new-pass-77").status_code, 400)

    def test_cannot_lock_everyone_out(self):
        self.owner()
        me = self.staff.pk
        self.assertEqual(self.client.patch(f"/api/manage/users/{me}/", {"is_active": False}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(f"/api/manage/users/{me}/", {"is_superuser": False}, format="json").status_code, 400)
        self.assertEqual(self.client.delete(f"/api/manage/users/{me}/").status_code, 400)
        # a second full admin exists: changing the OTHER one is fine, but not if it was the last one
        second = User.objects.create_user("deputy", password="correct-horse-99", is_staff=True, is_superuser=True)
        self.assertEqual(self.client.patch(f"/api/manage/users/{second.pk}/", {"is_superuser": False}, format="json").status_code, 200)
        self.assertEqual(self.client.delete(f"/api/manage/users/{second.pk}/").status_code, 204)

    def test_non_staff_token_is_refused(self):
        t = Token.objects.create(user=self.visitor)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {t.key}")
        self.assertEqual(self.client.get("/api/manage/enquiries/").status_code, 403)

    def test_new_login_invalidates_old_token_and_logout_works(self):
        old = self.login().json()["token"]
        new = self.login().json()["token"]
        self.assertNotEqual(old, new)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {old}")
        self.assertEqual(self.client.get("/api/manage/me/").status_code, 401)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {new}")
        self.assertEqual(self.client.post("/api/manage/logout/").status_code, 204)
        self.assertEqual(self.client.get("/api/manage/me/").status_code, 401)

    def test_expired_token_rejected(self):
        self.auth()
        Token.objects.update(created=timezone.now() - timedelta(hours=13))
        self.assertEqual(self.client.get("/api/manage/me/").status_code, 401)

    def test_login_throttled(self):
        codes = [self.login(pw="bad").status_code for _ in range(12)]
        self.assertIn(429, codes)

    # ---------- packages CRUD (as the admin panel does it)
    def test_package_crud(self):
        self.auth()
        r = self.client.post("/api/manage/packages/", {"kind": "umrah", "title": "New", "status": "draft"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        pid = r.json()["id"]
        self.assertEqual(self.client.patch(f"/api/manage/packages/{pid}/", {"status": "open"}, format="json").status_code, 200)
        self.assertEqual(len(self.client.get("/api/packages/").json()), 1)  # now public
        self.assertEqual(self.client.delete(f"/api/manage/packages/{pid}/").status_code, 204)

    def test_package_filter_and_search(self):
        Package.objects.create(kind="hajj", title="Hajj A", status="open")
        Package.objects.create(kind="umrah", title="Umrah B", status="draft", hotel_name="Zamzam")
        self.auth()
        self.assertEqual(len(self.client.get("/api/manage/packages/?kind=hajj").json()), 1)
        self.assertEqual(len(self.client.get("/api/manage/packages/?search=zamzam").json()), 1)

    # ---------- inboxes
    def test_enquiry_staff_can_only_change_status_and_note(self):
        self.auth()
        r = self.client.patch(f"/api/manage/enquiries/{self.enq.id}/", {"status": "contacted", "admin_note": "called", "name": "HACK"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.enq.refresh_from_db()
        self.assertEqual((self.enq.status, self.enq.admin_note, self.enq.name), ("contacted", "called", "Rahim"))

    def test_enquiry_cannot_be_created_or_put_by_staff(self):
        self.auth()
        self.assertEqual(self.client.post("/api/manage/enquiries/", {}, format="json").status_code, 405)

    def test_enquiry_search_and_filter(self):
        Enquiry.objects.create(name="Other", phone="01811111111", status="closed")
        self.auth()
        self.assertEqual(len(self.client.get("/api/manage/enquiries/?status=new").json()), 1)
        self.assertEqual(len(self.client.get("/api/manage/enquiries/?search=0181").json()), 1)

    def test_appointment_status_update_and_delete(self):
        a = Appointment.objects.create(name="K", phone="01712345678", preferred_at=timezone.now() + timedelta(days=1))
        self.auth()
        self.assertEqual(self.client.patch(f"/api/manage/appointments/{a.id}/", {"status": "confirmed"}, format="json").status_code, 200)
        self.assertEqual(self.client.delete(f"/api/manage/appointments/{a.id}/").status_code, 204)

    def test_review_approve_and_filter(self):
        self.auth()
        self.assertEqual(self.client.patch(f"/api/manage/reviews/{self.review.id}/", {"approved": True}, format="json").status_code, 200)
        self.assertEqual(len(self.client.get("/api/reviews/").json()), 1)
        self.assertEqual(len(self.client.get("/api/manage/reviews/?approved=0").json()), 0)

    def test_admin_can_write_edit_and_delete_a_review(self):
        self.auth()
        r = self.client.post("/api/manage/reviews/", {"name": "Rahim U.", "rating": 5, "text": "Clear, honest and on time."}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertTrue(r.json()["approved"])  # written by staff = published
        rid = r.json()["id"]
        self.assertEqual([x["name"] for x in self.client.get("/api/reviews/").json()], ["Rahim U."])
        self.assertEqual(self.client.patch(f"/api/manage/reviews/{rid}/", {"text": "Clear, honest, always on time."}, format="json").status_code, 200)
        self.assertEqual(self.client.patch(f"/api/manage/reviews/{rid}/", {"approved": False}, format="json").status_code, 200)
        self.assertEqual(self.client.get("/api/reviews/").json(), [])
        self.assertEqual(self.client.delete(f"/api/manage/reviews/{rid}/").status_code, 204)

    def test_admin_review_is_validated(self):
        self.auth()
        for bad in ({"name": "A", "rating": 5, "text": "Long enough text."}, {"name": "Rahim", "rating": 9, "text": "Long enough text."},
                    {"name": "Rahim", "rating": 5, "text": "short"}, {"name": "Rahim", "text": "Long enough text."}):
            self.assertEqual(self.client.post("/api/manage/reviews/", bad, format="json").status_code, 400, bad)

    def test_review_writing_needs_login(self):
        self.client.credentials()
        self.assertEqual(self.client.post("/api/manage/reviews/", {"name": "Rahim", "rating": 5, "text": "Long enough text."}, format="json").status_code, 401)

    def test_stats(self):
        self.auth()
        s = self.client.get("/api/manage/stats/").json()
        self.assertEqual((s["new_enquiries"], s["reviews_live"], s["total_packages"]), (1, 0, 0))

    # ---------- CSV export
    def test_csv_export_is_protected_and_escapes_formulas(self):
        self.assertEqual(self.client.get("/api/manage/enquiries/export/").status_code, 401)
        Enquiry.objects.create(name="=HYPERLINK(\"http://evil\")", phone="01712345678")
        self.auth()
        r = self.client.get("/api/manage/enquiries/export/")
        self.assertEqual(r.status_code, 200)
        self.assertIn("text/csv", r["Content-Type"])
        body = r.content.decode("utf-8-sig")
        self.assertIn("'=HYPERLINK", body)
        self.assertNotIn(",=HYPERLINK", body)


class UmrahPricingAndPackageTests(APITestCase):
    def setUp(self):
        cache.clear()
        User.objects.create_user("boss", password="correct-horse-99", is_staff=True)

    def auth(self):
        t = self.client.post("/api/manage/login/", {"username": "boss", "password": "correct-horse-99"}, format="json").json()["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {t}")

    def test_staff_manage_additional_tours(self):
        self.auth()
        url = "/api/manage/umrah-pricing/"
        tours = self.client.get(url).json()["tours"]
        self.assertEqual([t["id"] for t in tours], ["taif", "jeddah", "badr"])
        # price one, hide one, add one (a new tour gets an id), remove one
        new = [{**tours[0], "price": "450"}, {**tours[1], "published": False}, {"name": "Khaybar tour", "note": "Full day", "price": 900}]
        r = self.client.put(url, {"values": {}, "tours": new}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        saved = r.json()["tours"]
        self.assertEqual([t["name"] for t in saved], ["Taif city tour", "Jeddah city tour", "Khaybar tour"])
        self.assertEqual(saved[0]["price"], 450); self.assertTrue(saved[2]["id"] and saved[2]["id"] not in ("taif", "jeddah", "badr"))
        # visitors only see published tours, without the internal flag
        pub = self.client.get("/api/umrah-pricing/").json()["tours"]
        self.assertEqual([t["name"] for t in pub], ["Taif city tour", "Khaybar tour"])
        self.assertNotIn("published", pub[0])
        # saving prices without sending "tours" keeps the list
        self.client.put(url, {"values": {"pct.service": 5}}, format="json")
        self.assertEqual(len(self.client.get(url).json()["tours"]), 3)
        # an empty list is allowed (no tours offered); bad input is refused
        self.assertEqual(self.client.put(url, {"values": {}, "tours": []}, format="json").json()["tours"], [])
        for bad in ([{"name": "x", "price": 1}], [{"name": "Okay tour", "price": "abc"}], [{"name": "Okay tour", "price": -5}], "nope", [1], [{"name": "T", "price": 1}] * 41):
            self.assertEqual(self.client.put(url, {"values": {}, "tours": bad}, format="json").status_code, 400, bad)

    def test_public_pricing_is_empty_until_staff_set_it(self):
        pub = self.client.get("/api/umrah-pricing/").json()
        self.assertEqual(pub["values"], {})
        self.assertEqual([t["name"] for t in pub["tours"]], ["Taif city tour", "Jeddah city tour", "Badr city tour"])  # the starting tours, price 0

    def test_pricing_requires_staff(self):
        self.assertEqual(self.client.get("/api/manage/umrah-pricing/").status_code, 401)
        self.assertEqual(self.client.put("/api/manage/umrah-pricing/", {"values": {}}, format="json").status_code, 401)

    def test_staff_can_save_prices_and_public_sees_them(self):
        self.auth()
        r = self.client.put("/api/manage/umrah-pricing/", {"values": {"air.eco_stop": "78000", "pct.service": 6, "fixed.govt": "", "rounding": 500}}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.client.credentials()
        self.assertEqual(self.client.get("/api/umrah-pricing/").json()["values"], {"air.eco_stop": 78000, "pct.service": 6, "rounding": 500})

    def test_pricing_rejects_bad_input(self):
        self.auth()
        for bad in ({"nope.x": 1}, {"air.eco_stop": -5}, {"air.eco_stop": "abc"}, {"pct.service": 101}, {"rounding": 0}, {"air.eco_stop": True}):
            self.assertEqual(self.client.put("/api/manage/umrah-pricing/", {"values": bad}, format="json").status_code, 400, bad)

    def test_umrah_package_saves_umrah_fields_and_drops_hajj_ones(self):
        self.auth()
        r = self.client.post("/api/manage/packages/", {
            "kind": "umrah", "title": "Ramadan Umrah", "makkah_nights": 7, "madinah_nights": 4, "status": "open",
            "inclusions": "Return flight\n\n  Umrah   visa ", "prices": {"4": 150000, "2": 190000},
            "category": "shifting", "travel_period": "awal", "aziziyah_nights": 3}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        d = r.json()
        self.assertEqual((d["makkah_nights"], d["madinah_nights"], d["inclusions"]), (7, 4, "Return flight\nUmrah visa"))
        self.assertEqual((d["category"], d["aziziyah_nights"], d["price_bdt"]), ("", 0, "150000"))
        self.client.credentials()
        pub = self.client.get("/api/packages/?kind=umrah").json()
        self.assertEqual(pub[0]["makkah_nights"], 7)

    def hajj(self, **kw):
        body = {"kind": "hajj", "title": "T " + str(kw), "status": "open", "prices": {"4": 900000}, **kw}
        return self.client.post("/api/manage/packages/", body, format="json")

    def test_exclusive_is_a_long_shifting_option(self):
        self.auth()
        r = self.hajj(category="shifting", is_exclusive=True, duration_type="short", travel_period="awal")
        self.assertEqual(r.status_code, 201, r.content)
        d = r.json()
        self.assertEqual((d["category"], d["is_exclusive"], d["duration_type"], d["travel_period"], d["needs_second_stay"]), ("shifting", True, "long", "awal", True))

    def test_exclusive_must_be_shifting(self):
        self.auth()
        r = self.hajj(category="non_shifting", duration_type="long", is_exclusive=True)
        self.assertEqual(r.status_code, 400)
        self.assertIn("is_exclusive", r.json())

    def test_shifting_needs_a_period_and_gets_a_second_stay(self):
        self.auth()
        bad = self.hajj(category="shifting", duration_type="long")
        self.assertEqual(bad.status_code, 400)
        self.assertIn("travel_period", bad.json())
        ok = self.hajj(category="shifting", duration_type="short", travel_period="akhir")
        self.assertEqual(ok.status_code, 201, ok.content)
        self.assertTrue(ok.json()["needs_second_stay"])

    def test_non_shifting_never_keeps_a_period_or_second_stay(self):
        self.auth()
        r = self.hajj(category="non_shifting", duration_type="long", travel_period="awal", needs_second_stay=True, second_stay_hotels_text="X")
        self.assertEqual(r.status_code, 201, r.content)
        d = r.json()
        self.assertEqual((d["travel_period"], d["needs_second_stay"], d["is_exclusive"], d["second_stay_hotels_text"]), ("", False, False, ""))

    def test_open_package_needs_long_or_short(self):
        self.auth()
        r = self.hajj(category="non_shifting")
        self.assertEqual(r.status_code, 400)
        self.assertIn("duration_type", r.json())

    def test_open_hajj_package_needs_a_category(self):
        self.auth()
        r = self.hajj()
        self.assertEqual(r.status_code, 400)
        self.assertIn("category", r.json())
        self.assertEqual(self.hajj(status="draft").status_code, 201)  # a draft may be incomplete

    def test_open_hajj_package_needs_a_price(self):
        self.auth()
        r = self.hajj(category="non_shifting", duration_type="long", prices={})
        self.assertEqual(r.status_code, 400)
        self.assertIn("prices", r.json())

    def test_hajj_starting_price_always_follows_the_room_prices(self):
        self.auth()
        r = self.hajj(category="non_shifting", duration_type="long", price_bdt=1, prices={"4": 900000, "2": 1200000})
        self.assertEqual(r.json()["price_bdt"], "900000")
        r2 = self.client.patch(f"/api/manage/packages/{r.json()['id']}/", {"prices": {"4": 800000}}, format="json")
        self.assertEqual(r2.json()["price_bdt"], "800000")  # no stale "from" price after a price change

    def test_hajj_package_drops_umrah_only_fields(self):
        self.auth()
        r = self.hajj(category="non_shifting", duration_type="long", hotel_name="X", distance_m=50, makkah_nights=5, inclusions="Visa")
        d = r.json()
        self.assertEqual((d["hotel_name"], d["distance_m"], d["makkah_nights"], d["inclusions"]), ("", None, 0, ""))

    def test_poster_style_umrah_package(self):
        self.auth()
        body = {"kind": "umrah", "title": "October Umrah Package", "status": "open", "departure_date": "2026-10-13",
                "return_date": "2026-10-26", "price_bdt": 160000, "makkah_hotels_text": "Tara Al Hizra",
                "madinah_hotels_text": "Salsabil Golden", "inclusions": "Air ticket \u2014 Saudi Airlines\nUmrah visa\nAlem guide"}
        r = self.client.post("/api/manage/packages/", body, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual((r.json()["return_date"], r.json()["price_bdt"]), ("2026-10-26", "160000"))
        self.client.credentials()
        pub = self.client.get("/api/packages/?kind=umrah").json()
        self.assertEqual((pub[0]["departure_date"], pub[0]["return_date"]), ("2026-10-13", "2026-10-26"))

    def test_return_date_cannot_be_before_departure(self):
        self.auth()
        r = self.client.post("/api/manage/packages/", {"kind": "umrah", "title": "Bad", "departure_date": "2026-10-13", "return_date": "2026-10-01"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("return_date", r.json())

    def test_transport_prices_and_exchange_rate_are_accepted(self):
        self.auth()
        ok = {"tr.jed_mak.car": 420, "tr.taif.bus": "1000", "sar_rate": "32.5"}
        r = self.client.put("/api/manage/umrah-pricing/", {"values": ok}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["values"]["sar_rate"], 32.5)
        for bad in ({"tr.a.b.c": 1}, {"tr.jed_mak": 1}, {"sar_rate": 5000}):
            self.assertEqual(self.client.put("/api/manage/umrah-pricing/", {"values": bad}, format="json").status_code, 400, bad)


class ImageUploadTests(APITestCase):
    PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 40

    def setUp(self):
        cache.clear()
        User.objects.create_user("boss", password="correct-horse-99", is_staff=True)

    def auth(self):
        t = self.client.post("/api/manage/login/", {"username": "boss", "password": "correct-horse-99"}, format="json").json()["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {t}")

    def up(self, data, name="a.png"):
        from django.core.files.uploadedfile import SimpleUploadedFile
        return self.client.post("/api/manage/upload-image/", {"file": SimpleUploadedFile(name, data)}, format="multipart")

    def test_requires_staff(self):
        self.assertEqual(self.up(self.PNG).status_code, 401)

    def test_upload_then_public_download(self):
        self.auth()
        r = self.up(self.PNG)
        self.assertEqual(r.status_code, 201, r.content)
        path = r.json()["path"]
        self.client.credentials()
        got = self.client.get("/api" + path)
        self.assertEqual(got.status_code, 200)
        self.assertEqual(got["Content-Type"], "image/png")
        self.assertEqual(got.content, self.PNG)

    def test_rejects_non_images_even_if_named_jpg(self):
        self.auth()
        self.assertEqual(self.up(b"<html><script>alert(1)</script>", "x.jpg").status_code, 400)
        self.assertEqual(self.up(b"%PDF-1.4 ...", "x.png").status_code, 400)

    def test_rejects_too_big(self):
        self.auth()
        self.assertEqual(self.up(self.PNG + b"0" * (4 * 1024 * 1024)).status_code, 400)

    def test_unknown_image_is_404(self):
        self.assertEqual(self.client.get("/api/images/00000000-0000-0000-0000-000000000000/").status_code, 404)


class HotelRecordFieldTests(APITestCase):
    def test_hotel_has_address_and_last_verified(self):
        User.objects.create_user("boss2", password="correct-horse-99", is_staff=True)
        token = self.client.post("/api/manage/login/", {"username": "boss2", "password": "correct-horse-99"}, format="json").json()["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        r = self.client.post("/api/manage/hotels/", {"name": "Test Tower", "city": "Makkah", "distance_m": 100, "distance_method": "walking",
                                                    "address": "Ajyad St", "last_verified": "2026-11-01"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        self.client.credentials()
        pub = [h for h in self.client.get("/api/hotels/").json() if h["name"] == "Test Tower"][0]
        self.assertEqual((pub["address"], pub["last_verified"], pub["distance_method"]), ("Ajyad St", "2026-11-01", "walking"))
