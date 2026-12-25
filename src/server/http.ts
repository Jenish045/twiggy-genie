import { AuthorizationError } from "@/server/auth/identity";
import { requireUser } from "@/server/auth/identity";
import { ApiError } from "@/server/errors";

export function jsonError(message: string, status: number, code?: string, details?: Record<string, unknown>) {
  return Response.json({ error: message, ...(code ? { code } : {}), ...(details ? { details } : {}) }, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof ApiError) return jsonError(error.message, error.status, error.code, error.details);
  if (error instanceof AuthorizationError) return jsonError("Authentication required", 401, "AUTH_REQUIRED");
  const message = error instanceof Error ? error.message : "Unexpected server error";
  if (/DATABASE_URL|BETTER_AUTH_SECRET|BETTER_AUTH_URL/.test(message)) return jsonError("Service is not configured", 503, "SERVICE_UNAVAILABLE");
  if (/not found/i.test(message)) return jsonError(message, 404, "RESOURCE_NOT_FOUND");
  if (/closed/i.test(message)) return jsonError(message, 409, "RESTAURANT_CLOSED");
  if (/diet/i.test(message)) return jsonError(message, 409, "DIET_RESTRICTION");
  if (/allergen/i.test(message)) return jsonError(message, 409, "ALLERGEN_RESTRICTION");
  if (/forbidden|not allowed|only the host|only host/i.test(message)) return jsonError(message, 403, "FORBIDDEN");
  if (/budget/i.test(message)) return jsonError(message, 409, "BUDGET_EXCEEDED");
  if (/group/i.test(message)) return jsonError(message, 409, "GROUP_CONFLICT");
  if (/approval|confirmation|expired|already placed/i.test(message)) return jsonError(message, 409, "CONFIRMATION_CONFLICT");
  if (/empty/i.test(message)) return jsonError(message, 409, "CART_EMPTY");
  if (/invalid/i.test(message)) return jsonError(message, 400, "INVALID_INPUT");
  if (/group|locked|accepting/i.test(message)) return jsonError(message, 409, "GROUP_CONFLICT");
  console.error("Twiggy API error", error);
  return jsonError("Unexpected server error", 500, "INTERNAL_ERROR");
}

export async function withUser(request: Request, work: (userId: string) => Promise<Response>) {
  try {
    return await work(await requireUser(request));
  } catch (error) {
    return handleApiError(error);
  }
}
