import unittest
from scripts.catalog import build


class CatalogTest(unittest.TestCase):
    def test_membership_faces_and_representative(self):
        base = dict(id="a", oracle_id="shared", games=["paper"], name="Dawn // Dusk",
                    set="old", set_name="Old", released_at="2001-01-01", lang="ja",
                    card_faces=[dict(name="Dawn", printed_name="Aube"), dict(name="Dusk")])
        modern = dict(base, id="b", lang="en", set="new", set_name="New", released_at="2020-01-01")
        digital = dict(base, id="c", games=["arena"], oracle_id="digital")
        catalog = build([modern, digital, base], "v1")
        self.assertEqual(len(catalog["cards"]), 1)
        card = catalog["cards"][0]
        self.assertEqual(card["sets"], {"old": "2001-01-01", "new": "2020-01-01"})
        self.assertEqual(card["printing"], "b")
        self.assertEqual(card["aliases"], ["Aube"])
        self.assertIsNone(card["rank"])
