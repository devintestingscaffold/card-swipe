"""Build the public catalog from Scryfall's default_cards bulk download."""
import gzip
import json
from io import BufferedReader
from pathlib import Path
from urllib.request import Request, urlopen

import ijson


def fetch(url):
    return urlopen(Request(url, headers={"User-Agent": "MissingCardReviewer/1.0", "Accept": "application/json"}), timeout=120)


def build(printings, version):
    cards, sets, picks = {}, {}, {}
    for p in printings:
        oid = p.get("oracle_id")
        if not oid or "paper" not in p["games"] or p.get("layout") in {"token", "double_faced_token", "emblem", "art_series"}:
            continue
        code, date = p["set"], p["released_at"]
        sets[code] = p["set_name"]
        c = cards.setdefault(oid, {"id": oid, "sets": {}, "aliases": set()})
        c["sets"][code] = min(date, c["sets"].get(code, date))
        faces = p.get("card_faces") or [p]
        for f in [p, *faces]:
            c["aliases"].update(f[k] for k in ("name", "printed_name") if f.get(k))
        score = (p["lang"] != "en", p.get("image_status") != "highres_scan", date, p["id"])
        if oid not in picks or score < picks[oid]:
            picks[oid] = score
            c.update(name=p["name"], rank=p.get("edhrec_rank"), printing=p["id"], set=code,
                     faces=[{"name": f["name"], "text": f.get("oracle_text", ""),
                             "type": f.get("type_line", ""), "image": (f.get("image_uris") or
                             p.get("image_uris", {})).get("normal")} for f in faces])
    for c in cards.values():
        c["aliases"] = sorted(c["aliases"] - {c["name"], *(f["name"] for f in c["faces"])})
    if not cards:
        raise ValueError("Empty paper catalog")
    return {"version": version, "sets": sets, "cards": list(cards.values())}


if __name__ == "__main__":
    with fetch("https://api.scryfall.com/bulk-data/default_cards") as response:
        descriptor = json.load(response)
    url = descriptor.get("jsonl_download_uri") or descriptor["download_uri"]
    with fetch(url) as response:
        raw = BufferedReader(response)
        reader = BufferedReader(gzip.GzipFile(fileobj=raw)) if raw.peek(2).startswith(b"\x1f\x8b") else raw
        printings = (json.loads(line) for line in reader if line.strip()) if descriptor.get("jsonl_download_uri") else ijson.items(reader, "item")
        catalog = build(printings, descriptor["updated_at"])
    Path("public/catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")))
