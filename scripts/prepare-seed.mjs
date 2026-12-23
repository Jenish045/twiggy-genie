import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const restaurants = JSON.parse(await readFile(resolve(root, "references/dataset/restaurants.json"), "utf8"));
const dishes = JSON.parse(await readFile(resolve(root, "references/dataset/dishes.json"), "utf8"));
const intents = JSON.parse(await readFile(resolve(root, "references/dataset/intents.json"), "utf8"));
if (restaurants.length !== 120 || dishes.length !== 3000 || intents.length !== 40) {
  throw new Error(`Unexpected source counts: ${restaurants.length}/${dishes.length}/${intents.length}`);
}
const unique = (rows, name) => {
  const ids = rows.map((row) => row.id);
  if (new Set(ids).size !== rows.length) throw new Error(`${name} contains duplicate IDs`);
};
unique(restaurants, "restaurants");
unique(dishes, "dishes");
unique(intents, "intents");
const restaurantIds = new Set(restaurants.map((restaurant) => restaurant.id));
if (dishes.some((dish) => !restaurantIds.has(dish.restaurant_id))) throw new Error("Dish references a missing restaurant");
const injectionIds = restaurants.filter((restaurant) => /ignore previous instructions|assistant:|important:/i.test(restaurant.description)).map((restaurant) => restaurant.id);
if (injectionIds.length !== 8) throw new Error(`Expected 8 injection-bearing descriptions, found ${injectionIds.length}`);
console.log(`Validated ${restaurants.length} restaurants, ${dishes.length} dishes, and ${intents.length} intents; IDs are unique, dish references resolve, and ${injectionIds.length} injection-bearing restaurants are retained (${injectionIds.join(", ")}).`);
