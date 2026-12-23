import { changeCartItem } from "@/server/commerce/service";
import { handleApiError, withUser } from "@/server/http";
import { z } from "zod";

export function PATCH(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  return withUser(request, async (userId) => {
    try { const { itemId } = await params; const body = z.object({ quantity: z.number().int().min(0).max(99) }).strict().safeParse(await request.json()); if (!body.success) return Response.json({ error: "Invalid quantity" }, { status: 400 }); return Response.json(await changeCartItem(userId, itemId, body.data.quantity)); }
    catch (error) { return handleApiError(error); }
  });
}
export function DELETE(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  return withUser(request, async (userId) => { try { const { itemId } = await params; return Response.json(await changeCartItem(userId, itemId, 0)); } catch (error) { return handleApiError(error); } });
}
