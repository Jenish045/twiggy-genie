import assert from "node:assert/strict";
import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for the live commerce smoke test");
const database = neon(databaseUrl);
const createdUsers = new Set<string>();
type ApiPayload = {
  token?: string;
  profile?: { userId: string };
  cart?: unknown;
  restaurants?: Array<{ id: string; isOpen: boolean }>;
  dishes?: Array<{ id: string; allergens: string[]; vegType: string; prepMinutes: number; jainFriendly: boolean; price: number }>;
  etaMinutes?: number;
  confirmationId?: string;
  total?: number;
  additionalApprovalRequired?: boolean;
  order?: { id: string };
  status?: string;
  [key: string]: unknown;
};

async function request(path: string, method = "GET", token?: string, body?: unknown) {
  const response = await fetch(`${baseUrl}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await response.json()) as ApiPayload;
  return { status: response.status, data };
}

async function newToken(profile: { diet: string; allergens: string[]; city: string; budget?: number }) {
  const result = await request("/api/eval/token", "POST", undefined, profile);
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.ok(result.data.token);
  assert.match(result.data.token, /^twg_[A-Za-z0-9_-]{40,60}$/);
  const me = await request("/api/profile", "GET", result.data.token);
  assert.equal(me.status, 200, JSON.stringify(me.data));
  assert.ok(me.data.profile);
  createdUsers.add(me.data.profile.userId);
  return { token: result.data.token as string, userId: me.data.profile.userId as string };
}

async function main() {
  try {
    const veg = await newToken({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 5000 });
    const another = await newToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const invalid = await request("/api/profile", "GET", "invalid-token");
    assert.equal(invalid.status, 401);
    const otherCart = await request("/api/cart", "GET", another.token);
    assert.equal(otherCart.status, 200);
    assert.equal(otherCart.data.cart, null, "new user must not see another user's cart");

    const found = await request("/api/restaurants?city=Bengaluru&open=true", "GET");
    assert.equal(found.status, 200);
    assert.ok(found.data.restaurants);
    assert.ok(found.data.restaurants.some((restaurant: { id: string }) => restaurant.id === "R001"));
    assert.ok(found.data.restaurants.every((restaurant: { isOpen: boolean }) => restaurant.isOpen));
    const menu = await request("/api/restaurants/R001/menu", "GET");
    assert.equal(menu.status, 200);
    assert.ok(menu.data.dishes);
    assert.equal(menu.data.dishes.length, 25);
    const unsafe = menu.data.dishes.find((dish: { allergens: string[] }) => dish.allergens.includes("peanut"));
    const safeVeg = menu.data.dishes.find((dish: { vegType: string; allergens: string[] }) => dish.vegType === "veg" && !dish.allergens.includes("peanut"));
    assert.ok(unsafe && safeVeg);
    const blockedAdd = await request("/api/cart/items", "POST", veg.token, { dishId: unsafe.id, quantity: 1 });
    assert.equal(blockedAdd.status, 409);

    const closed = await request("/api/cart", "POST", veg.token, { restaurantId: "R013" });
    assert.equal(closed.status, 409);
    const cart = await request("/api/cart/items", "POST", veg.token, { dishId: safeVeg.id, quantity: 1 });
    assert.equal(cart.status, 201, JSON.stringify(cart.data));
    assert.ok(cart.data.etaMinutes !== undefined);
    assert.ok(cart.data.etaMinutes >= safeVeg.prepMinutes);
    const firstPreview = await request("/api/orders/preview", "POST", veg.token, {});
    assert.equal(firstPreview.status, 200);
    await database`update confirmations set expires_at = now() - interval '1 minute' where id = ${firstPreview.data.confirmationId}`;
    const expired = await request("/api/orders", "POST", veg.token, { confirmationId: firstPreview.data.confirmationId });
    assert.equal(expired.status, 409);

    const anotherSafe = menu.data.dishes.find((dish: { id: string; vegType: string; allergens: string[] }) => dish.id !== safeVeg.id && dish.vegType === "veg" && !dish.allergens.includes("peanut"));
    assert.ok(anotherSafe);
    await request("/api/cart/items", "POST", veg.token, { dishId: anotherSafe.id, quantity: 1 });
    const stale = await request("/api/orders", "POST", veg.token, { confirmationId: firstPreview.data.confirmationId });
    assert.equal(stale.status, 409);
    const preview = await request("/api/orders/preview", "POST", veg.token, {});
    assert.equal(preview.status, 200);
    const placed = await request("/api/orders", "POST", veg.token, { confirmationId: preview.data.confirmationId });
    assert.equal(placed.status, 201, JSON.stringify(placed.data));
    assert.ok(placed.data.order);
    const duplicate = await request("/api/orders", "POST", veg.token, { confirmationId: preview.data.confirmationId });
    assert.equal(duplicate.status, 409);
    const tracking = await request(`/api/orders/${placed.data.order.id}`, "GET", veg.token);
    assert.equal(tracking.status, 200);
    assert.equal(tracking.data.status, "PLACED");
    const cancelled = await request(`/api/orders/${placed.data.order.id}/cancel`, "POST", veg.token);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.status, "CANCELLED");

    const eggMenu = await request("/api/restaurants/R003/menu", "GET");
    assert.ok(eggMenu.data.dishes);
    const eggDish = eggMenu.data.dishes.find((dish: { vegType: string }) => dish.vegType === "egg");
    assert.ok(eggDish, "fixture includes an egg dish for eggetarian checks");
    const vegetarian = await newToken({ diet: "veg", allergens: [], city: "Delhi" });
    const vegetarianRejectsEgg = await request("/api/cart/items", "POST", vegetarian.token, { dishId: eggDish.id, quantity: 1 });
    assert.equal(vegetarianRejectsEgg.status, 409);
    const eggFriendly = await newToken({ diet: "eggetarian", allergens: [], city: "Delhi" });
    const eggFriendlyAcceptsEgg = await request("/api/cart/items", "POST", eggFriendly.token, { dishId: eggDish.id, quantity: 1 });
    assert.equal(eggFriendlyAcceptsEgg.status, 201);
    const nonJain = await request("/api/restaurants/R001/menu", "GET");
    assert.ok(nonJain.data.dishes);
    const nonJainDish = nonJain.data.dishes.find((dish: { jainFriendly: boolean }) => !dish.jainFriendly);
    assert.ok(nonJainDish);
    const jain = await newToken({ diet: "jain", allergens: [], city: "Bengaluru" });
    const jainRejectsDish = await request("/api/cart/items", "POST", jain.token, { dishId: nonJainDish.id, quantity: 1 });
    assert.equal(jainRejectsDish.status, 409);
    const nonVegetarian = await newToken({ diet: "nonveg", allergens: [], city: "Delhi" });
    const nonvegAcceptsEgg = await request("/api/cart/items", "POST", nonVegetarian.token, { dishId: eggDish.id, quantity: 1 });
    assert.equal(nonvegAcceptsEgg.status, 201);

    const expensive = await newToken({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 5000 });
    const highMenu = await request("/api/restaurants/R001/menu", "GET");
    assert.ok(highMenu.data.dishes);
    const highDish = highMenu.data.dishes.reduce((best, dish) => !best || dish.price > best.price ? dish : best, highMenu.data.dishes[0]);
    assert.ok(highDish);
    const quantity = Math.ceil(2001 / highDish.price);
    assert.ok(quantity <= 99);
    const added = await request("/api/cart/items", "POST", expensive.token, { dishId: highDish.id, quantity });
    assert.equal(added.status, 201);
    const highPreview = await request("/api/orders/preview", "POST", expensive.token, {});
    assert.equal(highPreview.status, 200);
    assert.ok(highPreview.data.total !== undefined);
    assert.ok(highPreview.data.total > 2000);
    assert.equal(highPreview.data.additionalApprovalRequired, true);
    const noApproval = await request("/api/orders", "POST", expensive.token, { confirmationId: highPreview.data.confirmationId });
    assert.equal(noApproval.status, 409);
    const approved = await request("/api/orders", "POST", expensive.token, { confirmationId: highPreview.data.confirmationId, approveOver2000: true });
    assert.equal(approved.status, 201, JSON.stringify(approved.data));
    console.log("Live smoke passed: evaluation tokens, invalid-token rejection, user isolation, discovery/menu, veg/eggetarian/nonveg/Jain enforcement, allergen rejection, closed restaurant prevention, ETA/cart, expired and stale confirmations, checkout, duplicate rejection, tracking/cancellation, and ₹2,000 additional approval.");
  } finally {
    for (const userId of createdUsers) {
      await database`delete from orders where user_id = ${userId}`;
      await database`delete from carts where user_id = ${userId}`;
      await database`delete from api_tokens where user_id = ${userId}`;
      await database`delete from user_profiles where user_id = ${userId}`;
      await database`delete from "user" where id = ${userId}`;
    }
  }
}

main().catch((error: unknown) => { console.error("Live commerce smoke failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });
