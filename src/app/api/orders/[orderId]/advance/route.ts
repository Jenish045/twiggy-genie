import { advanceOrder } from "@/server/commerce/service";
import { handleApiError, withUser } from "@/server/http";

export function POST(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  return withUser(request, async (userId) => { try { const { orderId } = await params; return Response.json(await advanceOrder(userId, orderId)); } catch (error) { return handleApiError(error); } });
}
