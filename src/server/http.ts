import { AuthorizationError } from "@/server/auth/identity";
import { requireUser } from "@/server/auth/identity";

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof AuthorizationError) return jsonError("Authentication required", 401);
  const message = error instanceof Error ? error.message : "Unexpected server error";
  if (/DATABASE_URL|BETTER_AUTH_SECRET|BETTER_AUTH_URL/.test(message)) return jsonError("Service is not configured", 503);
  if (/not found/i.test(message)) return jsonError(message, 404);
  if (/forbidden|not allowed|only the host|only host|closed|diet|allergen|budget|approval|confirmation|expired|already placed|invalid|empty|group|locked|accepting/i.test(message)) return jsonError(message, 409);
  console.error("Twiggy API error", error);
  return jsonError("Unexpected server error", 500);
}

export async function withUser(request: Request, work: (userId: string) => Promise<Response>) {
  try {
    return await work(await requireUser(request));
  } catch (error) {
    return handleApiError(error);
  }
}
