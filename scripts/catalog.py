"""Build the public catalog from Scryfall's default_cards bulk download."""
import gzip
import json
from io import BufferedReader
from pathlib import Path
from urllib.request import Request, urlopen

import ijson


def fetch(url):
    return urlopen(Request(url, headers={"User-Agent": "Setbook/1.0", "Accept": "application/json"}), timeout=120)


def identities(p):
    faces = p.get("card_faces") or [p]
    if p.get("oracle_id"):
        yield p["oracle_id"], p["name"], faces
        return
    grouped = {}
    for face in faces:
        if face.get("oracle_id"):
            grouped.setdefault(face["oracle_id"], []).append(face)
    for oid, variants in grouped.items():
        yield oid, variants[0]["name"], variants


def build(printings, version):
    cards, sets, picks = {}, {}, {}
    for p in printings:
        if "paper" not in p["games"] or p.get("layout") in {"token", "double_faced_token", "emblem", "art_series"}:
            continue
        for oid, name, faces in identities(p):
            code, date = p["set"], p["released_at"]
            sets[code] = p["set_name"]
            c = cards.setdefault(oid, {"id": oid, "sets": {}, "aliases": set(), "numbers": {}})
            c["sets"][code] = min(date, c["sets"].get(code, date))
            if number := p.get("collector_number"):
                c["numbers"].setdefault(code, set()).add(number)
            for f in [p, *faces]:
                c["aliases"].update(f[k] for k in ("name", "printed_name") if f.get(k))
            score = (p["lang"] != "en", p.get("image_status") != "highres_scan", date, p["id"])
            if oid not in picks or score < picks[oid]:
                picks[oid] = score
                c.update(name=name, rank=p.get("edhrec_rank"), printing=p["id"], set=code,
                         faces=[{"name": f["name"], "text": f.get("oracle_text", ""),
                                 "type": f.get("type_line", ""), "image": (f.get("image_uris") or
                                 p.get("image_uris", {})).get("normal")} for f in faces])
    for c in cards.values():
        c["aliases"] = sorted(c["aliases"] - {c["name"], *(f["name"] for f in c["faces"])})
        c["numbers"] = {code: sorted(nums) for code, nums in c["numbers"].items()}
    if not cards:
        raise ValueError("Empty paper catalog")
    return {"version": version, "sets": sets, "cards": list(cards.values())}


def read_printings(response, json_lines):
    raw = BufferedReader(response)
    reader = BufferedReader(gzip.GzipFile(fileobj=raw)) if raw.peek(2).startswith(b"\x1f\x8b") else raw
    if json_lines:
        yield from (json.loads(line) for line in reader if line.strip())
    else:
        yield from ijson.items(reader, "item")


if __name__ == "__main__":
    with fetch("https://api.scryfall.com/bulk-data/default_cards") as response:
        descriptor = json.load(response)
    jsonl = descriptor.get("jsonl_download_uri")
    with fetch(jsonl or descriptor["download_uri"]) as response:
        catalog = build(read_printings(response, bool(jsonl)), descriptor["updated_at"])
    with fetch("https://api.scryfall.com/sets") as response:
        set_list = json.load(response)
    catalog["setReleaseDates"] = {
        entry["code"]: entry["released_at"] for entry in set_list["data"]
        if entry["code"] in catalog["sets"] and entry.get("released_at")
    }
    Path("public/catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")))
