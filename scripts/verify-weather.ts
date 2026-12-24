import { CITY_COORDINATES } from "../src/server/delivery/eta";
async function main() {
  const cities = Object.entries(CITY_COORDINATES);
  const results = await Promise.all(cities.map(async ([city, point]) => {
    const url = new URL("https://api.open-meteo.com/v1/forecast"); url.search = new URLSearchParams({ latitude: String(point.latitude), longitude: String(point.longitude), current: "temperature_2m,precipitation,rain,weather_code,wind_speed_10m", daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code", forecast_days: "1", timezone: "Asia/Kolkata" }).toString();
    try { const response = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!response.ok) return { city, ok: false, status: response.status }; const data = await response.json() as { current?: Record<string, unknown>; daily?: Record<string, unknown> }; const valid = ["temperature_2m", "precipitation", "rain", "weather_code", "wind_speed_10m"].every((key) => typeof data.current?.[key] === "number") && ["temperature_2m_max", "temperature_2m_min", "precipitation_probability_max", "weather_code"].every((key) => Array.isArray(data.daily?.[key]) && typeof (data.daily[key] as unknown[])[0] === "number"); return { city, ok: valid, current: data.current?.temperature_2m, forecast: data.daily?.temperature_2m_max ? "present" : "missing" }; } catch (error) { return { city, ok: false, error: error instanceof Error ? error.message : "request failed" }; }
  }));
  console.log(JSON.stringify({ provider: "Open-Meteo", cities: results, passed: results.filter((x) => x.ok).length, total: results.length }, null, 2));
  if (results.some((x) => !x.ok)) process.exitCode = 1;
}
void main();
