import { revokeToken } from "@/server/commerce/service";
import { handleApiError, withUser } from "@/server/http";

export function DELETE(request: Request, { params }: { params: Promise<{ tokenId: string }> }) {
  return withUser(request, async (userId) => { try { const { tokenId } = await params; return Response.json(await revokeToken(userId, tokenId)); } catch (error) { return handleApiError(error); } });
}
