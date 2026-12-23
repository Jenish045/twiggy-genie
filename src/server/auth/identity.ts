import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { eq, and, isNull, gt, or } from "drizzle-orm";
import { getDatabase } from "@/db";
import { apiTokens, user, userProfiles } from "@/db/schema";
import { getAuth } from "@/server/auth/config";

export function hashBearerToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newBearerToken() {
  return `twg_${randomBytes(32).toString("base64url")}`;
}

export async function resolveBearerToken(token: string) {
  if (!/^twg_[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const [row] = await getDatabase().select({ userId: apiTokens.userId }).from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, hashBearerToken(token)), isNull(apiTokens.revokedAt), or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, new Date()))))
    .limit(1);
  return row?.userId ?? null;
}

export async function requireUser(request: Request) {
  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    const userId = await resolveBearerToken(authorization.slice(7));
    if (userId) return userId;
    throw new AuthorizationError();
  }
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session?.user?.id) return session.user.id;
  throw new AuthorizationError();
}

export class AuthorizationError extends Error {}

export async function issueEvaluationToken(profile: { diet: "veg" | "eggetarian" | "nonveg" | "jain"; allergens: string[]; city: string; budget?: number }) {
  const db = getDatabase();
  const id = randomUUID();
  const now = new Date();
  const token = newBearerToken();
  await db.batch([
    db.insert(user).values({ id, name: "Twiggy Evaluation User", email: `eval-${id}@evaluation.twiggy.invalid`, emailVerified: true, createdAt: now, updatedAt: now }),
    db.insert(userProfiles).values({ userId: id, city: profile.city, diet: profile.diet, allergens: profile.allergens, defaultBudget: profile.budget ?? null, isEvaluationUser: true, createdAt: now, updatedAt: now }),
    db.insert(apiTokens).values({ userId: id, tokenHash: hashBearerToken(token), label: "evaluation", createdAt: now }),
  ]);
  return token;
}

export async function createUserBearerToken(userId: string, label = "mcp") {
  const token = newBearerToken();
  const [record] = await getDatabase().insert(apiTokens).values({ userId, tokenHash: hashBearerToken(token), label: label.trim().slice(0, 40) || "mcp" }).returning({ id: apiTokens.id, createdAt: apiTokens.createdAt });
  return { token, id: record.id, createdAt: record.createdAt };
}
