# Airfare Intelligence — U.S. city-pair market screening

[Open the interactive case study](https://airfaredashboard.onrender.com/).

## Business question

Which high-demand city-pair markets should a pricing or competitive strategy team investigate further? This independent portfolio case study uses public U.S. Department of Transportation data to build a decision-support dashboard. It demonstrates data sourcing and validation, KPI definition, benchmarking, exploratory visualization and a transparent screening rule.

## Verified findings from the latest snapshot

The saved extract covers 2024 Q1–2026 Q2, with 10,001 unique market-quarter observations from the [DOT Consumer Airfare Report, Table 1](https://data.transportation.gov/Aviation/Consumer-Airfare-Report-Table-1-Top-1-000-Contiguo/4f3n-jbg2). The portal contains 1,001 records in 2024 Q2 and 1,000 in each of the other nine quarters. All records passed the input checks.

In 2026 Q2 the 1,000 listed markets represent approximately 1,068,814 daily one-way passenger trips and a passenger-trip weighted average fare of $271. The screening rule identified 23 markets. Houston–New York City was the highest-demand screened market, with approximately 4,696 trips per day, a $292 average fare, a 16.6% fare premium against its distance-band benchmark and a 56.8% largest-carrier share. This is a recommendation for deeper investigation, not a pricing decision or measure of profitability.

## Reproducible approach

1. Retrieve the official Table 1 route-level data. The previous Table 2 city-level aggregate CSV remains in `datacsv/` as historical project material.
2. Validate each quarter's row count against the source, unique market-quarter keys and positive demand, fare and distance. Carrier share values must be in [0,1].
3. Calculate passenger-weighted fare as Σ(fare × daily passenger trips) / Σ(daily passenger trips). Use the same calculation by distance band (under 500, 500–1,499, 1,500+ miles) within each quarter.
4. Screen markets with daily trips at or above the quarter's 75th percentile (nearest-rank threshold), average fare ≥10% above the applicable band benchmark, and largest carrier share ≥50%.
5. Compare reported quarterly cohorts and matched routes in the same prior-year quarter. Passenger weights vary between periods and no causal relationship is inferred.

The dashboard supports quarter and distance-band selection, city/carrier search, screen-only filtering, interactive trend/scatter/distribution charts, carrier concentration and route detail, sortable records and a filtered CSV export. Actual U.S. state geography uses the US Atlas; representative city points use the [2025 Census place Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.2025.html), with the first named place used where a DOT market groups multiple cities. These points establish geographic context rather than precise airport endpoints.

## Local development and deployment

Node.js 22+ is required. The Express application serves the immutable validated data snapshot and the projected map. Chart.js produces the charts and the server compresses responses. All fonts and runtime assets are served locally.

```sh
npm ci
npm start
```

Open `http://localhost:3000`. Render uses `npm ci` and `npm start`. The `/healthz` endpoint returns the server health status. The dashboard does not require a live third-party API at page-load time.

To refresh data and city coordinates with Python's standard library:

```sh
python scripts/refresh_data.py
python scripts/prepare_geography.py
```

The resulting JSON files include the original source URLs and retrieval information. Review changed periods and test market counts and screening outcomes before publishing a refreshed snapshot.

## Methodological boundaries

Average fare data combines multiple fare and service types. The largest carrier's share is a concentration proxy, not an HHI or evidence of a causal price effect. The screen thresholds are analyst-defined; competitor schedules, capacity, route economics and service differences require additional evidence. See the [DOT report definitions](https://www.transportation.gov/policy/aviation-policy/air-fare-information-consumers).

Built by Prajith P as a business analysis portfolio case study.
