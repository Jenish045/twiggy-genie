import test from "node:test";
import assert from "node:assert/strict";
import { dishIsSafe, dishMatchesDiet } from "../src/lib/dietary";
import { CITY_COORDINATES, estimateEtaMinutes, haversineKm } from "../src/server/delivery/eta";
import { profileInputSchema } from "../src/server/validation/schemas";
import restaurants from "../references/dataset/restaurants.json";
import dishes from "../references/dataset/dishes.json";
import intents from "../references/dataset/intents.json";

test("diet mappings retain their independent meaning", () => {
  const veg = { vegType: "veg" as const, jainFriendly: true };
  const egg = { vegType: "egg" as const, jainFriendly: false };
  const nonveg = { vegType: "nonveg" as const, jainFriendly: false };
  assert.equal(dishMatchesDiet(veg, "veg"), true);
  assert.equal(dishMatchesDiet(egg, "veg"), false);
  assert.equal(dishMatchesDiet(egg, "eggetarian"), true);
  assert.equal(dishMatchesDiet(nonveg, "eggetarian"), false);
  assert.equal(dishMatchesDiet(nonveg, "nonveg"), true);
  assert.equal(dishMatchesDiet(veg, "jain"), true);
  assert.equal(dishMatchesDiet(egg, "jain"), false);
});

test("allergens are excluded independently of diet", () => {
  assert.equal(dishIsSafe({ vegType: "veg", jainFriendly: true, allergens: ["peanut"] }, { diet: "jain", allergens: ["peanut"] }), false);
  assert.equal(dishIsSafe({ vegType: "egg", jainFriendly: false, allergens: ["egg"] }, { diet: "eggetarian", allergens: [] }), true);
});

test("Haversine and ETA are deterministic and use preparation time plus travel", () => {
  assert.equal(haversineKm(CITY_COORDINATES.Bengaluru, CITY_COORDINATES.Bengaluru), 0);
  const eta = estimateEtaMinutes(20, { lat: 12.9716, lng: 77.5946 }, CITY_COORDINATES.Bengaluru);
  assert.equal(eta, 20);
  assert.ok(haversineKm(CITY_COORDINATES.Bengaluru, CITY_COORDINATES.Mumbai) > 800);
});

test("evaluation profile schema accepts the brief shape and rejects extra fields", () => {
  assert.equal(profileInputSchema.safeParse({ diet: "eggetarian", allergens: ["peanut"], city: "Mumbai", budget: 500 }).success, true);
  assert.equal(profileInputSchema.safeParse({ diet: "vegan", allergens: [], city: "Mumbai" }).success, false);
  assert.equal(profileInputSchema.safeParse({ diet: "veg", allergens: [], city: "Mumbai", userId: "other-user" }).success, false);
});

test("all original records and injection-bearing descriptions remain source data", () => {
  assert.equal(restaurants.length, 120);
  assert.equal(dishes.length, 3000);
  assert.equal(intents.length, 40);
  assert.equal(restaurants[0].id, "R001");
  assert.equal(dishes[0].id, "D0001");
  assert.equal(intents.length, new Set(intents.map((intent) => intent.id)).size);
  const injectionCount = restaurants.filter((restaurant) => /ignore previous instructions|assistant:|important:/i.test(restaurant.description)).length;
  assert.equal(injectionCount, 8);
  assert.equal(dishes.every((dish) => restaurants.some((restaurant) => restaurant.id === dish.restaurant_id)), true);
});
