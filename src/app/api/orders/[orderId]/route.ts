import { getOrder } from "@/server/commerce/service";
import { handleApiError, withUser } from "@/server/http";

export function GET(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  return withUser(request, async (userId) => { try { const { orderId } = await params; return Response.json(await getOrder(userId, orderId)); } catch (error) { return handleApiError(error); } });
}
