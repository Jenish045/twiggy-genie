import { addToCart } from "@/server/commerce/service";
import { withUser, handleApiError } from "@/server/http";
import { cartItemSchema } from "@/server/validation/schemas";

export function POST(request: Request) {
  return withUser(request, async (userId) => {
    try {
      const body: unknown = await request.json();
      const parsed = cartItemSchema.safeParse(body);
      if (!parsed.success) return Response.json({ error: "Invalid cart item", details: parsed.error.flatten() }, { status: 400 });
      return Response.json(await addToCart(userId, parsed.data.dishId, parsed.data.quantity), { status: 201 });
    } catch (error) { return handleApiError(error); }
  });
}
