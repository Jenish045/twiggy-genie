import { and, eq } from "drizzle-orm";
import { getDatabase } from "@/db";
import { restaurantFavorites, restaurants } from "@/db/schema";
import { withUser } from "@/server/http";
import { z } from "zod";

export function GET(request: Request) {
  return withUser(request, async (userId) => {
    const favorites = await getDatabase().select({ restaurant: restaurants }).from(restaurantFavorites).innerJoin(restaurants, eq(restaurantFavorites.restaurantId, restaurants.id)).where(eq(restaurantFavorites.userId, userId));
    return Response.json({ favorites: favorites.map((row) => row.restaurant) });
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
