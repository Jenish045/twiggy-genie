import { previewOrder } from "@/server/commerce/service";
import { handleApiError, withUser } from "@/server/http";

export function POST(request: Request) { return withUser(request, async (userId) => { try { return Response.json(await previewOrder(userId), { headers: { "Cache-Control": "no-store" } }); } catch (error) { return handleApiError(error); } }); }
