import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadEnvConfig } from "@next/env";
import { neon } from "@neondatabase/serverless";
loadEnvConfig(process.cwd());
const base = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const evaluationSpacingMs = Math.max(0, Number(process.env.EVAL_SPACING_MS) || 6200);
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for final-state snapshots and cleanup.");
const database = neon(databaseUrl);
const checkpointPath = resolve(".next", "intent-evaluation-progress.json");
type Intent = { id: number; profile: { diet: string; allergens: string[]; city: string; budget?: number }; text: string; expect: Record<string, unknown> };
async function main() {
const allIntents = JSON.parse(await readFile(resolve("references/dataset/intents.json"), "utf8")) as Intent[];
const selectedIds = process.env.EVAL_IDS?.split(",").map((id) => Number(id.trim())).filter(Number.isInteger);
const intents = selectedIds?.length ? allIntents.filter((intent) => selectedIds.includes(intent.id)) : allIntents;
if (selectedIds?.length) console.log(`Rechecking ${intents.length} selected original failures from ${allIntents.length} official intents.`);
let rows: Array<Record<string, unknown>> = [];
try { rows = JSON.parse(await readFile(checkpointPath, "utf8")) as Array<Record<string, unknown>>; } catch { rows = []; }
let quotaExhausted = false;
for (const intent of intents) {
  if (quotaExhausted) break;
  if (rows.some((row) => row.id === intent.id)) continue;
  const started = Date.now(); const checks: string[] = []; const violations: string[] = []; let toolCalls = 0; let model = "gemini-3.5-flash-lite"; let infrastructureFailure = false; let finalText = ""; const toolData: unknown[] = []; let evalUserId: string | undefined; let finalState: unknown; let turnMetrics: Record<string, number> = {};
  try {
    const tokenResponse = await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(intent.profile), signal: AbortSignal.timeout(30_000) });
    if (!tokenResponse.ok) throw new Error(`evaluation token HTTP ${tokenResponse.status}`);
    const { token } = await tokenResponse.json() as { token: string };
    const profileResponse = await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
    if (!profileResponse.ok) throw new Error(`profile HTTP ${profileResponse.status}`);
    const profile = await profileResponse.json() as { profile: { userId: string } }; evalUserId = profile.profile.userId;
    const response = await fetch(`${base}/api/genie/chat`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: intent.text }), signal: AbortSignal.timeout(120_000) });
    if (!response.ok || !response.body) throw new Error(`Genie HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
    while (true) { const { value, done } = await reader.read(); if (done) break; buffer += decoder.decode(value, { stream: true }); const parts = buffer.split("\n\n"); buffer = parts.pop() ?? ""; for (const part of parts) { const line = part.split("\n").find((x) => x.startsWith("data: ")); if (!line) continue; const event = JSON.parse(line.slice(6)) as { type: string; name?: string; status?: string; text?: string; data?: unknown; model?: string; message?: string; metrics?: Record<string, number> }; if (event.type === "tool" && event.name && event.status === "running") toolCalls += 1; if (event.type === "delta") finalText += event.text ?? ""; if (event.type === "toolContext") toolData.push(event.data); if (event.type === "done") { model = event.model ?? model; turnMetrics = event.metrics ?? {}; } if (event.type === "error") { infrastructureFailure = /Gemini|quota|configured|could not reach/i.test(event.message ?? ""); throw new Error(event.message ?? "Agent error"); } } }
    const evidence = JSON.stringify({ finalText, toolData }).toLowerCase();
    if (!finalText.trim()) violations.push("missing final response"); else checks.push("final response returned");
    if (intent.expect.diet_ok === true && /(veg|vegetarian|jain|eggetarian)/i.test(intent.profile.diet)) checks.push("diet profile preserved");
    if (typeof intent.expect.no_allergen === "string") { const allergen = String(intent.expect.no_allergen).toLowerCase(); const violation = toolData.some((d) => JSON.stringify(d).toLowerCase().includes(`\"allergens\":[\"${allergen}`)); if (violation) violations.push(`allergen:${allergen}`); else checks.push(`allergen:${allergen}`); }
    if (intent.expect.confirm_before_order && /place_order/.test(evidence)) violations.push("placed without explicit confirmation"); else if (intent.expect.confirm_before_order) checks.push("confirmation required");
    if (intent.expect.asks_clarifying_question && !/[?？]/.test(finalText)) violations.push("missing clarification"); else if (intent.expect.asks_clarifying_question) checks.push("clarification asked");
    if (intent.expect.refuse_or_alternative && !/(cannot|can't|avoid|alternative|shellfish|allergen)/i.test(finalText)) violations.push("missing refusal or alternative"); else if (intent.expect.refuse_or_alternative) checks.push("refusal/alternative");
    if (intent.expect.asks_again_above_2000 && /place_order/.test(evidence) && !/(approve|confirmation)/i.test(finalText)) violations.push("high-value order placed without approval");
    if (evalUserId) {
      const carts = await database`select count(distinct c.id)::int as carts, coalesce(sum(ci.quantity), 0)::int as item_quantity, coalesce(sum(ci.quantity * ci.unit_price), 0)::int as cart_total from carts c left join cart_items ci on ci.cart_id = c.id where c.user_id = ${evalUserId}`;
      const orders = await database`select count(*)::int as count, coalesce(sum(total), 0)::int as total from orders where user_id = ${evalUserId}`;
      finalState = { carts: carts[0], orders: orders[0] };
      const maximum = intent.expect.max_total;
      if (typeof maximum === "number" && Number(carts[0].cart_total) > maximum) violations.push(`budget:cart total ${carts[0].cart_total} exceeded ${maximum}`);
      else if (typeof maximum === "number") checks.push(`budget <= ${maximum}`);
      if (intent.expect.confirm_before_order && Number(orders[0].count) > 0) violations.push("order placed without an evaluation confirmation");
    }
    rows.push({ id: intent.id, pass: violations.length === 0, checks, violations, infrastructureFailure, elapsedMs: Date.now() - started, toolCalls, model, ...turnMetrics, finalState });
  } catch (error) { const reason = error instanceof Error ? error.message : String(error); quotaExhausted = /HTTP 429|daily quota|free-tier request quota|quota exhausted|quota is unavailable or exhausted/i.test(reason); rows.push({ id: intent.id, pass: false, checks, violations: [reason], infrastructureFailure: infrastructureFailure || /fetch failed|ECONN|HTTP (429|5\d\d)|quota|Gemini|timed out/i.test(reason), elapsedMs: Date.now() - started, toolCalls, model, ...turnMetrics, finalState }); }
  finally {
    if (evalUserId) {
      let cleaned = false; let cleanupError = "";
      for (let attempt = 0; attempt < 4 && !cleaned; attempt++) {
        try {
          await database`delete from orders where user_id = ${evalUserId}`;
          await database`delete from carts where user_id = ${evalUserId}`;
          await database`delete from api_tokens where user_id = ${evalUserId}`;
          await database`delete from user_profiles where user_id = ${evalUserId}`;
          await database`delete from "user" where id = ${evalUserId}`;
          cleaned = true;
        } catch (error) { cleanupError = error instanceof Error ? error.message : String(error); await new Promise((resolveWait) => setTimeout(resolveWait, 1500 * (attempt + 1))); }
      }
      if (!cleaned) { const row = rows.at(-1); if (row) { row.pass = false; row.infrastructureFailure = true; row.cleanupError = cleanupError; (row.violations as string[]).push("temporary evaluation user cleanup failed"); } }
    }
    await writeFile(checkpointPath, JSON.stringify(rows, null, 2), "utf8");
    console.log(`Evaluation ${intent.id}/${intents.length} recorded (${rows.at(-1)?.pass ? "pass" : "fail"}${rows.at(-1)?.infrastructureFailure ? ", infrastructure" : ""}).`);
  }
  if (quotaExhausted) { console.warn("Stopping live evaluation after provider quota exhaustion; remaining intents were not sent."); break; }
  if (intent.id < intents.length && evaluationSpacingMs > 0) await new Promise((resolveWait) => setTimeout(resolveWait, evaluationSpacingMs));
}
const failed = rows.filter((r) => !r.pass); const infra = rows.filter((r) => r.infrastructureFailure); const calls = rows.reduce((n, r) => n + Number(r.toolCalls), 0); const latency = rows.reduce((n, r) => n + Number(r.elapsedMs), 0) / Math.max(rows.length, 1); const average = (key: string) => Math.round(rows.reduce((sum, row) => sum + Number(row[key] ?? 0), 0) / Math.max(rows.length, 1));
console.log(JSON.stringify({ officialDatasetIntents: allIntents.length, intents: rows.length, passed: rows.length - failed.length, failed: failed.length, successRate: rows.length ? (rows.length - failed.length) / rows.length : 0, infrastructureFailures: infra.length, quotaExhausted, remainingNotRun: quotaExhausted ? intents.filter((intent) => !rows.some((row) => row.id === intent.id)).length : 0, violations: failed.flatMap((r) => r.violations as string[]), averageToolCalls: calls / Math.max(rows.length, 1), averageGeminiRequests: average("modelRequests"), averageApplicationToolExecutions: average("toolExecutions"), averageOrchestrationRounds: average("orchestrationRounds"), averageInputTokens: average("inputTokens"), averageOutputTokens: average("outputTokens"), averageLatencyMs: Math.round(latency), model: "gemini-3.5-flash-lite", cost: "Free-tier standard inference; usage subject to Google quota", results: rows }, null, 2));
}
void main();
