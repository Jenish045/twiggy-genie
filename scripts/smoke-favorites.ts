import assert from "node:assert/strict";
import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
const baseUrl = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for favorites integration testing");
const database = neon(databaseUrl);

async function main() {
  let userId: string | undefined;
  try {
    const tokenResponse = await fetch(`${baseUrl}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 }) });
    assert.equal(tokenResponse.status, 201, "evaluation token can be issued");
    const { token } = await tokenResponse.json() as { token: string };
    const auth = { Authorization: `Bearer ${token}` };
    const profileResponse = await fetch(`${baseUrl}/api/profile`, { headers: auth });
    assert.equal(profileResponse.status, 200);
    userId = (await profileResponse.json() as { profile: { userId: string } }).profile.userId;

    const saveResponse = await fetch(`${baseUrl}/api/favorites`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: "R001", saved: true }) });
    assert.equal(saveResponse.status, 200);
    assert.deepEqual(await saveResponse.json(), { restaurantId: "R001", saved: true });
    const listResponse = await fetch(`${baseUrl}/api/favorites`, { headers: auth });
    assert.equal(listResponse.status, 200);
    const saved = await listResponse.json() as { favorites: Array<{ id: string }> };
    assert.ok(saved.favorites.some((restaurant) => restaurant.id === "R001"));

    const removeResponse = await fetch(`${baseUrl}/api/favorites`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: "R001", saved: false }) });
    assert.equal(removeResponse.status, 200);
    const finalResponse = await fetch(`${baseUrl}/api/favorites`, { headers: auth });
    const final = await finalResponse.json() as { favorites: Array<{ id: string }> };
    assert.equal(finalResponse.status, 200);
    assert.ok(final.favorites.every((restaurant) => restaurant.id !== "R001"));
    console.log("Favorites smoke passed: authenticated save, list and remove persisted through Neon.");
  } finally {
    if (userId) {
      await database`delete from restaurant_favorites where user_id = ${userId}`;
      await database`delete from api_tokens where user_id = ${userId}`;
      await database`delete from user_profiles where user_id = ${userId}`;
      await database`delete from "user" where id = ${userId}`;
    }
  }
}

main().catch((error: unknown) => { console.error("Favorites smoke failed:", error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
