import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";
import { dishes as dishTable, restaurants as restaurantTable } from "../src/db/schema";

loadEnvConfig(process.cwd());

async function main() {
const root = resolve(import.meta.dirname, "..");
const rawRestaurants = JSON.parse(await readFile(resolve(root, "references/dataset/restaurants.json"), "utf8")) as Array<Record<string, unknown>>;
const rawDishes = JSON.parse(await readFile(resolve(root, "references/dataset/dishes.json"), "utf8")) as Array<Record<string, unknown>>;
const sourceRestaurants = rawRestaurants.map((record) => ({
  id: String(record.id), name: String(record.name), city: String(record.city), cuisine: String(record.cuisine), description: String(record.description),
  lat: Number(record.lat), lng: Number(record.lng), rating: Number(record.rating), openHours: String(record.open_hours), isOpen: Boolean(record.is_open), priceBand: Number(record.price_band),
}));
const sourceDishes = rawDishes.map((record) => ({
  id: String(record.id), restaurantId: String(record.restaurant_id), name: String(record.name), vegType: record.veg_type as "veg" | "egg" | "nonveg",
  jainFriendly: Boolean(record.jain_friendly), spiceLevel: Number(record.spice_level), allergens: record.allergens as string[],
  price: Number(record.price), prepMinutes: Number(record.prep_minutes), rating: Number(record.rating),
}));
const intents = JSON.parse(await readFile(resolve(root, "references/dataset/intents.json"), "utf8")) as unknown[];
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to import the dataset");
if (sourceRestaurants.length !== 120 || sourceDishes.length !== 3000 || intents.length !== 40) throw new Error("Source dataset counts do not match the verified competition dataset");
const restaurantIds = new Set(sourceRestaurants.map((record) => record.id));
const restaurantDuplicates = sourceRestaurants.length - restaurantIds.size;
const dishIds = new Set(sourceDishes.map((record) => record.id));
const dishDuplicates = sourceDishes.length - dishIds.size;
const orphanDishes = sourceDishes.filter((record) => !restaurantIds.has(record.restaurantId));
const malformedRestaurants = sourceRestaurants.filter((record) => !record.id || !record.name || !record.city || !record.cuisine || !record.description || !Number.isFinite(record.lat) || !Number.isFinite(record.lng) || !Number.isFinite(record.rating) || !record.openHours || !Number.isInteger(record.priceBand));
const malformedDishes = sourceDishes.filter((record) => !record.id || !record.name || !["veg", "egg", "nonveg"].includes(record.vegType) || !Array.isArray(record.allergens) || !Number.isInteger(record.price) || !Number.isInteger(record.prepMinutes));
if (restaurantDuplicates || dishDuplicates || orphanDishes.length || malformedRestaurants.length || malformedDishes.length) throw new Error(`Invalid source data: duplicate restaurants=${restaurantDuplicates}, duplicate dishes=${dishDuplicates}, orphan dishes=${orphanDishes.length}, malformed restaurants=${malformedRestaurants.length}, malformed dishes=${malformedDishes.length}`);
const sql = neon(process.env.DATABASE_URL);
const db = drizzle(sql);
for (let start = 0; start < sourceRestaurants.length; start += 50) {
  const batch = sourceRestaurants.slice(start, start + 50);
  await db.insert(restaurantTable).values(batch).onConflictDoUpdate({ target: restaurantTable.id, set: { name: restaurantTable.name, city: restaurantTable.city, cuisine: restaurantTable.cuisine, description: restaurantTable.description, lat: restaurantTable.lat, lng: restaurantTable.lng, rating: restaurantTable.rating, openHours: restaurantTable.openHours, isOpen: restaurantTable.isOpen, priceBand: restaurantTable.priceBand } });
}
for (let start = 0; start < sourceDishes.length; start += 100) {
  const batch = sourceDishes.slice(start, start + 100);
  await db.insert(dishTable).values(batch).onConflictDoUpdate({ target: dishTable.id, set: { restaurantId: dishTable.restaurantId, name: dishTable.name, vegType: dishTable.vegType, jainFriendly: dishTable.jainFriendly, spiceLevel: dishTable.spiceLevel, allergens: dishTable.allergens, price: dishTable.price, prepMinutes: dishTable.prepMinutes, rating: dishTable.rating } });
}
const [counts] = await sql`select (select count(*)::int from restaurants) as restaurants, (select count(*)::int from dishes) as dishes`;
if (counts.restaurants !== 120 || counts.dishes !== 3000) throw new Error(`Database count verification failed: ${counts.restaurants} restaurants / ${counts.dishes} dishes`);
console.log(`Imported and verified ${counts.restaurants} restaurants and ${counts.dishes} dishes; retained all ${intents.length} evaluation intent records in source.`);
}

main().catch((error: unknown) => { console.error("Dataset import failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });
