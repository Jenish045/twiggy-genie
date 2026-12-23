import { listOrders, placeOrder } from "@/server/commerce/service";
import { handleApiError, withUser } from "@/server/http";
import { confirmationSchema } from "@/server/validation/schemas";

export function GET(request: Request) { return withUser(request, async (userId) => { try { return Response.json({ orders: await listOrders(userId) }); } catch (error) { return handleApiError(error); } }); }
export function POST(request: Request) {
  return withUser(request, async (userId) => {
    try {
      const body: unknown = await request.json(); const parsed = confirmationSchema.safeParse(body);
      if (!parsed.success) return Response.json({ error: "Valid confirmationId is required", details: parsed.error.flatten() }, { status: 400 });
      return Response.json({ order: await placeOrder(userId, parsed.data.confirmationId, parsed.data.approveOver2000) }, { status: 201 });
    } catch (error) { return handleApiError(error); }
  });
}
