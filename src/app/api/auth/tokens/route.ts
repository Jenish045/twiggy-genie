import { z } from "zod";
import { createUserBearerToken } from "@/server/auth/identity";
import { withUser } from "@/server/http";

const schema = z.object({ label: z.string().trim().min(1).max(40).default("mcp") }).strict();
export function POST(request: Request) {
  return withUser(request, async (userId) => {
    try {
      const body = schema.safeParse(await request.json());
      if (!body.success) return Response.json({ error: "Invalid token label", details: body.error.flatten() }, { status: 400 });
      return Response.json(await createUserBearerToken(userId, body.data.label), { status: 201, headers: { "Cache-Control": "no-store" } });
    } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Invalid request" }, { status: 400 }); }
  });
}
