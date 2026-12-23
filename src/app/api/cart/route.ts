import { getDatabase } from "@/db";
import { and, eq } from "drizzle-orm";
import { carts, restaurants } from "@/db/schema";
import { viewCart } from "@/server/commerce/service";
import { withUser } from "@/server/http";
import { z } from "zod";

export function GET(request: Request) { return withUser(request, async (userId) => Response.json(await viewCart(userId))); }
export function POST(request: Request) {
  return withUser(request, async (userId) => {
    const body = z.object({ restaurantId: z.string().regex(/^R\d{3}$/) }).strict().safeParse(await request.json());
    if (!body.success) return Response.json({ error: "Invalid restaurantId" }, { status: 400 });
    const [restaurant] = await getDatabase().select().from(restaurants).where(eq(restaurants.id, body.data.restaurantId)).limit(1);
    if (!restaurant) return Response.json({ error: "Restaurant not found" }, { status: 404 });
    if (!restaurant.isOpen) return Response.json({ error: "Restaurant is closed" }, { status: 409 });
    const [existing] = await getDatabase().select().from(carts).where(and(eq(carts.userId, userId), eq(carts.status, "active"))).limit(1);
    if (existing && existing.restaurantId !== restaurant.id) return Response.json({ error: "Your active cart belongs to another restaurant" }, { status: 409 });
    if (!existing) await getDatabase().insert(carts).values({ userId, restaurantId: restaurant.id });
    return Response.json(await viewCart(userId), { status: 201 });
  });
}
