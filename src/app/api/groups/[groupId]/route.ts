import { z } from "zod";
import { withUser, handleApiError, jsonError } from "@/server/http";
import { addGroupItem, changeGroupItem, confirmGroupCheckout, discardGroup, getGroup, previewGroupCheckout, revokeGroupInvitation, setGroupLocked } from "@/server/groups/service";

type Context = { params: Promise<{ groupId: string }> };
const groupIdSchema = z.string().uuid();
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), dishId: z.string(), quantity: z.number().int().min(1).max(99) }).strict(),
  z.object({ action: z.literal("change"), itemId: z.string().uuid(), quantity: z.number().int().min(0).max(99) }).strict(),
  z.object({ action: z.literal("lock"), locked: z.boolean() }).strict(),
  z.object({ action: z.literal("revoke-invite") }).strict(),
  z.object({ action: z.literal("discard") }).strict(),
  z.object({ action: z.literal("preview") }).strict(),
  z.object({ action: z.literal("confirm"), confirmationId: z.string().uuid(), approveOver2000: z.boolean() }).strict(),
]);

export async function GET(request: Request, context: Context) {
  return withUser(request, async (userId) => {
    const id = (await context.params).groupId;
    if (!groupIdSchema.safeParse(id).success) return jsonError("Group not found", 404, "RESOURCE_NOT_FOUND");
    try { return Response.json(await getGroup(userId, id)); }
    catch (error) { return handleApiError(error); }
  });
}

export async function POST(request: Request, context: Context) {
  return withUser(request, async (userId) => {
    const id = (await context.params).groupId;
    if (!groupIdSchema.safeParse(id).success) return jsonError("Group not found", 404, "RESOURCE_NOT_FOUND");
    try {
      const parsed = actionSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return jsonError("Invalid group action", 400, "INVALID_INPUT");
      const input = parsed.data;
      if (input.action === "add") return Response.json(await addGroupItem(userId, id, input.dishId, input.quantity));
      if (input.action === "change") return Response.json(await changeGroupItem(userId, id, input.itemId, input.quantity));
      if (input.action === "lock") return Response.json(await setGroupLocked(userId, id, input.locked));
      if (input.action === "revoke-invite") return Response.json(await revokeGroupInvitation(userId, id));
      if (input.action === "discard") return Response.json(await discardGroup(userId, id));
      if (input.action === "preview") return Response.json(await previewGroupCheckout(userId, id));
      return Response.json(await confirmGroupCheckout(userId, id, input.confirmationId, input.approveOver2000));
    } catch (error) { return handleApiError(error); }
  });
}
