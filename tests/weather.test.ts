import test from "node:test";
import assert from "node:assert/strict";
import { CITY_COORDINATES } from "../src/server/delivery/eta";
import { effectiveWeatherBudget, recommendScore } from "../src/lib/weather-rules";
import { TtlCache } from "../src/lib/ttl-cache";

test("weather location mapping covers all six requested cities", () => {
  assert.deepEqual(Object.keys(CITY_COORDINATES).sort(), ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"].sort());
  for (const point of Object.values(CITY_COORDINATES)) assert.ok(point.latitude >= -90 && point.latitude <= 90 && point.longitude >= -180 && point.longitude <= 180);
});
test("weather explanations rely on literal menu-name matches and otherwise fall back to ratings", () => {
  const base = { temperature: 34, precipitation: 0, rain: 0, code: 0, windSpeed: 4, time: "now", cached: false };
  assert.match(recommendScore("Mango Lassi", base).reason, /Hot weather/);
  assert.match(recommendScore("Tomato Soup", { ...base, temperature: 20, rain: 2, code: 61 }).reason, /Rainy weather/);
  assert.match(recommendScore("Paneer Tikka", base).reason, /not inferable/);
});
test("weather's optional cap cannot weaken a saved default budget", () => {
  assert.equal(effectiveWeatherBudget(300, undefined), 300);
  assert.equal(effectiveWeatherBudget(300, 250), 250);
  assert.equal(effectiveWeatherBudget(300, 500), 300);
  assert.equal(effectiveWeatherBudget(null, 500), 500);
});
test("weather cache reuses valid entries for ten minutes and expires them", () => {
  const cache = new TtlCache<string>(); cache.set("Pune", "warm", 600_000, 1_000);
  assert.equal(cache.get("Pune", 600_999), "warm"); assert.equal(cache.get("Pune", 601_000), undefined);
});
