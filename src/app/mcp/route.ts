import { createMcpHandler, withMcpAuth } from "mcp-handler";
import type { AuthInfo, ServerContext } from "@modelcontextprotocol/server";
import { executeGenieTool, toolSchemas } from "@/server/mcp/tools";
import { resolveBearerToken } from "@/server/auth/identity";
import { z } from "zod";

const outputSchema = z.object({ ok: z.boolean(), data: z.record(z.string(), z.unknown()).optional(), code: z.string().optional(), message: z.string().optional() });

const server = createMcpHandler((server) => {
  const run = async (name: Parameters<typeof executeGenieTool>[1], args: unknown, context: ServerContext) => {
    const bearer = context.http?.authInfo?.token;
    const userId = bearer ? await resolveBearerToken(bearer) : null;
    if (!userId) return { isError: true, content: [{ type: "text" as const, text: "Authentication is required. Provide a valid Twiggy bearer token." }] };
    const result = await executeGenieTool(userId, name, args, context.mcpReq.id);
    if (!result.ok) return { isError: true, content: [{ type: "text" as const, text: result.message }], structuredContent: { ok: false, code: result.code, message: result.message } };
    return { content: [{ type: "text" as const, text: JSON.stringify(result.data) }], structuredContent: { ok: true, data: result.data as Record<string, unknown> } };
  };
  server.registerTool("search_restaurants", { title: "Search restaurants", description: "Find real restaurants. Use maxBudget for rupee budgets; maxPrice is a restaurant band from 1 to 4.", inputSchema: toolSchemas.search_restaurants, outputSchema }, (args, context) => run("search_restaurants", args, context));
  server.registerTool("get_menu", { title: "Get menu", description: "Get a restaurant's verified menu, filtered by the user's saved diet and allergens.", inputSchema: toolSchemas.get_menu, outputSchema }, (args, context) => run("get_menu", args, context));
  server.registerTool("add_to_cart", { title: "Update cart", description: "Add a dish, or set/remove a cart line by itemId and quantity. Server-side safety checks always apply.", inputSchema: toolSchemas.add_to_cart, outputSchema }, (args, context) => run("add_to_cart", args, context));
  server.registerTool("view_cart", { title: "View cart", description: "View the current user's cart with real totals and ETA.", inputSchema: toolSchemas.view_cart, outputSchema }, (args, context) => run("view_cart", args, context));
  server.registerTool("preview_order", { title: "Preview order", description: "Validate and preview a cart; returns a short-lived confirmation ID and exact total.", inputSchema: toolSchemas.preview_order, outputSchema }, (args, context) => run("preview_order", args, context));
  server.registerTool("place_order", { title: "Place confirmed order", description: "Place a current preview only after explicit user confirmation; over ₹2,000 also requires explicit approval.", inputSchema: toolSchemas.place_order, outputSchema }, (args, context) => run("place_order", args, context));
  server.registerTool("track_order", { title: "Track order", description: "Track an order owned by the authenticated user.", inputSchema: toolSchemas.track_order, outputSchema }, (args, context) => run("track_order", args, context));
  server.registerTool("cancel_order", { title: "Cancel order", description: "Cancel an owned order while cancellation is allowed.", inputSchema: toolSchemas.cancel_order, outputSchema }, (args, context) => run("cancel_order", args, context));
}, { serverInfo: { name: "twiggy-genie", version: "1.0.0" } });

const authenticated = withMcpAuth(server, async (_request, bearerToken): Promise<AuthInfo | undefined> => {
  if (!bearerToken || !await resolveBearerToken(bearerToken)) return undefined;
  return { token: bearerToken, clientId: "twiggy-bearer", scopes: ["twiggy:commerce"] };
}, { required: true });

async function withCors(request: Request) {
  const response = await authenticated(request);
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
export const GET = withCors;
export const POST = withCors;
export const DELETE = withCors;
export function OPTIONS() {
  return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID", "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version" } });
}
