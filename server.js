const express = require("express");
const compression = require("compression");
const helmet = require("helmet");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const { feature } = require("topojson-client");

const app = express();
const port = process.env.PORT || 3000;
const directory = __dirname;
const snapshotFile = path.join(directory, "data", "market-snapshot.json");
const cities = JSON.parse(
  readFileSync(path.join(directory, "data", "city-coordinates.json"), "utf8"),
);

app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        upgradeInsecureRequests:
          process.env.NODE_ENV === "production" ? [] : null,
      },
    },
  }),
);
app.use(compression());

app.get("/healthz", (_request, response) => response.json({ status: "ok" }));
app.get("/assets/chart.umd.min.js", (_request, response) => {
  response.sendFile(
    path.join(path.dirname(require.resolve("chart.js")), "chart.umd.min.js"),
    { maxAge: "1d" },
  );
});
app.get("/api/market-data", (_request, response) => {
  response.sendFile(snapshotFile, { maxAge: "1h" });
});

async function start() {
  const { geoAlbers, geoPath } = await import("d3-geo");
  const atlas = require("us-atlas/states-10m.json");
  const states = feature(atlas, atlas.objects.states);
  const excluded = new Set(["02", "15", "60", "66", "69", "72", "78"]);
  const contiguous = {
    type: "FeatureCollection",
    features: states.features.filter((state) => !excluded.has(state.id)),
  };
  const projection = geoAlbers().fitExtent(
    [
      [20, 20],
      [940, 510],
    ],
    contiguous,
  );
  const drawPath = geoPath(projection);
  const geography = {
    source: cities.source,
    states: contiguous.features.map((state) => ({
      id: state.id,
      name: state.properties.name,
      path: drawPath(state),
    })),
    cities: Object.fromEntries(
      Object.entries(cities.cities).map(([id, city]) => {
        const [x, y] = projection([city.longitude, city.latitude]);
        return [
          id,
          {
            x: Math.round(x * 10) / 10,
            y: Math.round(y * 10) / 10,
            name: city.place,
          },
        ];
      }),
    ),
  };
  app.get("/api/geography", (_request, response) => {
    response.set("Cache-Control", "public, max-age=86400").json(geography);
  });
  app.use(express.static(path.join(directory, "public"), { maxAge: "1h" }));
  app.listen(port, () =>
    console.log(`Airfare Dashboard running on port ${port}`),
  );
}

start().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
