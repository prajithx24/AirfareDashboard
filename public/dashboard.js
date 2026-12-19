import {
  filterMarkets,
  prepareMarkets,
  previousYear,
  summarize,
} from "./analysis.js";

const $ = (id) => document.getElementById(id);
const text = (id, value) => {
  $(id).textContent = value;
};
const money = (n) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }).format(n);
const count = (n) => (n == null ? "—" : Math.round(n).toLocaleString("en-US"));
const percentage = (n) => (n == null ? "—" : `${(n * 100).toFixed(1)}%`);
const signed = (n) =>
  n == null ? "—" : `${n >= 0 ? "+" : "−"}${percentage(Math.abs(n))}`;
const city = (label) => label.replace(/ \(Metropolitan Area\)/g, "");
const routeName = (record) =>
  `${city(record.origin)} ↔ ${city(record.destination)}`;
const state = {
  period: "",
  band: "all",
  query: "",
  screenedOnly: false,
  selected: null,
  sort: "passengers",
  descending: true,
  page: 1,
};
const charts = new Map();
const PAGE_SIZE = 10;
const COLORS = {
  violet: "#8c8aff",
  muted: "#a8b3ca",
  grid: "#2a3449",
  amber: "#f4ba6d",
  cyan: "#7ad8d5",
  violetFill: "#8b87ff45",
};
let data,
  geography,
  periods,
  visible = [];

function createChart(id, configuration) {
  charts.get(id)?.destroy();
  const chart = new window.Chart($(id), configuration);
  charts.set(id, chart);
  return chart;
}

const chartOptions = () => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: {
    duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 250,
  },
  plugins: {
    legend: {
      labels: {
        usePointStyle: true,
        boxWidth: 9,
        boxHeight: 9,
        padding: 15,
        color: COLORS.muted,
      },
    },
    tooltip: {
      displayColors: false,
      backgroundColor: "#262e40",
      titleColor: "#fff",
      bodyColor: "#f0f3ff",
      padding: 12,
    },
  },
});
const axis = (title, tickCallback) => ({
  grid: { color: COLORS.grid },
  border: { display: false },
  ticks: {
    color: COLORS.muted,
    callback: tickCallback,
    maxTicksLimit: 7,
    font: { size: 11 },
  },
  title: {
    display: !!title,
    text: title,
    color: COLORS.muted,
    font: { size: 11 },
  },
});

const shownVisualizations = new Set();
const visualizations = {
  trend: renderTrend,
  scatter: renderScatter,
  distribution: renderDistribution,
  concentration: renderConcentration,
  map: renderMap,
};

function refreshVisualization(id) {
  if (shownVisualizations.has(id)) visualizations[id]();
}

function observeVisualizations() {
  if (!window.IntersectionObserver) {
    for (const id of Object.keys(visualizations)) shownVisualizations.add(id);
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const id = entry.target.id;
      observer.unobserve(entry.target);
      shownVisualizations.add(id);
      visualizations[id]();
    }
  }, { rootMargin: '260px 0px' });
  for (const id of Object.keys(visualizations)) observer.observe($(id));
}

function updateFilters() {
  state.period = $("period").value;
  state.band = $("band").value;
  state.query = $("search").value;
  state.screenedOnly = $("screen-only").checked;
  state.page = 1;
  render();
}

function selectMarket(route) {
  if (!visible.some((record) => record.route === route)) return;
  state.selected = route;
  renderSelection();
  refreshVisualization("scatter");
  refreshVisualization("map");
  const index = sortedRecords().findIndex((record) => record.route === route);
  state.page = Math.floor(index / PAGE_SIZE) + 1;
  renderTable();
}

function currentMarkets() {
  return periods.get(state.period);
}

function render() {
  const current = currentMarkets();
  visible = filterMarkets(current.records, state.band, state.query).filter(
    (record) => !state.screenedOnly || record.screened,
  );
  if (!visible.some((record) => record.route === state.selected)) {
    state.selected =
      [...visible].sort((a, b) => b.passengers - a.passengers)[0]?.route ??
      null;
  }
  const stats = summarize(visible),
    prior = periods.get(previousYear(state.period));
  text(
    "status",
    `${count(stats.count)} of ${count(current.records.length)} markets · ${state.period} · ${count(data.records.length)} total market-quarter observations`,
  );
  text("count", count(stats.count));
  text(
    "count-note",
    `${count(current.records.length)} markets reported in the quarter`,
  );
  text("demand", count(stats.passengers));
  text("fare", money(stats.fare));
  text("fare-note", "Passenger-trip weighted average of listed market fares");
  text("screen-count", count(stats.screened));
  text(
    "screen-note",
    `Quarterly high-demand threshold: ${count(current.threshold)} trips/day`,
  );
  renderInsights(stats, prior);
  for (const id of Object.keys(visualizations)) refreshVisualization(id);
  renderSelection();
  renderTable();
}

function renderInsights(stats, prior) {
  const highest = [...visible].sort((a, b) => b.passengers - a.passengers)[0];
  const flagged = [...visible]
    .filter((record) => record.screened)
    .sort((a, b) => b.passengers - a.passengers);
  text(
    "insight-demand",
    highest
      ? `${routeName(highest)} leads this view at ${count(highest.passengers)} one-way trips per day.`
      : "No markets match the current filters. Adjust the quarter, search or distance band.",
  );
  text(
    "insight-screen",
    flagged.length
      ? `${count(flagged.length)} markets meet all three screening rules. ${routeName(flagged[0])} is the highest-demand candidate, with a ${percentage(flagged[0].premium)} premium to its distance-band fare.`
      : "No markets in this view meet all three thresholds. The screen is a prioritization tool, not a prediction.",
  );
  if (!stats.count) {
    text(
      "insight-next",
      "Reset or broaden the filters to continue the analysis.",
    );
    return;
  }
  const matched = prior
    ? visible.filter((record) => prior.routes.has(record.route))
    : [];
  if (matched.length) {
    const currentMatched = summarize(matched);
    const priorMatched = summarize(
      matched.map((record) => prior.routes.get(record.route)),
    );
    const change = currentMatched.fare / priorMatched.fare - 1;
    text(
      "insight-next",
      `${count(matched.length)} matched markets show a ${signed(change)} year-over-year weighted fare change. Investigate schedules, fare classes and competitive capacity before acting.`,
    );
  } else {
    text(
      "insight-next",
      "Use the carrier comparison and demand trend to validate the shortlist, then examine route-specific costs and service differences.",
    );
  }
}

function renderTrend() {
  const values = data.periods.map((period) =>
    summarize(
      filterMarkets(periods.get(period).records, state.band, state.query),
    ),
  );
  const options = chartOptions();
  createChart("trend", {
    type: "line",
    data: {
      labels: data.periods,
      datasets: [
        {
          label: "Weighted fare",
          data: values.map((value) => value.fare),
          borderColor: COLORS.violet,
          backgroundColor: COLORS.violetFill,
          pointRadius: data.periods.map((period) =>
            period === state.period ? 5 : 2,
          ),
          pointHoverRadius: 6,
          pointBackgroundColor: COLORS.violet,
          tension: 0,
          fill: true,
          yAxisID: "fare",
        },
        {
          label: "Daily trips",
          data: values.map((value) => value.passengers || null),
          borderColor: COLORS.cyan,
          backgroundColor: COLORS.cyan,
          pointRadius: 2,
          pointHoverRadius: 5,
          tension: 0,
          fill: false,
          yAxisID: "demand",
        },
      ],
    },
    options: {
      ...options,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: axis("", function (value) {
          return this.getLabelForValue(value);
        }),
        fare: { ...axis("Average fare", money), position: "left" },
        demand: {
          ...axis("Daily trips", (value) =>
            value >= 1000000
              ? `${(value / 1000000).toFixed(2)}m`
              : `${Math.round(value / 1000)}k`,
          ),
          position: "right",
          grid: { drawOnChartArea: false },
        },
      },
    },
  });
}

const thresholds = {
  id: "marketThresholds",
  beforeDatasetsDraw(chart) {
    const {
      ctx,
      chartArea,
      scales: { x, y },
    } = chart;
    if (!chartArea) return;
    const xPos = x.getPixelForValue(currentMarkets().threshold),
      yPos = y.getPixelForValue(0.1);
    if (xPos > chartArea.right || yPos < chartArea.top) return;
    ctx.save();
    ctx.fillStyle = "#c99d6630";
    ctx.fillRect(
      Math.max(chartArea.left, xPos),
      chartArea.top,
      Math.max(0, chartArea.right - Math.max(chartArea.left, xPos)),
      Math.max(0, Math.min(chartArea.bottom, yPos) - chartArea.top),
    );
    ctx.beginPath();
    ctx.strokeStyle = "#d3ae7bb0";
    ctx.setLineDash([4, 5]);
    if (xPos >= chartArea.left && xPos <= chartArea.right) {
      ctx.moveTo(xPos, chartArea.top);
      ctx.lineTo(xPos, chartArea.bottom);
    }
    if (yPos >= chartArea.top && yPos <= chartArea.bottom) {
      ctx.moveTo(chartArea.left, yPos);
      ctx.lineTo(chartArea.right, yPos);
    }
    ctx.stroke();
    ctx.restore();
  },
};

function scatterPoints(records) {
  return records.map((record) => ({
    x: record.passengers,
    y: record.premium,
    record,
  }));
}

function renderScatter() {
  const selected = visible.find((record) => record.route === state.selected);
  const ordinary = visible.filter(
      (record) => !record.screened && record !== selected,
    ),
    screened = visible.filter(
      (record) => record.screened && record !== selected,
    );
  const options = chartOptions();
  createChart("scatter", {
    type: "scatter",
    plugins: [thresholds],
    data: {
      datasets: [
        {
          label: "Other",
          data: scatterPoints(ordinary),
          backgroundColor: "#8c88ef90",
          pointRadius: 3,
          pointHoverRadius: 6,
        },
        {
          label: "Screened",
          data: scatterPoints(screened),
          backgroundColor: COLORS.amber,
          pointRadius: 5,
          pointHoverRadius: 7,
        },
        {
          label: "Selected",
          data: scatterPoints(selected ? [selected] : []),
          backgroundColor: COLORS.cyan,
          borderColor: "#e6fffd",
          borderWidth: 1,
          pointRadius: 7,
          pointHoverRadius: 8,
        },
      ],
    },
    options: {
      ...options,
      plugins: {
        ...options.plugins,
        legend: { display: false },
        tooltip: {
          ...options.plugins.tooltip,
          callbacks: {
            title: (items) =>
              items.length ? routeName(items[0].raw.record) : "",
            label: (item) => [
              `${count(item.raw.x)} trips/day`,
              `${money(item.raw.record.fare)} average fare`,
              `${signed(item.raw.y)} vs band`,
            ],
          },
        },
      },
      onClick: (_event, elements, chart) => {
        if (elements.length)
          selectMarket(
            chart.data.datasets[elements[0].datasetIndex].data[
              elements[0].index
            ].record.route,
          );
      },
      scales: {
        x: axis(
          "Daily one-way passenger trips",
          (value) => `${Math.round(value / 1000)}k`,
        ),
        y: axis(
          "Fare premium vs distance band",
          (value) => `${Math.round(value * 100)}%`,
        ),
      },
    },
  });
}

function renderDistribution() {
  const bins = new Map();
  for (const record of visible) {
    const lower = Math.floor(record.fare / 50) * 50;
    bins.set(lower, (bins.get(lower) || 0) + 1);
  }
  const range = [...bins.keys()].sort((a, b) => a - b),
    labels = [];
  if (range.length) {
    for (let value = range[0]; value <= range.at(-1); value += 50)
      labels.push(value);
  }
  const options = chartOptions();
  createChart("distribution", {
    type: "bar",
    data: {
      labels: labels.map((value) => `$${value}–${value + 50}`),
      datasets: [
        {
          label: "Markets",
          data: labels.map((value) => bins.get(value) || 0),
          backgroundColor: "#8b87efb5",
          borderRadius: 5,
          borderSkipped: false,
        },
      ],
    },
    options: {
      ...options,
      plugins: { ...options.plugins, legend: { display: false } },
      scales: {
        x: axis("", function (value) {
          return this.getLabelForValue(value);
        }),
        y: { ...axis("Markets", count), beginAtZero: true },
      },
    },
  });
}

function renderConcentration() {
  const bands = ["Under 30%", "30–49%", "50–69%", "70%+", "Unknown"];
  const totals = [0, 0, 0, 0, 0];
  for (const record of visible) {
    const share = record.largestShare;
    totals[
      share == null
        ? 4
        : share < 0.3
          ? 0
          : share < 0.5
            ? 1
            : share < 0.7
              ? 2
              : 3
    ]++;
  }
  const options = chartOptions();
  createChart("concentration", {
    type: "bar",
    data: {
      labels: bands,
      datasets: [
        {
          label: "Markets",
          data: totals,
          backgroundColor: [
            "#6b80bb",
            "#8483e5",
            "#e5ac73",
            "#efc48d",
            "#7a8498",
          ],
          borderRadius: 5,
          borderSkipped: false,
        },
      ],
    },
    options: {
      ...options,
      indexAxis: "y",
      plugins: { ...options.plugins, legend: { display: false } },
      scales: {
        x: { ...axis("Markets", count), beginAtZero: true },
        y: axis("", function (value) {
          return this.getLabelForValue(value);
        }),
      },
    },
  });
}

function svgElement(name, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes))
    element.setAttribute(key, value);
  return element;
}

function renderMap() {
  const map = $("map");
  map.replaceChildren();
  for (const shape of geography.states)
    map.append(svgElement("path", { d: shape.path, class: "map-state" }));
  const top = [...visible]
    .sort((a, b) => b.passengers - a.passengers)
    .slice(0, 15);
  const selected = visible.find((record) => record.route === state.selected);
  if (selected && !top.includes(selected)) top.push(selected);
  const max = Math.max(1, ...top.map((record) => record.passengers));
  const marked = new Map();
  for (const record of top) {
    const origin = geography.cities[record.originId],
      destination = geography.cities[record.destinationId];
    if (!origin || !destination) continue;
    const dx = destination.x - origin.x,
      dy = destination.y - origin.y,
      length = Math.hypot(dx, dy);
    const bend = Math.min(90, length * 0.22);
    const midX =
        (origin.x + destination.x) / 2 + (length ? (dy / length) * bend : 0),
      midY =
        (origin.y + destination.y) / 2 - (length ? (dx / length) * bend : 0);
    const isSelected = record.route === state.selected;
    const line = svgElement("path", {
      d: `M ${origin.x} ${origin.y} Q ${midX} ${midY} ${destination.x} ${destination.y}`,
      class: `map-line${record.screened ? " screened" : ""}${isSelected ? " selected" : ""}`,
      "stroke-width": 1.1 + 3.8 * Math.sqrt(record.passengers / max),
      tabindex: 0,
      role: "button",
      "data-route": record.route,
      "aria-label": `${routeName(record)}, ${count(record.passengers)} daily trips`,
    });
    const title = svgElement("title", {});
    title.textContent = `${routeName(record)} · ${count(record.passengers)} trips/day · ${money(record.fare)}`;
    line.append(title);
    line.addEventListener("click", () => selectMarket(record.route));
    line.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectMarket(record.route);
        map
          .querySelector(`[data-route="${record.route}"]`)
          ?.focus({ preventScroll: true });
      }
    });
    map.append(line);
    marked.set(record.originId, origin);
    marked.set(record.destinationId, destination);
  }
  for (const position of marked.values())
    map.append(
      svgElement("circle", {
        cx: position.x,
        cy: position.y,
        r: 3.5,
        class: "map-city",
      }),
    );
  if (selected) {
    for (const [id, name] of [
      [selected.originId, selected.origin],
      [selected.destinationId, selected.destination],
    ]) {
      const point = geography.cities[id];
      if (!point) continue;
      const label = svgElement("text", {
        x: point.x + 6,
        y: point.y - 7,
        class: "map-label",
      });
      label.textContent = city(name).split(",")[0];
      map.append(label);
    }
  }
}

function renderSelection() {
  const record = visible.find((item) => item.route === state.selected);
  text("route-heading", record ? routeName(record) : "No matching market");
  text("route-flag", record?.screened ? "Meets screen" : "Market detail");
  text("route-fare", money(record?.fare));
  text("route-demand", count(record?.passengers));
  text("route-distance", record ? `${count(record.miles)} mi` : "—");
  text("route-premium", signed(record?.premium));
  text(
    "largest",
    record && record.largestCarrier
      ? `${record.largestCarrier} · ${percentage(record.largestShare)} share · ${money(record.largestFare)}`
      : "—",
  );
  text(
    "lowest",
    record && record.lowestCarrier
      ? `${record.lowestCarrier} · ${percentage(record.lowestShare)} share · ${money(record.lowestFare)}`
      : "—",
  );
  $("share-fill").style.width = `${(record?.largestShare ?? 0) * 100}%`;
  const previous = record
    ? periods.get(previousYear(record.period))?.routes.get(record.route)
    : null;
  text(
    "route-yoy",
    previous
      ? `Same quarter last year: ${signed(record.fare / previous.fare - 1)} fare change; ${signed(record.passengers / previous.passengers - 1)} demand change.`
      : "A same-quarter prior-year comparison is unavailable for this market.",
  );
  text(
    "route-action",
    record
      ? record.screened
        ? "Prioritize for competitive diligence: strong demand, a fare premium and a leading carrier above the concentration threshold."
        : "Review individual indicators and market context before assigning priority. This market does not meet all three screen conditions."
      : "Choose a market from the map, scatter chart or table.",
  );
}

function sortedRecords() {
  const direction = state.descending ? -1 : 1;
  return [...visible].sort((a, b) => {
    const first = a[state.sort],
      second = b[state.sort];
    if (first == null) return 1;
    if (second == null) return -1;
    return (
      direction *
      (typeof first === "string" ? first.localeCompare(second) : first - second)
    );
  });
}

function renderTable() {
  const records = sortedRecords(),
    pages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  state.page = Math.min(state.page, pages);
  const start = (state.page - 1) * PAGE_SIZE,
    rows = $("rows");
  rows.replaceChildren();
  for (const record of records.slice(start, start + PAGE_SIZE)) {
    const row = document.createElement("tr");
    if (record.route === state.selected) row.classList.add("active");
    const first = document.createElement("td"),
      button = document.createElement("button");
    button.type = "button";
    button.dataset.route = record.route;
    button.textContent = routeName(record);
    button.addEventListener("click", (event) => {
      selectMarket(record.route);
      if (event.detail === 0)
        rows
          .querySelector(`[data-route="${record.route}"]`)
          ?.focus({ preventScroll: true });
    });
    first.append(button);
    row.append(first);
    for (const value of [
      count(record.passengers),
      money(record.fare),
      count(record.miles),
      signed(record.premium),
      percentage(record.largestShare),
    ]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    const last = document.createElement("td"),
      flag = document.createElement("span");
    flag.className = `flag${record.screened ? " yes" : ""}`;
    flag.textContent = record.screened ? "Review" : "—";
    last.append(flag);
    row.append(last);
    rows.append(row);
  }
  if (!records.length) {
    const row = document.createElement("tr"),
      cell = document.createElement("td");
    cell.colSpan = 7;
    cell.textContent = "No markets match these filters.";
    row.append(cell);
    rows.append(row);
  }
  text("table-result", `${count(records.length)} records`);
  text(
    "page-label",
    records.length
      ? `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, records.length)} of ${count(records.length)}`
      : "No records",
  );
  $("previous").disabled = state.page <= 1;
  $("next").disabled = state.page >= pages;
  for (const button of document.querySelectorAll("th button[data-sort]")) {
    const th = button.closest("th");
    if (button.dataset.sort === state.sort)
      th.setAttribute(
        "aria-sort",
        state.descending ? "descending" : "ascending",
      );
    else th.removeAttribute("aria-sort");
  }
}

function csvField(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function exportCsv() {
  const fields = [
    "period",
    "origin",
    "destination",
    "passengers",
    "fare",
    "miles",
    "benchmark",
    "premium",
    "largestCarrier",
    "largestShare",
    "largestFare",
    "lowestCarrier",
    "lowestShare",
    "lowestFare",
    "screened",
  ];
  const csv = [
    fields.join(","),
    ...sortedRecords().map((record) =>
      fields.map((field) => csvField(record[field])).join(","),
    ),
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `airfare-markets-${state.period.replace(" ", "-")}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function initialize() {
  try {
    const [marketResponse, geoResponse] = await Promise.all([
      fetch("/api/market-data"),
      fetch("/api/geography"),
    ]);
    if (!marketResponse.ok || !geoResponse.ok)
      throw new Error("Data unavailable");
    [data, geography] = await Promise.all([
      marketResponse.json(),
      geoResponse.json(),
    ]);
    periods = prepareMarkets(data.records);
    for (const period of [...data.periods].reverse())
      $("period").add(new Option(period, period));
    state.period = data.periods.at(-1);
    $("period").value = state.period;
    text(
      "snapshot-label",
      `${count(data.records.length)} observations · ${data.periods[0]}–${data.periods.at(-1)} · retrieved ${data.retrieved}`,
    );
    window.Chart.defaults.font.family = "Inter, system-ui, sans-serif";
    window.Chart.defaults.color = COLORS.muted;
    $("period").disabled = false;
    $("export").disabled = false;
    $("dashboard").hidden = false;
    observeVisualizations();
    for (const id of ["period", "band", "screen-only"])
      $(id).addEventListener("change", updateFilters);
    let searchTimer;
    $("search").addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(updateFilters, 120);
    });
    $("reset").addEventListener("click", () => {
      clearTimeout(searchTimer);
      $("period").value = data.periods.at(-1);
      $("band").value = "all";
      $("search").value = "";
      $("screen-only").checked = false;
      state.sort = "passengers";
      state.descending = true;
      updateFilters();
    });
    $("export").addEventListener("click", exportCsv);
    $("previous").addEventListener("click", () => {
      state.page--;
      renderTable();
    });
    $("next").addEventListener("click", () => {
      state.page++;
      renderTable();
    });
    for (const button of document.querySelectorAll("th button[data-sort]"))
      button.addEventListener("click", () => {
        const key = button.dataset.sort;
        if (key === state.sort) state.descending = !state.descending;
        else {
          state.sort = key;
          state.descending = key !== "origin";
        }
        state.page = 1;
        renderTable();
      });
    render();
  } catch (error) {
    text(
      "status",
      "The dashboard data could not be loaded. Please refresh to retry.",
    );
    console.error(error);
  }
}

initialize();
