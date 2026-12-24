import { z } from "zod";
import { withUser, handleApiError } from "@/server/http";
import { joinGroup } from "@/server/groups/service";
export async function POST(request: Request) { return withUser(request, async (userId) => { try { const parsed = z.object({ invitationToken: z.string().min(40).max(100), diet: z.enum(["veg", "eggetarian", "nonveg", "jain"]).optional(), allergens: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).optional() }).strict().safeParse(await request.json().catch(() => null)); if (!parsed.success) return Response.json({ error: "Invalid invitation or group preferences" }, { status: 400 }); return Response.json(await joinGroup(userId, parsed.data.invitationToken, parsed.data)); } catch (error) { return handleApiError(error); } }); }
