from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class CategoryMigrationTests(TransactionTestCase):
    """Old rows had package_type + period. After 0014 to 0018 they must have category, duration_type, travel_period and is_exclusive."""
    before = [("core", "0013_package_return_date")]
    after = [("core", "0018_exclusive_is_a_shifting_option")]

    def migrate(self, target):
        ex = MigrationExecutor(connection)
        ex.migrate(target)
        return ex.loader.project_state(target).apps

    def tearDown(self):
        self.migrate(MigrationExecutor(connection).loader.graph.leaf_nodes())

    def test_old_rows_are_split_into_the_new_fields(self):
        old = self.migrate(self.before).get_model("core", "Package")
        rows = {
            "shift-short": dict(package_type="shifting", period="akhir"),
            "shift-long": dict(package_type="shifting", period="awal"),
            "exclusive-hajj-2027": dict(package_type="shifting", period="awal"),
            "ns-short": dict(package_type="non_shifting", period="akhir"),
            "ns-long": dict(package_type="non_shifting", period="awal"),
        }
        for slug, f in rows.items():
            old.objects.create(kind="hajj", title=slug, slug=slug, **f)
        new = self.migrate(self.after).get_model("core", "Package")
        got = {p.slug: (p.category, p.duration_type, p.travel_period, p.needs_second_stay, p.is_exclusive) for p in new.objects.all()}
        self.assertEqual(got, {
            "shift-short": ("shifting", "short", "akhir", True, False),
            "shift-long": ("shifting", "long", "awal", True, False),
            # Exclusive is a Shifting option: Shifting, long, Awal Fatra, with a second stay, flagged exclusive
            "exclusive-hajj-2027": ("shifting", "long", "awal", True, True),
            "ns-short": ("non_shifting", "short", "", False, False),
            "ns-long": ("non_shifting", "long", "", False, False),
        })
