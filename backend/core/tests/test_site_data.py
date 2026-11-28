from io import StringIO

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from rest_framework.test import APITestCase

from core.models import Hotel, Package

User = get_user_model()


def run_import(*args):
    out = StringIO()
    call_command("import_site_data", *args, stdout=out)
    return out.getvalue()


class ImportTests(APITestCase):
    def test_import_loads_everything_and_is_repeatable(self):
        run_import()
        self.assertEqual(Package.objects.filter(kind="hajj", status="open").count(), 10)
        self.assertEqual(Hotel.objects.count(), 16)
        run_import()
        self.assertEqual(Package.objects.count(), 10)
        self.assertEqual(Hotel.objects.count(), 16)
        p = Package.objects.get(slug="economy-hajj-2027")
        self.assertEqual(p.prices, {"2": 890000, "3": 810000, "4": 640000})
        self.assertEqual((p.makkah_min_m, p.makkah_max_m), (650, 850))
        self.assertEqual(Hotel.objects.get(slug="movenpick").match_text, "Mövenpick")
        self.assertIn("Aziziyah: 10–12 days", p.stay_details)
        self.assertIn("Return ticket", Package.objects.get(slug="short-17-day-2027").stay_details)

    def test_import_runs_once_so_deleted_rows_stay_deleted(self):
        run_import()
        Package.objects.filter(slug="economy-hajj-2027").delete()
        Hotel.objects.filter(slug="pullman").delete()
        run_import()  # e.g. a server restart
        self.assertFalse(Package.objects.filter(slug="economy-hajj-2027").exists())
        self.assertFalse(Hotel.objects.filter(slug="pullman").exists())
        run_import("--update")  # deliberate re-import brings them back
        self.assertTrue(Package.objects.filter(slug="economy-hajj-2027").exists())

    def test_import_keeps_admin_edits_unless_update(self):
        run_import()
        Package.objects.filter(slug="economy-hajj-2027").update(title="Edited", status="sold_out")
        Hotel.objects.filter(slug="pullman").update(distance_m=120)
        run_import()
        self.assertEqual(Package.objects.get(slug="economy-hajj-2027").title, "Edited")
        self.assertEqual(Hotel.objects.get(slug="pullman").distance_m, 120)
        self.assertEqual(Hotel.objects.get(slug="pullman").distance_m, 120)
        run_import("--update")
        self.assertEqual(Package.objects.get(slug="economy-hajj-2027").title, "Economy Hajj Package 2027")


class PublicSiteDataTests(APITestCase):
    def setUp(self):
        cache.clear()
        run_import()

    def test_public_packages_include_hajj_fields(self):
        r = self.client.get("/api/packages/?kind=hajj")
        self.assertEqual(len(r.json()), 10)
        first = r.json()[0]
        self.assertEqual(first["slug"], "short-17-day-2027")
        self.assertIn("prices", first)
        self.assertNotIn("admin_note", first)

    def test_public_hotels_hide_unpublished(self):
        self.assertEqual(len(self.client.get("/api/hotels/").json()), 16)
        Hotel.objects.filter(slug="pullman").update(published=False)
        names = [h["name"] for h in self.client.get("/api/hotels/").json()]
        self.assertNotIn("Pullman", names)
        self.assertEqual(len(self.client.get("/api/hotels/?city=Makkah").json()), 7)


class AdminSiteDataTests(APITestCase):
    def setUp(self):
        cache.clear()
        User.objects.create_user("boss", password="correct-horse-99", is_staff=True)
        run_import()
        token = self.client.post("/api/manage/login/", {"username": "boss", "password": "correct-horse-99"}, format="json").json()["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    def test_hotel_full_crud(self):
        r = self.client.post("/api/manage/hotels/", {"name": "Test Hotel", "city": "Makkah", "distance_m": 250, "stars": 5,
                                                    "photos": ["https://example.com/a.jpg", "/hotels/b.jpg"]}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        h = r.json()
        self.assertEqual(h["slug"], "test-hotel")
        r = self.client.patch(f"/api/manage/hotels/{h['id']}/", {"distance_m": 300, "published": False, "slug": ""}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual((r.json()["distance_m"], r.json()["slug"]), (300, "test-hotel"))
        self.assertEqual(self.client.delete(f"/api/manage/hotels/{h['id']}/").status_code, 204)
        self.assertFalse(Hotel.objects.filter(pk=h["id"]).exists())

    def test_hotel_validation(self):
        bad = [{"name": "X", "city": "Jeddah"}, {"name": "X", "city": "Makkah", "website": "http://insecure.example"},
               {"name": "X", "city": "Makkah", "photos": ["javascript:alert(1)"]}, {"name": "X", "city": "Makkah", "lat": "21.4"}]
        for body in bad:
            self.assertEqual(self.client.post("/api/manage/hotels/", body, format="json").status_code, 400, body)

    def test_two_hotels_same_name_get_distinct_slugs(self):
        a = self.client.post("/api/manage/hotels/", {"name": "Dup", "city": "Makkah"}, format="json").json()["slug"]
        b = self.client.post("/api/manage/hotels/", {"name": "Dup", "city": "Makkah"}, format="json").json()["slug"]
        self.assertNotEqual(a, b)

    def test_package_edit_prices_and_delete(self):
        p = Package.objects.get(slug="luxury-hajj-2027")
        r = self.client.patch(f"/api/manage/packages/{p.id}/", {"prices": {"4": "900000", "2": 1400000}, "makkah_max_m": 350, "status": "sold_out"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["prices"], {"2": 1400000, "4": 900000})
        self.assertEqual(self.client.delete(f"/api/manage/packages/{p.id}/").status_code, 204)

    def test_package_validation(self):
        p = Package.objects.get(slug="luxury-hajj-2027")
        for body in [{"prices": {"x": 1}}, {"prices": {"4": 0}}, {"prices": [1, 2]}, {"makkah_min_m": 900, "makkah_max_m": 100}]:
            self.assertEqual(self.client.patch(f"/api/manage/packages/{p.id}/", body, format="json").status_code, 400, body)

    def test_new_package_gets_slug_and_from_price(self):
        r = self.client.post("/api/manage/packages/", {"kind": "hajj", "title": "Brand New Hajj", "prices": {"3": 500000, "4": 450000}}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual((r.json()["slug"], r.json()["price_bdt"]), ("brand-new-hajj", "450000"))


class BlogAndHomeTests(APITestCase):
    def setUp(self):
        cache.clear()
        User.objects.create_user("boss", password="correct-horse-99", is_staff=True)
        token = self.client.post("/api/manage/login/", {"username": "boss", "password": "correct-horse-99"}, format="json").json()["token"]
        self.staff = {"HTTP_AUTHORIZATION": f"Token {token}"}

    def test_exclusive_is_a_long_shifting_option(self):
        run_import()
        p = Package.objects.get(slug="exclusive-hajj-2027")
        self.assertEqual((p.category, p.is_exclusive, p.duration_type, p.travel_period, p.needs_second_stay), ("shifting", True, "long", "awal", True))
        s = Package.objects.get(slug="short-17-day-2027")
        self.assertEqual((s.category, s.is_exclusive, s.duration_type, s.travel_period, s.needs_second_stay), ("shifting", False, "short", "akhir", True))
        n = Package.objects.get(slug="long-nonshifting-a-2027")
        self.assertEqual((n.category, n.is_exclusive, n.duration_type, n.travel_period, n.needs_second_stay), ("non_shifting", False, "long", "", False))

    def test_youtube_id_parsing(self):
        from core.models import youtube_id
        for url, want in [("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"), ("https://youtu.be/dQw4w9WgXcQ?t=5", "dQw4w9WgXcQ"),
                          ("https://youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"), ("http://youtube.com/watch?v=dQw4w9WgXcQ", ""),
                          ("https://evil.com/watch?v=dQw4w9WgXcQ", ""), ("https://www.youtube.com/watch?v=x", ""), ("javascript:alert(1)", "")]:
            self.assertEqual(youtube_id(url), want, url)

    def test_staff_posts_and_public_visibility(self):
        post = lambda b: self.client.post("/api/manage/posts/", b, format="json", **self.staff)
        a = post({"kind": "article", "title": "Umrah tips", "body": "Para one.\n\nPara two.", "published": True, "published_at": "2026-11-01"})
        self.assertEqual(a.status_code, 201, a.content)
        v = post({"kind": "video", "title": "Tawaf guide", "youtube_url": "https://youtu.be/dQw4w9WgXcQ", "published": True})
        self.assertEqual(v.status_code, 201, v.content)
        post({"kind": "article", "title": "Draft", "body": "x", "published": False})
        self.assertEqual(post({"kind": "video", "title": "Bad", "youtube_url": "https://evil.com/x"}).status_code, 400)
        self.assertEqual(post({"kind": "article", "title": "Empty", "body": " "}).status_code, 400)
        pub = self.client.get("/api/posts/").json()
        self.assertEqual({p["title"] for p in pub}, {"Umrah tips", "Tawaf guide"})
        self.assertNotIn("body", pub[0])
        self.assertEqual(self.client.get("/api/posts/?kind=video").json()[0]["youtube_id"], "dQw4w9WgXcQ")
        self.assertIn("Para two", self.client.get("/api/posts/umrah-tips/").json()["body"])
        self.assertEqual(self.client.get("/api/posts/draft/").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/manage/posts/{a.json()['id']}/", **self.staff).status_code, 204)

    def test_achievements_only_published_and_staff_only_write(self):
        w = lambda b: self.client.post("/api/manage/achievements/", b, format="json", **self.staff)
        self.assertEqual(w({"value": "10 years", "title": "In business", "published": True}).status_code, 201)
        w({"value": "99", "title": "Hidden", "published": False})
        self.assertEqual([a["title"] for a in self.client.get("/api/achievements/").json()], ["In business"])
        r = w({"title": "Our team visited the Haram with 40 pilgrims", "note": "Many words. " * 50, "image_url": "/api/images/abc/"})
        self.assertEqual(r.status_code, 201)  # no big number needed, long text and a picture are allowed
        self.assertEqual(w({"title": "x", "image_url": "javascript:alert(1)"}).status_code, 400)
        self.assertIn(self.client.post("/api/manage/achievements/", {"value": "1", "title": "x"}, format="json").status_code, (401, 403))

    # ---------- Trust Centre (all written in the admin panel)
    def test_trust_centre_is_public_to_read_and_staff_only_to_write(self):
        pub = self.client.get("/api/trust/").json()
        self.assertEqual(set(pub), {"licence", "policies", "board", "team"})
        self.assertIn("Booking policy", [p["title"] for p in pub["policies"]])  # starter policies are seeded once
        for path, body in (("trust-policies", {"title": "x"}), ("trust-people", {"name": "Abdul"})):
            self.assertIn(self.client.post(f"/api/manage/{path}/", body, format="json").status_code, (401, 403))
        self.assertIn(self.client.put("/api/manage/trust-licence/", {"number": "X"}, format="json").status_code, (401, 403))

    def test_staff_edit_licence_policies_and_people(self):
        lic = self.client.put("/api/manage/trust-licence/", {"number": "HAB-1234", "authority": "Ministry", "valid_until": "31 Dec 2027", "verify_url": "https://example.gov.bd/x"}, format="json", **self.staff)
        self.assertEqual(lic.status_code, 200)
        self.assertEqual(self.client.put("/api/manage/trust-licence/", {"verify_url": "http://insecure"}, format="json", **self.staff).status_code, 400)
        self.assertEqual(self.client.put("/api/manage/trust-licence/", {"verify_url": "javascript:alert(1)"}, format="json", **self.staff).status_code, 400)
        p = self.client.post("/api/manage/trust-policies/", {"title": "Visa policy", "body": "Line one.\n\nLine two.", "published": True}, format="json", **self.staff)
        self.assertEqual(p.status_code, 201)
        hidden = self.client.post("/api/manage/trust-policies/", {"title": "Draft policy", "published": False}, format="json", **self.staff)
        self.assertEqual(hidden.status_code, 201)
        for body in ({"group": "board", "name": "Mufti Rahim", "role": "Chair", "bio": "Many words " * 40, "photo_url": "/api/images/abc/"}, {"group": "team", "name": "Karim"},
                     {"group": "team", "name": "Secret", "published": False}):
            self.assertEqual(self.client.post("/api/manage/trust-people/", body, format="json", **self.staff).status_code, 201)
        self.assertEqual(self.client.post("/api/manage/trust-people/", {"name": "Bad", "photo_url": "javascript:x"}, format="json", **self.staff).status_code, 400)
        pub = self.client.get("/api/trust/").json()
        self.assertEqual(pub["licence"]["number"], "HAB-1234")
        titles = [x["title"] for x in pub["policies"]]
        self.assertIn("Visa policy", titles)
        self.assertNotIn("Draft policy", titles)
        self.assertEqual([x["name"] for x in pub["board"]], ["Mufti Rahim"])
        self.assertEqual([x["name"] for x in pub["team"]], ["Karim"])
        self.assertEqual(self.client.delete(f"/api/manage/trust-policies/{p.json()['id']}/", **self.staff).status_code, 204)
