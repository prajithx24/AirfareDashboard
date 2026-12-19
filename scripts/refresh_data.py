"""Download and validate the DOT city-pair snapshot used by the dashboard."""

import collections
import datetime as dt
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
API = "https://data.transportation.gov/resource/4f3n-jbg2.json"
FIRST_YEAR = 2024
FIELDS = (
    "year,quarter,citymarketid_1,citymarketid_2,city1,city2,nsmiles,passengers,"
    "fare,carrier_lg,large_ms,fare_lg,carrier_low,lf_ms,fare_low"
)


def fetch(params):
    request = Request(f"{API}?{urlencode(params)}", headers={"User-Agent": "Airfare portfolio analysis/1.0"})
    with urlopen(request, timeout=60) as response:
        return json.load(response)


def number(row, field):
    value = row.get(field)
    return round(float(value), 4) if value is not None else None


def main():
    periods = fetch({
        "$select": "year,quarter,count(*) as records",
        "$where": f"year >= {FIRST_YEAR}",
        "$group": "year,quarter",
        "$order": "year,quarter",
        "$limit": "100",
    })
    records = []
    seen = set()
    exclusions = collections.Counter()
    for period in periods:
        year, quarter = int(period["year"]), int(period["quarter"])
        rows = fetch({
            "$select": FIELDS,
            "$where": f"year={year} AND quarter={quarter}",
            "$order": "citymarketid_1,citymarketid_2",
            "$limit": "2000",
        })
        assert len(rows) == int(period["records"]), (year, quarter, len(rows))
        for row in rows:
            city_a, city_b = int(row["citymarketid_1"]), int(row["citymarketid_2"])
            key = (year, quarter, *sorted((city_a, city_b)))
            if key in seen:
                raise ValueError(f"Duplicate market-period: {key}")
            seen.add(key)
            passengers, fare, miles = (number(row, f) for f in ("passengers", "fare", "nsmiles"))
            if not passengers or not fare or not miles or min(passengers, fare, miles) <= 0:
                exclusions["missing or nonpositive demand, fare or distance"] += 1
                continue
            record = {
                "period": f"{year} Q{quarter}",
                "route": f"{min(city_a, city_b)}-{max(city_a, city_b)}",
                "originId": city_a, "destinationId": city_b,
                "origin": row["city1"], "destination": row["city2"],
                "miles": miles, "passengers": passengers, "fare": fare,
                "largestCarrier": row.get("carrier_lg"),
                "largestShare": number(row, "large_ms"),
                "largestFare": number(row, "fare_lg"),
                "lowestCarrier": row.get("carrier_low"),
                "lowestShare": number(row, "lf_ms"),
                "lowestFare": number(row, "fare_low"),
            }
            for field in ("largestShare", "lowestShare"):
                assert record[field] is None or 0 <= record[field] <= 1, (key, field)
            records.append(record)
        print(f"{year} Q{quarter}: {len(rows):,} source records")

    data = {
        "source": "https://data.transportation.gov/Aviation/Consumer-Airfare-Report-Table-1-Top-1-000-Contiguo/4f3n-jbg2",
        "retrieved": dt.datetime.now(dt.timezone.utc).date().isoformat(),
        "periods": [f"{item['year']} Q{item['quarter']}" for item in periods],
        "sourceRows": len(seen),
        "exclusions": dict(exclusions),
        "records": records,
    }
    destination = ROOT / "data" / "market-snapshot.json"
    destination.parent.mkdir(exist_ok=True)
    destination.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Validated {len(records):,} market-quarter records; {destination.stat().st_size:,} bytes.")


if __name__ == "__main__":
    main()
