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

    def test_reversible_printings_have_face_level_identity(self):
        p = dict(id="r", games=["paper"], layout="reversible_card", name="Sun // Sun", lang="en",
                 set="sld", collector_number="13", set_name="Secret Lair", released_at="2022-01-01",
                 card_faces=[dict(name="Sun", oracle_id="sun"), dict(name="Sun", oracle_id="sun")])
        card, = build([p], "v")["cards"]
        self.assertEqual((card["name"], card["aliases"], len(card["faces"])), ("Sun", ["Sun // Sun"], 2))
        p["card_faces"][1] = dict(name="Moon", oracle_id="moon")
        p["name"] = "Sun // Moon"
        cards = build([p], "v")["cards"]
        self.assertEqual({c["id"] for c in cards}, {"sun", "moon"})
        self.assertTrue(all(c["numbers"] == {"sld": ["13"]} for c in cards))
