import { z } from "zod";
import { withUser, handleApiError } from "@/server/http";
import { createGroup, listGroups } from "@/server/groups/service";
const input = z.object({ restaurantId: z.string().min(1) }).strict();
export function GET(request: Request) { return withUser(request, async (userId) => Response.json({ groups: await listGroups(userId) })); }
export async function POST(request: Request) { return withUser(request, async (userId) => { try { const parsed = input.safeParse(await request.json().catch(() => null)); if (!parsed.success) return Response.json({ error: "Invalid group request" }, { status: 400 }); return Response.json(await createGroup(userId, parsed.data.restaurantId), { status: 201 }); } catch (error) { return handleApiError(error); } }); }
