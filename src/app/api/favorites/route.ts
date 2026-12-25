import { and, eq, inArray, min, max } from "drizzle-orm";
import { getDatabase } from "@/db";
import { dishes, restaurantFavorites, restaurants } from "@/db/schema";
import { withUser } from "@/server/http";
import { z } from "zod";

export function GET(request: Request) {
  return withUser(request, async (userId) => {
    const favorites = await getDatabase().select({ restaurant: restaurants }).from(restaurantFavorites).innerJoin(restaurants, eq(restaurantFavorites.restaurantId, restaurants.id)).where(eq(restaurantFavorites.userId, userId));
    const rows = favorites.map((row) => row.restaurant);
    const prices = rows.length ? await getDatabase().select({ restaurantId: dishes.restaurantId, minPrice: min(dishes.price), maxPrice: max(dishes.price) }).from(dishes).where(inArray(dishes.restaurantId, rows.map((restaurant) => restaurant.id))).groupBy(dishes.restaurantId) : [];
    const byId = new Map(prices.map((row) => [row.restaurantId, row]));
    return Response.json({ favorites: rows.map((restaurant) => ({ ...restaurant, open_hours: restaurant.openHours, is_open: restaurant.isOpen, price_band: restaurant.priceBand, minPrice: byId.get(restaurant.id)?.minPrice ?? null, maxPrice: byId.get(restaurant.id)?.maxPrice ?? null })) });
  });
}

export async function POST(request: Request) {
  return withUser(request, async (userId) => {
    const input = z.object({ restaurantId: z.string().regex(/^R\d{3}$/), saved: z.boolean() }).strict().safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Invalid favourite request" }, { status: 400 });
    const db = getDatabase();
    const [restaurant] = await db.select({ id: restaurants.id }).from(restaurants).where(eq(restaurants.id, input.data.restaurantId)).limit(1);
    if (!restaurant) return Response.json({ error: "Restaurant not found" }, { status: 404 });
    if (input.data.saved) await db.insert(restaurantFavorites).values({ userId, restaurantId: restaurant.id }).onConflictDoNothing();
    else await db.delete(restaurantFavorites).where(and(eq(restaurantFavorites.userId, userId), eq(restaurantFavorites.restaurantId, restaurant.id)));
    return Response.json({ restaurantId: restaurant.id, saved: input.data.saved });
  });
}
