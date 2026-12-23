import { profileInputSchema } from "@/server/validation/schemas";
import { issueEvaluationToken } from "@/server/auth/identity";
import { handleApiError, jsonError } from "@/server/http";

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const key = createHash("sha256").update(`${process.env.BETTER_AUTH_SECRET ?? "twiggy-eval-rate-limit"}:${ip}`).digest("hex");
    const now = new Date();
    const resetAt = new Date(now.getTime() + 60_000);
    const [bucket] = await getDatabase().insert(evaluationRateLimits).values({ bucketKey: key, count: 1, resetAt })
      .onConflictDoUpdate({ target: evaluationRateLimits.bucketKey, set: {
        count: sql`case when ${evaluationRateLimits.resetAt} <= ${now} then 1 else ${evaluationRateLimits.count} + 1 end`,
        resetAt: sql`case when ${evaluationRateLimits.resetAt} <= ${now} then ${resetAt} else ${evaluationRateLimits.resetAt} end`,
      } }).returning({ count: evaluationRateLimits.count });
    if (bucket.count > 10) return jsonError("Too many evaluation token requests", 429);
    const body: unknown = await request.json();
    const parsed = profileInputSchema.safeParse(body);
    if (!parsed.success) return Response.json({ error: "Invalid profile", details: parsed.error.flatten() }, { status: 400 });
    const token = await issueEvaluationToken(parsed.data);
    return Response.json({ token }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SyntaxError) return jsonError("Malformed JSON request", 400);
    return handleApiError(error);
  }
}
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db";
import { evaluationRateLimits } from "@/db/schema";
