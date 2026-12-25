import "server-only";
import { and, asc, desc, eq, lte } from "drizzle-orm";
import { getDatabase } from "@/db";
import { dishes, restaurants } from "@/db/schema";
import { dishIsSafe, dishMatchesDiet } from "@/lib/dietary";
import { CITY_COORDINATES } from "@/server/delivery/eta";
import { getUserProfile } from "@/server/commerce/service";
import { effectiveWeatherBudget, recommendScore } from "@/lib/weather-rules";
import { TtlCache } from "@/lib/ttl-cache";

export type Weather = { temperature: number; precipitation: number; rain: number; code: number; windSpeed: number; time: string; forecast?: { temperatureHigh: number; temperatureLow: number; precipitationProbability: number; code: number }; cached: boolean };
const cache = new TtlCache<Weather>();
const weatherCodes: Record<number, string> = { 0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "cloudy", 45: "foggy", 48: "foggy", 51: "drizzle", 53: "drizzle", 55: "drizzle", 61: "rainy", 63: "rainy", 65: "rainy", 71: "snow", 73: "snow", 75: "snow", 80: "rain showers", 81: "rain showers", 82: "rain showers", 95: "thunderstorms" };
export async function getWeather(city: string): Promise<Weather | null> {
  const point = CITY_COORDINATES[city]; if (!point) return null;
  const stale = cache.get(city, Date.now(), true);
  const existing = cache.get(city); if (existing) return { ...existing, cached: true };
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({ latitude: String(point.latitude), longitude: String(point.longitude), current: "temperature_2m,precipitation,rain,weather_code,wind_speed_10m", daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code", forecast_days: "1", timezone: "Asia/Kolkata" }).toString();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000), next: { revalidate: 600 } });
      if (!response.ok) {
        if (attempt === 0 && (response.status === 429 || response.status >= 500)) { await new Promise((resolve) => setTimeout(resolve, 250)); continue; }
        return stale ? { ...stale, cached: true } : null;
      }
      const data = await response.json() as { current?: { temperature_2m?: number; precipitation?: number; rain?: number; weather_code?: number; wind_speed_10m?: number; time?: string }; daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[]; weather_code?: number[] } };
      const c = data.current; if (!c || ![c.temperature_2m, c.precipitation, c.rain, c.weather_code, c.wind_speed_10m].every(Number.isFinite)) { if (attempt === 0) continue; return stale ? { ...stale, cached: true } : null; }
      const forecastValues = [data.daily?.temperature_2m_max?.[0], data.daily?.temperature_2m_min?.[0], data.daily?.precipitation_probability_max?.[0], data.daily?.weather_code?.[0]];
      const forecast = forecastValues.every(Number.isFinite) ? { temperatureHigh: forecastValues[0]!, temperatureLow: forecastValues[1]!, precipitationProbability: forecastValues[2]!, code: forecastValues[3]! } : undefined;
      const value = { temperature: c.temperature_2m!, precipitation: c.precipitation!, rain: c.rain!, code: c.weather_code!, windSpeed: c.wind_speed_10m!, time: c.time ?? new Date().toISOString(), forecast, cached: false };
      cache.set(city, value, 10 * 60_000); return value;
    } catch { if (attempt === 0) { await new Promise((resolve) => setTimeout(resolve, 250)); continue; } return stale ? { ...stale, cached: true } : null; }
  }
  return stale ? { ...stale, cached: true } : null;
}
export async function weatherRecommendations(userId: string, maxBudget?: number, restrictions: string[] = [], cityOverride?: string) {
  const profile = await getUserProfile(userId); const city = cityOverride && CITY_COORDINATES[cityOverride] ? cityOverride : profile.city; const budget = effectiveWeatherBudget(profile.defaultBudget, maxBudget); const weather = await getWeather(city); if (!weather) return { city, weather: null, recommendations: [], attribution: "Weather data by Open-Meteo" };
  const db = getDatabase();
  const rows = await db.select({ dish: dishes, restaurant: restaurants }).from(dishes).innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id)).where(and(eq(restaurants.city, city), eq(restaurants.isOpen, true), budget === undefined ? undefined : lte(dishes.price, budget))).orderBy(desc(restaurants.rating), desc(dishes.rating), asc(dishes.price));
  const safe = rows.filter(({ dish }) => dishMatchesDiet(dish, profile.diet) && dishIsSafe(dish, { diet: profile.diet, allergens: [...profile.allergens, ...restrictions] }));
  const recommendations = safe.map(({ dish, restaurant }) => ({ dishId: dish.id, dishName: dish.name, price: dish.price, spiceLevel: dish.spiceLevel, prepMinutes: dish.prepMinutes, dishRating: dish.rating, restaurantId: restaurant.id, restaurantName: restaurant.name, cuisine: restaurant.cuisine, restaurantRating: restaurant.rating, ...recommendScore(dish.name, weather) })).sort((a, b) => b.score - a.score || b.restaurantRating - a.restaurantRating || b.dishRating - a.dishRating).slice(0, 8);
  return { city, weather: { ...weather, summary: weatherCodes[weather.code] ?? "current conditions" }, recommendations, attribution: "Weather data by Open-Meteo (open-meteo.com)" };
}
