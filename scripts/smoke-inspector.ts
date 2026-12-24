import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for MCP Inspector verification");
const database = neon(databaseUrl);

function invokeInspector(token: string, method: "tools/list" | "tools/call", extra: string[] = []) {
  const npmExec = process.env.npm_execpath;
  if (!npmExec) throw new Error("npm_execpath is unavailable; run this through npm run test:inspector:local");
  const args = [npmExec, "exec", "--yes", "--package=@modelcontextprotocol/inspector", "--", "mcp-inspector", "--cli", "--server-url", `${baseUrl}/mcp`, "--transport", "http", "--protocol-era", "auto", "--header", `Authorization: Bearer ${token}`, "--method", method, "--format", "json", "--quiet", ...extra];
  const result = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 60_000, windowsHide: true, maxBuffer: 4_000_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Official MCP Inspector ${method} exited ${result.status}: ${(result.stderr || result.stdout).slice(0, 600)}`);
  try { return JSON.parse(result.stdout) as Record<string, unknown>; }
  catch { throw new Error(`Official MCP Inspector ${method} returned non-JSON output: ${result.stdout.slice(0, 400)}`); }
}

async function main() {
  let userId: string | undefined;
  try {
    const issuedResponse = await fetch(`${baseUrl}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 }), signal: AbortSignal.timeout(15_000) });
    assert.equal(issuedResponse.status, 201);
    const issued = await issuedResponse.json() as { token: string };
    const profileResponse = await fetch(`${baseUrl}/api/profile`, { headers: { Authorization: `Bearer ${issued.token}` }, signal: AbortSignal.timeout(15_000) });
    const profile = await profileResponse.json() as { profile: { userId: string } }; userId = profile.profile.userId;
    const discovery = invokeInspector(issued.token, "tools/list");
    const discoveryBody = (discovery.result ?? discovery.data ?? discovery) as Record<string, unknown>;
    const tools = discoveryBody.tools as Array<{ name: string; inputSchema?: unknown; outputSchema?: unknown }> | undefined;
    assert.ok(Array.isArray(tools), `Inspector tools/list output keys: ${Object.keys(discovery).join(", ")}; nested keys: ${Object.keys(discoveryBody).join(", ")}`);
    const names = tools.map((tool) => tool.name).sort();
    assert.deepEqual(names, ["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"]);
    assert.ok(tools.every((tool) => tool.inputSchema && tool.outputSchema));
    const call = invokeInspector(issued.token, "tools/call", ["--tool-name", "search_restaurants", "--tool-args-json", JSON.stringify({ city: "Bengaluru", openOnly: true })]);
    assert.ok(!call.isError);
    assert.ok(JSON.stringify(call).includes("R001"));
    console.log(JSON.stringify({ inspector: "official @modelcontextprotocol/inspector CLI", transport: "authenticated Streamable HTTP", endpoint: "/mcp", initialization: true, protocolNegotiation: true, discoveredTools: names, schemas: "input and output present for all eight", toolCall: "search_restaurants returned live Bengaluru data", passed: true }, null, 2));
  } finally {
    if (userId) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await database`delete from orders where user_id = ${userId}`;
          await database`delete from carts where user_id = ${userId}`;
          await database`delete from api_tokens where user_id = ${userId}`;
          await database`delete from user_profiles where user_id = ${userId}`;
          await database`delete from "user" where id = ${userId}`;
          break;
        } catch (error) { if (attempt === 2) throw error; await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1))); }
      }
    }
  }
}
void main().catch((error: unknown) => { console.error("MCP Inspector integration failed:", error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
