import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";
import { dishIsSafe, dishMatchesDiet } from "../src/lib/dietary";
import type { ClassifiedDish } from "../src/lib/dietary";
loadEnvConfig(process.cwd());

const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for weather integration testing");
const database = neon(databaseUrl);
const allCities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const cities = (process.env.WEATHER_CITIES ?? allCities.join(",")).split(",").map((city) => city.trim()).filter((city) => allCities.includes(city));
const createdUsers = new Set<string>();
async function main() {
  const dataset = JSON.parse(await readFile(resolve("references/dataset/dishes.json"), "utf8")) as Array<Record<string, unknown>>;
  const dishes = new Map(dataset.map((row) => [String(row.id), { restaurantId: String(row.restaurant_id), vegType: row.veg_type as "veg" | "egg" | "nonveg", jainFriendly: Boolean(row.jain_friendly), allergens: row.allergens as string[], price: Number(row.price) } satisfies ClassifiedDish & { restaurantId: string; price: number }]));
  const results: Array<{ city: string; recommendations: number; cached: boolean; cartAdded: string }> = [];
  try {
    for (const city of cities) {
      const tokenResponse = await fetch(`${baseUrl}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city, budget: 300 }), signal: AbortSignal.timeout(20_000) });
      assert.equal(tokenResponse.status, 201, `evaluation token for ${city}`);
      const { token } = await tokenResponse.json() as { token: string };
      const auth = { Authorization: `Bearer ${token}` };
      const profileResponse = await fetch(`${baseUrl}/api/profile`, { headers: auth, signal: AbortSignal.timeout(15_000) });
      const profile = await profileResponse.json() as { profile: { userId: string } };
      createdUsers.add(profile.profile.userId);
      const firstResponse = await fetch(`${baseUrl}/api/weather?maxBudget=300&allergens=tree_nut`, { headers: auth, signal: AbortSignal.timeout(20_000) });
      assert.equal(firstResponse.status, 200, `weather recommendations for ${city}`);
      const first = await firstResponse.json() as { city: string; weather: { forecast?: unknown }; recommendations: Array<{ dishId: string; price: number; restaurantId: string }>; attribution: string };
      assert.equal(first.city, city);
      assert.ok(first.weather && first.weather.forecast, `${city} includes current weather and forecast: ${JSON.stringify(first.weather)}`);
      assert.match(first.attribution, /Open-Meteo/);
      assert.ok(first.recommendations.length > 0, `${city} has real eligible dishes`);
      for (const recommendation of first.recommendations) {
        assert.ok(recommendation.price <= 300, `${city} recommendation is within the budget`);
        const dish = dishes.get(recommendation.dishId); assert.ok(dish, `recommendation ${recommendation.dishId} exists in source data`);
        assert.equal(dish!.restaurantId, recommendation.restaurantId);
        assert.ok(dishMatchesDiet(dish!, "veg"));
        assert.ok(dishIsSafe(dish!, { diet: "veg", allergens: ["peanut", "tree_nut"] }));
      }
      const cachedResponse = await fetch(`${baseUrl}/api/weather?maxBudget=300&allergens=tree_nut`, { headers: auth, signal: AbortSignal.timeout(20_000) });
      const cached = await cachedResponse.json() as { weather: { cached: boolean }; recommendations: Array<{ dishId: string }> };
      assert.equal(cached.weather.cached, true, `${city} reuses the cached weather response`);
      assert.deepEqual(cached.recommendations.map((item) => item.dishId), first.recommendations.map((item) => item.dishId));
      const addedResponse = await fetch(`${baseUrl}/api/cart/items`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ dishId: first.recommendations[0].dishId, quantity: 1 }), signal: AbortSignal.timeout(20_000) });
      assert.equal(addedResponse.status, 201, `${city} recommended dish can be added through the commerce API`);
      results.push({ city, recommendations: first.recommendations.length, cached: cached.weather.cached, cartAdded: first.recommendations[0].dishId });
      console.log(`Weather recommendation and cart integration passed for ${city}.`);
    }
    console.log(JSON.stringify({ cities: results, passed: results.length, total: cities.length, weatherData: "Open-Meteo current and forecast", cache: "warm-cache reuse", fixtures: "deterministic rule/cache unit tests", safety: "source-data dish checks, veg, peanut, tree nut, price ceiling", attribution: "verified" }, null, 2));
  } finally {
    for (const userId of createdUsers) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await database`delete from orders where user_id = ${userId}`;
          await database`delete from carts where user_id = ${userId}`;
          await database`delete from api_tokens where user_id = ${userId}`;
          await database`delete from user_profiles where user_id = ${userId}`;
          await database`delete from "user" where id = ${userId}`;
          break;
        } catch (error) { if (attempt === 2) throw error; await new Promise((resolveWait) => setTimeout(resolveWait, 1000 * (attempt + 1))); }
      }
    }
  }
}
void main().catch((error: unknown) => { console.error("Weather integration failed:", error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
