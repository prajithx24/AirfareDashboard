export const distanceBand = (miles) =>
  miles < 500 ? "short" : miles < 1500 ? "medium" : "long";

export function weightedFare(records) {
  const volume = records.reduce((sum, record) => sum + record.passengers, 0);
  return volume
    ? records.reduce(
        (sum, record) => sum + record.fare * record.passengers,
        0,
      ) / volume
    : null;
}

export function prepareMarkets(records) {
  const periods = new Map();
  for (const record of records) {
    if (!periods.has(record.period)) periods.set(record.period, []);
    periods
      .get(record.period)
      .push({ ...record, band: distanceBand(record.miles) });
  }

  const periodData = new Map();
  for (const [period, markets] of periods) {
    const volumes = markets
      .map((market) => market.passengers)
      .sort((a, b) => a - b);
    const demandThreshold = volumes[Math.ceil(volumes.length * 0.75) - 1];
    const benchmarks = Object.fromEntries(
      ["short", "medium", "long"].map((band) => [
        band,
        weightedFare(markets.filter((market) => market.band === band)),
      ]),
    );
    const rows = markets.map((market) => {
      const premium = market.fare / benchmarks[market.band] - 1;
      return {
        ...market,
        premium,
        benchmark: benchmarks[market.band],
        screened:
          market.passengers >= demandThreshold &&
          premium >= 0.1 &&
          market.largestShare != null &&
          market.largestShare >= 0.5,
      };
    });
    periodData.set(period, {
      records: rows,
      threshold: demandThreshold,
      benchmarks,
      routes: new Map(rows.map((row) => [row.route, row])),
    });
  }
  return periodData;
}

export function previousYear(period) {
  return `${Number(period.slice(0, 4)) - 1}${period.slice(4)}`;
}

export function filterMarkets(records, band, query) {
  const search = query.trim().toLowerCase();
  return records.filter(
    (record) =>
      (band === "all" || record.band === band) &&
      (!search ||
        `${record.origin} ${record.destination} ${record.largestCarrier || ""} ${record.lowestCarrier || ""}`
          .toLowerCase()
          .includes(search)),
  );
}

export function summarize(records) {
  return {
    count: records.length,
    passengers: records.reduce((total, record) => total + record.passengers, 0),
    fare: weightedFare(records),
    screened: records.filter((record) => record.screened).length,
  };
}
