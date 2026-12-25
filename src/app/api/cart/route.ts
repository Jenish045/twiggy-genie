import { clearCart, getOrCreateCart, viewCart } from "@/server/commerce/service";
import { handleApiError, withUser } from "@/server/http";
import { z } from "zod";

export function GET(request: Request) { return withUser(request, async (userId) => Response.json(await viewCart(userId))); }
export function POST(request: Request) {
  return withUser(request, async (userId) => {
    try {
      const body = z.object({ restaurantId: z.string().regex(/^R\d{3}$/) }).strict().safeParse(await request.json().catch(() => null));
      if (!body.success) return Response.json({ error: "Invalid restaurantId", code: "INVALID_INPUT" }, { status: 400 });
      await getOrCreateCart(userId, body.data.restaurantId);
      return Response.json(await viewCart(userId), { status: 201 });
    } catch (error) { return handleApiError(error); }
  });
}
export function DELETE(request: Request) { return withUser(request, async (userId) => Response.json(await clearCart(userId))); }
