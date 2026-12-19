"""Match DOT city markets to representative Census place coordinates."""

import csv
import io
import json
from pathlib import Path
import re
import sys
from urllib.request import urlopen
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_place_national.zip"
ALIASES = {
    "New York City": "New York", "Martha's Vineyard": "Vineyard Haven",
    "Boise": "Boise City", "Indianapolis": "Indianapolis city (balance)",
    "Nashville": "Nashville-Davidson metropolitan government (balance)",
}


def normalize(name):
    return re.sub(r" (city|town|village|borough|CDP|municipality)$", "", name, flags=re.I).casefold()


def main():
    archive = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urlopen(SOURCE, timeout=60).read()
    with zipfile.ZipFile(io.BytesIO(archive)) as zipped:
        with zipped.open(zipped.namelist()[0]) as places_file:
            rows = list(csv.DictReader(io.TextIOWrapper(places_file, encoding="utf-8"), delimiter="|"))
    places = {}
    for row in rows:
        key = (row["USPS"], normalize(row["NAME"]))
        places.setdefault(key, []).append(row)

    data = json.loads((ROOT / "data/market-snapshot.json").read_text(encoding="utf-8"))
    cities = {str(record[id_field]): record[name_field] for record in data["records"]
              for id_field, name_field in (("originId", "origin"), ("destinationId", "destination"))}
    matched = {}
    for city_id, city in sorted(cities.items()):
        name, state = city.split(", ", 1)
        state = state[:2]
        name = name.split("/")[0]
        name = ALIASES.get(name, name)
        candidates = places.get((state, name.casefold()), [])
        if not candidates:
            print("Unmapped:", city)
            continue
        # Prefer an incorporated place over a census-designated place if the names overlap.
        chosen = sorted(candidates, key=lambda item: (item["LSAD"] == "57", -float(item["ALAND"])))[0]
        matched[city_id] = {
            "place": chosen["NAME"], "state": state,
            "longitude": float(chosen["INTPTLONG"]), "latitude": float(chosen["INTPTLAT"]),
        }
    (ROOT / "data/city-coordinates.json").write_text(json.dumps({
        "source": SOURCE, "method": "Census representative place point; first named city of multi-city market", "cities": matched,
    }, indent=2), encoding="utf-8")
    print(f"Mapped {len(matched)} of {len(cities)} city markets.")


if __name__ == "__main__":
    main()
