import assert from "node:assert/strict";
import { neon } from "@neondatabase/serverless";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for the live MCP smoke test");
const database = neon(databaseUrl);
const expectedTools = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];
const createdUsers = new Set<string>();

async function evaluationUser(diet: string, allergens: string[] = [], city = "Bengaluru") {
  const response = await fetch(`${baseUrl}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ diet, allergens, city, budget: 5000 }) });
  const data = await response.json() as { token: string };
  assert.equal(response.status, 201);
  const profileResponse = await fetch(`${baseUrl}/api/profile`, { headers: { Authorization: `Bearer ${data.token}` } });
  const profile = await profileResponse.json() as { profile: { userId: string } };
  createdUsers.add(profile.profile.userId);
  return { token: data.token, userId: profile.profile.userId };
}

function createClient(token: string) {
  const client = new Client({ name: "twiggy-mcp-regression", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), { authProvider: { token: async () => token } });
  return { client, transport };
}
async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  return client.callTool({ name, arguments: args });
}

async function main() {
  try {
    const user = await evaluationUser("veg");
    const { client, transport } = createClient(user.token);
    await client.connect(transport);
    const listed = await client.listTools();
    assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), [...expectedTools].sort());
    for (const tool of listed.tools) assert.ok(tool.inputSchema, `${tool.name} exposes an input schema`);

    const searched = await call(client, "search_restaurants", { city: "Bengaluru", openOnly: true, vegetarian: true });
    assert.equal(searched.isError, undefined);
    const restaurants = (searched.structuredContent as { data: { restaurants: Array<{ id: string }> } }).data.restaurants;
    assert.ok(restaurants.some((row) => row.id === "R001"));
    const menuResult = await call(client, "get_menu", { restaurantId: "R001" });
    const dishes = (menuResult.structuredContent as { data: { dishes: Array<{ id: string; vegType: string }> } }).data.dishes;
    const safeDish = dishes.find((dish) => dish.vegType === "veg");
    assert.ok(safeDish);
    const addArgs = { dishId: safeDish.id, quantity: 1, idempotencyKey: "mcp-smoke-add-repeat-0001" };
    const added = await call(client, "add_to_cart", addArgs);
    assert.equal(added.isError, undefined);
    const replayedAdd = await call(client, "add_to_cart", addArgs);
    assert.equal(replayedAdd.isError, undefined);
    const cartResult = await call(client, "view_cart");
    const cartData = (cartResult.structuredContent as { data: { items: Array<{ itemId: string; quantity: number }> } }).data;
    assert.equal(cartData.items.length, 1);
    assert.equal(cartData.items[0].quantity, 1, "replaying the same idempotency key must not increment quantity twice");
    const itemId = cartData.items[0].itemId;
    await call(client, "add_to_cart", { itemId, quantity: 2 });
    const setCart = (await call(client, "view_cart")).structuredContent as { data: { items: Array<{ quantity: number }> } };
    assert.equal(setCart.data.items[0].quantity, 2);

    const second = await evaluationUser("veg");
    const secondClient = createClient(second.token);
    await secondClient.client.connect(secondClient.transport);
    const isolated = await call(secondClient.client, "view_cart");
    assert.equal((isolated.structuredContent as { data: { items: unknown[] } }).data.items.length, 0);
    const ownership = await call(secondClient.client, "track_order", { orderId: "00000000-0000-4000-8000-000000000001" });
    assert.equal(ownership.isError, true);

    const preview = await call(client, "preview_order");
    assert.equal(preview.isError, undefined);
    const confirmation = (preview.structuredContent as { data: { confirmationId: string } }).data.confirmationId;
    const placed = await call(client, "place_order", { confirmationId: confirmation });
    assert.equal(placed.isError, undefined);
    const order = (placed.structuredContent as { data: { orderId: string } }).data;
    const tracked = await call(client, "track_order", { orderId: order.orderId });
    assert.equal(tracked.isError, undefined);
    const duplicate = await call(client, "place_order", { confirmationId: confirmation });
    assert.equal(duplicate.isError, true);
    const cancelled = await call(client, "cancel_order", { orderId: order.orderId });
    assert.equal(cancelled.isError, undefined);

    const peanutUser = await evaluationUser("veg", ["peanut"]);
    const peanutClient = createClient(peanutUser.token);
    await peanutClient.client.connect(peanutClient.transport);
    const filtered = await call(peanutClient.client, "get_menu", { restaurantId: "R001" });
    const peanutDishes = (filtered.structuredContent as { data: { dishes: Array<{ allergens: string[] }> } }).data.dishes;
    assert.ok(peanutDishes.every((dish) => !dish.allergens.includes("peanut")));

    const vegEggMenu = (await call(client, "get_menu", { restaurantId: "R003", diet: "eggetarian" })).structuredContent as { data: { dishes: Array<{ id: string; vegType: string }> } };
    assert.equal(vegEggMenu.data.dishes.some((dish) => dish.vegType === "egg"), false, "tool arguments cannot relax saved vegetarian preference");
    const eggFriendly = await evaluationUser("eggetarian");
    const eggClient = createClient(eggFriendly.token);
    await eggClient.client.connect(eggClient.transport);
    const eggDish = (await call(eggClient.client, "get_menu", { restaurantId: "R003" })).structuredContent as { data: { dishes: Array<{ id: string; vegType: string }> } };
    const egg = eggDish.data.dishes.find((dish) => dish.vegType === "egg");
    assert.ok(egg);
    assert.equal((await call(eggClient.client, "add_to_cart", { dishId: egg.id, quantity: 1 })).isError, undefined);

    const closedMenu = (await call(client, "get_menu", { restaurantId: "R013" })).structuredContent as { data: { dishes: Array<{ id: string; vegType: string }> } };
    const closedDish = closedMenu.data.dishes.find((dish) => dish.vegType === "veg");
    assert.ok(closedDish);
    assert.equal((await call(client, "add_to_cart", { dishId: closedDish.id })).isError, true);

    const nextCart = (await call(client, "add_to_cart", { dishId: safeDish.id, quantity: 1 })).structuredContent as { data: { items: Array<{ itemId: string }> } };
    const nextItem = nextCart.data.items[0].itemId;
    const expiringPreview = (await call(client, "preview_order")).structuredContent as { data: { confirmationId: string } };
    await database`update confirmations set expires_at = now() - interval '1 minute' where id = ${expiringPreview.data.confirmationId}`;
    assert.equal((await call(client, "place_order", { confirmationId: expiringPreview.data.confirmationId })).isError, true);

    const stalePreview = (await call(client, "preview_order")).structuredContent as { data: { confirmationId: string } };
    await call(client, "add_to_cart", { itemId: nextItem, quantity: 3 });
    assert.equal((await call(client, "place_order", { confirmationId: stalePreview.data.confirmationId })).isError, true);

    const expensiveMenu = (await call(client, "get_menu", { restaurantId: "R001", diet: "nonveg" })).structuredContent as { data: { dishes: Array<{ id: string; price: number }> } };
    const expensiveDish = expensiveMenu.data.dishes.reduce((best, dish) => dish.price > best.price ? dish : best, expensiveMenu.data.dishes[0]);
    const extraQuantity = Math.ceil(2001 / expensiveDish.price);
    assert.ok(extraQuantity <= 99);
    const fresh = await evaluationUser("nonveg");
    const freshClient = createClient(fresh.token);
    await freshClient.client.connect(freshClient.transport);
    const highAdded = await call(freshClient.client, "add_to_cart", { dishId: expensiveDish.id, quantity: extraQuantity });
    assert.equal(highAdded.isError, undefined);
    const highPreview = (await call(freshClient.client, "preview_order")).structuredContent as { data: { confirmationId: string; additionalApprovalRequired: boolean } };
    assert.equal(highPreview.data.additionalApprovalRequired, true);
    assert.equal((await call(freshClient.client, "place_order", { confirmationId: highPreview.data.confirmationId })).isError, true);
    const highPlaced = await call(freshClient.client, "place_order", { confirmationId: highPreview.data.confirmationId, approveOver2000: true });
    assert.equal(highPlaced.isError, undefined);
    await freshClient.client.close();

    const badClient = createClient("twg_invalid-token-value");
    await assert.rejects(() => badClient.client.connect(badClient.transport));
    await Promise.allSettled([client.close(), secondClient.client.close(), peanutClient.client.close(), badClient.client.close()]);
    console.log("Official MCP client passed: initialization, protocol negotiation, eight-tool discovery and schemas, restaurant/menu search, cart add/set/view, profile allergen filter, diet enforcement, user isolation, preview, place, track, cancel, duplicate rejection, and invalid bearer rejection.");
    console.log("Representative MCP workflow coverage: 15 safety and commerce scenarios verified through tools/call.");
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

main().catch((error: unknown) => { console.error("MCP smoke failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });
