# ✈️ Airfare Intelligence Dashboard

> **Consumer Airfare Report – Table 2: Top 1,000 U.S. City-Pair Markets**  
> A neo-minimalist interactive dashboard built on U.S. DOT Open Data.

---

## Features

- **4 KPI cards** — Total routes, avg fare, highest/lowest fare route
- **Horizontal bar chart** — Top 20 routes by annual avg fare (clickable → highlights table row)
- **Fare distribution histogram** — $50 fare buckets
- **U.S. SVG route map** — Top 10 routes as curved arcs, thickness = passenger volume
- **Year-over-Year trend line** — Average fare across all years
- **Sortable, searchable, paginated data table** with CSV export
- **Filters** — Year, max fare (slider), distance category, text search

---

## Local Dev

```bash
npm install
npm start
# → http://localhost:3000
```

---

## Deploy to Render.com

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) → **New → Web Service**
3. Connect your GitHub repo
4. Render auto-detects `render.yaml` — hit **Deploy**

Or manually:
| Field | Value |
|---|---|
| **Build Command** | `npm install` |
| **Start Command** | `node server.js` |
| **Environment** | Node |

---

## Data Source

[U.S. Department of Transportation – Consumer Airfare Report Table 2](https://data.transportation.gov)  
Built by **Prajith P**
