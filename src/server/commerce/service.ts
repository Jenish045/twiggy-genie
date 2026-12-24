import "server-only";
import { and, asc, desc, eq, exists, gte, ilike, isNull, lte, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDatabase } from "@/db";
import { apiTokens, cartItems, carts, confirmations, dishes, orderItems, orderStatusHistory, orders, restaurants, userProfiles } from "@/db/schema";
import { CITY_COORDINATES, estimateEtaMinutes } from "@/server/delivery/eta";
import { hashBearerToken } from "@/server/auth/identity";
import { dishIsSafe, dishMatchesDiet, type Diet } from "@/lib/dietary";

const DELIVERY_FEE = 0;
const CONFIRMATION_TTL_MS = 10 * 60_000;

function assertDishSafe(dish: { vegType: "veg" | "egg" | "nonveg"; jainFriendly: boolean; allergens: string[] }, profile: { diet: Diet; allergens: string[] }) {
  if (!dishMatchesDiet(dish, profile.diet)) throw new Error("Dish does not match your dietary preference");
  if (!dishIsSafe(dish, profile)) throw new Error("Dish contains an excluded allergen");
}

export async function getUserProfile(userId: string) {
  const [profile] = await getDatabase().select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
  if (!profile) throw new Error("User profile not found");
  return profile;
}

export async function searchRestaurants(filters: { city?: string; cuisine?: string; maxPrice?: number; minRating?: number; openOnly?: boolean; vegetarian?: boolean; search?: string; dishQuery?: string }) {
  const conditions = [];
  if (filters.city) conditions.push(eq(restaurants.city, filters.city));
  if (filters.cuisine) conditions.push(eq(restaurants.cuisine, filters.cuisine));
  if (filters.maxPrice !== undefined) conditions.push(lte(restaurants.priceBand, Math.max(1, Math.min(4, filters.maxPrice))));
  if (filters.minRating !== undefined) conditions.push(gte(restaurants.rating, filters.minRating));
  if (filters.openOnly) conditions.push(eq(restaurants.isOpen, true));
  if (filters.search) conditions.push(or(ilike(restaurants.name, `%${filters.search}%`), ilike(restaurants.cuisine, `%${filters.search}%`))!);
  if (filters.vegetarian) conditions.push(exists(getDatabase().select({ id: dishes.id }).from(dishes).where(and(eq(dishes.restaurantId, restaurants.id), eq(dishes.vegType, "veg")))));
  if (filters.dishQuery) {
    const terms = filters.dishQuery.split("|").map((term) => term.trim()).filter(Boolean).slice(0, 8);
    if (terms.length) conditions.push(exists(getDatabase().select({ id: dishes.id }).from(dishes).where(and(eq(dishes.restaurantId, restaurants.id), or(...terms.map((term) => ilike(dishes.name, `%${term}%`)))))));
  }
  return getDatabase().select().from(restaurants).where(conditions.length ? and(...conditions) : undefined).orderBy(desc(restaurants.rating), asc(restaurants.name));
}

export async function getMenu(restaurantId: string, options: { diet?: Diet; allergens?: string[]; maxPrice?: number; maxSpice?: number } = {}) {
  const [restaurant] = await getDatabase().select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (!restaurant) throw new Error("Restaurant not found");
  const conditions = [eq(dishes.restaurantId, restaurantId)];
  if (options.diet === "veg") conditions.push(eq(dishes.vegType, "veg"));
  if (options.diet === "eggetarian") conditions.push(or(eq(dishes.vegType, "veg"), eq(dishes.vegType, "egg"))!);
  if (options.diet === "jain") conditions.push(eq(dishes.jainFriendly, true));
  if (options.maxPrice !== undefined) conditions.push(lte(dishes.price, options.maxPrice));
  if (options.maxSpice !== undefined) conditions.push(lte(dishes.spiceLevel, options.maxSpice));
  const rows = await getDatabase().select().from(dishes).where(and(...conditions)).orderBy(asc(dishes.name));
  return { restaurant, dishes: rows.filter((dish) => !(options.allergens ?? []).some((allergen) => dish.allergens.includes(allergen))) };
}

export async function getDish(dishId: string) {
  const [result] = await getDatabase().select({ dish: dishes, restaurant: restaurants }).from(dishes).innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id)).where(eq(dishes.id, dishId)).limit(1);
  if (!result) throw new Error("Dish not found");
  return result;
}

async function getOrCreateCart(userId: string, restaurantId: string) {
  const [restaurant] = await getDatabase().select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (!restaurant) throw new Error("Restaurant not found");
  if (!restaurant.isOpen) throw new Error("Restaurant is closed and cannot take orders");
  let [cart] = await getDatabase().select().from(carts).where(and(eq(carts.userId, userId), eq(carts.status, "active"))).limit(1);
  if (cart && cart.restaurantId !== restaurantId) throw new Error("Your active cart belongs to another restaurant");
  if (!cart) {
    const [created] = await getDatabase().insert(carts).values({ userId, restaurantId }).returning();
    cart = created;
  }
  return cart;
}

export async function viewCart(userId: string) {
  const [cart] = await getDatabase().select().from(carts).where(and(eq(carts.userId, userId), eq(carts.status, "active"))).limit(1);
  if (!cart) return { cart: null, items: [], subtotal: 0, deliveryFee: 0, total: 0, etaMinutes: null };
  const [restaurant] = await getDatabase().select().from(restaurants).where(eq(restaurants.id, cart.restaurantId)).limit(1);
  const rows = await getDatabase().select({ item: cartItems, dish: dishes }).from(cartItems).innerJoin(dishes, eq(cartItems.dishId, dishes.id)).where(eq(cartItems.cartId, cart.id));
  const subtotal = rows.reduce((total, row) => total + row.item.unitPrice * row.item.quantity, 0);
  const profile = await getUserProfile(userId);
  const destination = profile.latitude !== null && profile.longitude !== null ? { latitude: profile.latitude, longitude: profile.longitude } : CITY_COORDINATES[profile.city];
  const etaMinutes = restaurant && rows.length ? estimateEtaMinutes(Math.max(...rows.map((row) => row.dish.prepMinutes)), restaurant, destination) : null;
  return { cart, restaurant, items: rows, subtotal, deliveryFee: DELIVERY_FEE, total: subtotal + DELIVERY_FEE, etaMinutes };
}

export async function addToCart(userId: string, dishId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new Error("Cart item quantity must be between 1 and 99");
  const { dish, restaurant } = await getDish(dishId);
  if (!restaurant.isOpen) throw new Error("Restaurant is closed and cannot take orders");
  const profile = await getUserProfile(userId);
  assertDishSafe(dish, profile);
  const cart = await getOrCreateCart(userId, restaurant.id);
  const [existing] = await getDatabase().select().from(cartItems).where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId))).limit(1);
  const nextQuantity = (existing?.quantity ?? 0) + quantity;
  if (nextQuantity > 99) throw new Error("Cart item quantity cannot exceed 99");
  if (existing) await getDatabase().update(cartItems).set({ quantity: nextQuantity }).where(and(eq(cartItems.id, existing.id), eq(cartItems.cartId, cart.id)));
  else await getDatabase().insert(cartItems).values({ cartId: cart.id, dishId, quantity, unitPrice: dish.price });
  await getDatabase().update(carts).set({ version: sql`${carts.version} + 1`, updatedAt: new Date() }).where(and(eq(carts.id, cart.id), eq(carts.userId, userId)));
  return viewCart(userId);
}

export async function changeCartItem(userId: string, itemId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 99) throw new Error("Cart item quantity must be between 0 and 99");
  const [row] = await getDatabase().select({ item: cartItems, cart: carts, dish: dishes }).from(cartItems).innerJoin(carts, eq(cartItems.cartId, carts.id)).innerJoin(dishes, eq(cartItems.dishId, dishes.id)).where(and(eq(cartItems.id, itemId), eq(carts.userId, userId), eq(carts.status, "active"))).limit(1);
  if (!row) throw new Error("Cart item not found");
  if (quantity === 0) await getDatabase().delete(cartItems).where(eq(cartItems.id, itemId));
  else {
    assertDishSafe(row.dish, await getUserProfile(userId));
    await getDatabase().update(cartItems).set({ quantity }).where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, row.cart.id)));
  }
  await getDatabase().update(carts).set({ version: sql`${carts.version} + 1`, updatedAt: new Date() }).where(eq(carts.id, row.cart.id));
  return viewCart(userId);
}

async function validatedCart(userId: string, groupValidated = false) {
  const result = await viewCart(userId);
  if (!result.cart || result.items.length === 0) throw new Error("Cart is empty");
  if (!result.restaurant?.isOpen) throw new Error("Restaurant is closed and cannot take orders");
  const profile = await getUserProfile(userId);
  if (!groupValidated) {
    for (const { dish } of result.items) assertDishSafe(dish, profile);
    if (profile.defaultBudget !== null && result.total > profile.defaultBudget) throw new Error("Order exceeds your default budget");
  }
  return { ...result, profile };
}

export async function previewOrder(userId: string, groupValidated = false) {
  const cart = await validatedCart(userId, groupValidated);
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  const [confirmation] = await getDatabase().insert(confirmations).values({ userId, cartId: cart.cart!.id, cartVersion: cart.cart!.version, total: cart.total, expiresAt }).returning({ id: confirmations.id, expiresAt: confirmations.expiresAt });
  return { restaurant: cart.restaurant, items: cart.items.map(({ item, dish }) => ({ dishId: dish.id, name: dish.name, quantity: item.quantity, unitPrice: item.unitPrice, total: item.quantity * item.unitPrice })), subtotal: cart.subtotal, deliveryFee: cart.deliveryFee, total: cart.total, etaMinutes: cart.etaMinutes, confirmationId: confirmation.id, confirmationExpiresAt: confirmation.expiresAt, additionalApprovalRequired: cart.total > 2000 };
}

export async function placeOrder(userId: string, confirmationId: string, approveOver2000: boolean, groupValidated = false) {
  const cart = await validatedCart(userId, groupValidated);
  const [confirmation] = await getDatabase().select().from(confirmations).where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, userId))).limit(1);
  if (!confirmation || confirmation.consumedAt || confirmation.expiresAt <= new Date()) throw new Error("Confirmation is invalid, expired, or already used");
  if (confirmation.cartId !== cart.cart?.id || confirmation.cartVersion !== cart.cart?.version || confirmation.total !== cart.total) throw new Error("Cart changed after preview; preview the order again");
  if (cart.total > 2000 && !approveOver2000) throw new Error("Orders above ₹2,000 require additional explicit approval");
  const orderId = randomUUID();
  const now = new Date();
  const address = { city: cart.profile.city, addressLine: cart.profile.addressLine ?? undefined, latitude: cart.profile.latitude ?? CITY_COORDINATES[cart.profile.city].latitude, longitude: cart.profile.longitude ?? CITY_COORDINATES[cart.profile.city].longitude };
  const result = await getDatabase().execute(sql`
    with valid_confirmation as (
      update confirmations set consumed_at = ${now}
      where id = ${confirmationId} and user_id = ${userId} and cart_id = ${cart.cart!.id}
        and cart_version = ${cart.cart!.version} and total = ${cart.total}
        and consumed_at is null and expires_at > ${now}
      returning id
    ), placed_order as (
      insert into orders (id, user_id, cart_id, restaurant_id, status, subtotal, delivery_fee, total, eta_minutes, delivery_address, placed_at, updated_at)
      select ${orderId}, ${userId}, c.id, c.restaurant_id, 'PLACED', ${cart.subtotal}, ${cart.deliveryFee}, ${cart.total}, ${cart.etaMinutes ?? 0}, ${JSON.stringify(address)}::jsonb, ${now}, ${now}
      from valid_confirmation vc join carts c on c.id = ${cart.cart!.id} and c.user_id = ${userId}
      join restaurants r on r.id = c.restaurant_id and r.is_open = true
      where c.status = 'active' and c.version = ${cart.cart!.version}
      on conflict (cart_id) do nothing returning *
    ), copied_items as (
      insert into order_items (order_id, dish_id, dish_name, quantity, unit_price)
      select p.id, ci.dish_id, d.name, ci.quantity, ci.unit_price
      from placed_order p join cart_items ci on ci.cart_id = p.cart_id join dishes d on d.id = ci.dish_id
      returning id
    ), initial_status as (
      insert into order_status_history (order_id, status) select id, 'PLACED' from placed_order returning id
    ), updated_cart as (
      update carts set status = 'ordered', updated_at = ${now}
      from placed_order p where carts.id = p.cart_id and carts.user_id = ${userId} and carts.version = ${cart.cart!.version}
      returning carts.id
    )
    select p.* from placed_order p join updated_cart u on u.id = p.cart_id
  `);
  const [placed] = result.rows;
  if (!placed) throw new Error("Confirmation is invalid, expired, already used, or the cart changed");
  return placed;
}

const lifecycle = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export async function listOrders(userId: string) {
  return getDatabase().select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.placedAt));
}
export async function getOrder(userId: string, orderId: string) {
  const [order] = await getDatabase().select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId))).limit(1);
  if (!order) throw new Error("Order not found");
  const items = await getDatabase().select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const statuses = await getDatabase().select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, orderId)).orderBy(asc(orderStatusHistory.createdAt));
  return { ...order, items, statuses };
}
export async function advanceOrder(userId: string, orderId: string) {
  const order = await getOrder(userId, orderId);
  const next = lifecycle[lifecycle.indexOf(order.status as (typeof lifecycle)[number]) + 1];
  if (!next) throw new Error("Order cannot advance from its current status");
  await getDatabase().update(orders).set({ status: next, updatedAt: new Date() }).where(and(eq(orders.id, orderId), eq(orders.userId, userId), eq(orders.status, order.status)));
  await getDatabase().insert(orderStatusHistory).values({ orderId, status: next });
  return getOrder(userId, orderId);
}
export async function cancelOrder(userId: string, orderId: string) {
  const order = await getOrder(userId, orderId);
  if (!["PLACED", "ACCEPTED"].includes(order.status)) throw new Error("Order can no longer be cancelled");
  await getDatabase().update(orders).set({ status: "CANCELLED", updatedAt: new Date() }).where(and(eq(orders.id, orderId), eq(orders.userId, userId), eq(orders.status, order.status)));
  await getDatabase().insert(orderStatusHistory).values({ orderId, status: "CANCELLED" });
  return getOrder(userId, orderId);
}

export async function revokeToken(userId: string, tokenId: string) {
  const [token] = await getDatabase().update(apiTokens).set({ revokedAt: new Date() }).where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt))).returning({ id: apiTokens.id });
  if (!token) throw new Error("Token not found");
  return { revoked: true };
}

export async function storeTokenHash(token: string, userId: string) {
  return getDatabase().insert(apiTokens).values({ userId, tokenHash: hashBearerToken(token), label: "mcp" });
}
