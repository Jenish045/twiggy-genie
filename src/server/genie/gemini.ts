import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { Content, FunctionCall, GenerateContentConfig } from "@google/genai";
import { z } from "zod";
import { registeredGenieTools } from "@/server/mcp/tools";
import { agentToolDefinitions } from "@/server/genie/agent-tools";

export const PRIMARY_MODEL = "gemini-3.5-flash-lite";
export class GenieUnavailableError extends Error { constructor(message: string, readonly status = 503) { super(message); } }

export function getGeminiClient() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GenieUnavailableError("Genie is not configured yet. Add GEMINI_API_KEY to the server environment.", 503);
  return new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 20_000, retryOptions: { attempts: 1 } } });
}
export const geminiTools = [{ functionDeclarations: [
  ...registeredGenieTools.map((tool) => ({ name: tool.name, description: tool.description, parametersJsonSchema: z.toJSONSchema(tool.inputSchema) })),
  ...agentToolDefinitions.map((tool) => ({ name: tool.name, description: tool.description, parametersJsonSchema: z.toJSONSchema(tool.inputSchema) })),
] }];

function statusOf(error: unknown): number | undefined { return typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : undefined; }
function errorText(error: unknown) { return error instanceof Error ? error.message : String(error); }
function retryable(error: unknown) {
  const status = statusOf(error);
  if ([500, 502, 503, 504].includes(status ?? 0)) return true;
  if (status === 429) {
    const detail = errorText(error).toLowerCase();
    const dailyQuota = /(per day|daily|requests_per_day|requests per day|quota exhausted)/i.test(detail);
    const shortRateLimit = /(requests per minute|requests_per_minute|tokens per minute|tokens_per_minute|per minute|rpm|tpm|rate limit|too many requests)/i.test(detail);
    return !dailyQuota && shortRateLimit;
  }
  if (status) return false;
  return /(timed? ?out|timeout|fetch failed|network|socket|empty generation)/i.test(errorText(error));
}
function providerFailureMessage(error: unknown) {
  const status = statusOf(error); const detail = errorText(error).toLowerCase();
  if (status === 429 && /(tokens per minute|tokens_per_minute|\btpm\b)/i.test(detail)) return retryable(error) ? "Gemini's short-term token quota is busy. Please wait briefly and retry." : "Gemini's token quota is unavailable. Genie will not switch to paid inference.";
  if (status === 429 && /(requests per minute|requests_per_minute|\brpm\b)/i.test(detail)) return retryable(error) ? "Gemini is rate limiting requests. Please wait briefly and retry." : "Gemini's request quota is unavailable. Genie will not switch to paid inference.";
  if (status === 429) return "Gemini's free-tier request quota is unavailable or exhausted. Genie will not switch to paid inference.";
  if (status === 400) return "Gemini rejected the request format.";
  if (status === 401 || status === 403) return "Gemini rejected the configured credentials or project access.";
  if (status === 404) return "The configured Gemini model is unavailable.";
  if (detail.includes("empty generation")) return "Gemini returned no text or function call after bounded retries.";
  return "Genie could not reach Gemini. Please try again shortly.";
}
function retryAfterMs(error: unknown) {
  if (typeof error !== "object" || error === null || !("headers" in error)) return 0;
  const headers = error.headers as { get?: (name: string) => string | null; [key: string]: unknown };
  const raw = headers.get?.("retry-after") ?? (typeof headers["retry-after"] === "string" ? headers["retry-after"] as string : undefined);
  if (!raw) return 0;
  const seconds = Number(raw); if (Number.isFinite(seconds)) return Math.max(0, Math.min(20_000, seconds * 1000));
  const date = Date.parse(raw); return Number.isNaN(date) ? 0 : Math.max(0, Math.min(20_000, date - Date.now()));
}
function providerErrorStatus(error: unknown) {
  if (typeof error !== "object" || error === null) return undefined;
  const nested = (error as { error?: { status?: unknown } }).error;
  return typeof nested?.status === "string" ? nested.status : undefined;
}
function requestIdFrom(error: unknown) {
  if (typeof error !== "object" || error === null || !("headers" in error)) return undefined;
  const headers = (error as { headers?: { get?: (name: string) => string | null } }).headers;
  return headers?.get?.("x-goog-request-id") ?? headers?.get?.("x-request-id") ?? undefined;
}
function safeProviderMessage(error: unknown) {
  const message = errorText(error).replace(/AIza[\w-]{20,}/g, "[redacted-key]").replace(/twg_[\w-]{30,}/g, "[redacted-token]").replace(/Bearer\s+\S+/gi, "Bearer [redacted]").replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[redacted-email]");
  return message.slice(0, 240);
}
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => { const timer = setTimeout(resolve, ms); signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true }); });

function collectFunctionCalls(result: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>) {
  const supplied = result.functionCalls ?? [];
  if (supplied.length) return supplied;
  return (result.candidates?.[0]?.content?.parts ?? []).flatMap((part) => part.functionCall ? [part.functionCall] : []);
}
function collectText(result: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>) {
  if (typeof result.text === "string" && result.text.length) return result.text;
  return (result.candidates?.[0]?.content?.parts ?? []).flatMap((part) => typeof part.text === "string" ? [part.text] : []).join("");
}

// Each tool-selection/response round is a unary request. SSE carries only application progress.
export async function generateGeminiTurn(ai: GoogleGenAI, contents: Content[], config: GenerateContentConfig, _preferredModel: string, signal: AbortSignal, onText: (text: string) => void, onProviderRequest?: (elapsedMs: number | null) => void) {
  if (process.env.GEMINI_MODEL && process.env.GEMINI_MODEL !== PRIMARY_MODEL) throw new GenieUnavailableError("GEMINI_MODEL must be gemini-3.5-flash-lite.", 503);
  let retries = 0; let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    const startedAt = Date.now();
    try {
      onProviderRequest?.(null);
      const result = await ai.models.generateContent({ model: PRIMARY_MODEL, contents, config: { ...config, abortSignal: signal } });
      onProviderRequest?.(Date.now() - startedAt);
      const actualModel = result.modelVersion ?? PRIMARY_MODEL;
      if (actualModel !== PRIMARY_MODEL) throw new GenieUnavailableError(`Gemini returned unexpected model ${actualModel}.`, 502);
      const functionCalls: FunctionCall[] = collectFunctionCalls(result); const text = collectText(result); const modelContent = result.candidates?.[0]?.content;
      const finishReason = result.candidates?.[0]?.finishReason;
      if (!text.trim() && functionCalls.length === 0) throw new Error(`empty generation (finishReason=${finishReason ?? "missing"})`);
      if (text) onText(text);
      const usage = result.usageMetadata;
      console.info(JSON.stringify({ event: "genie_unary", apiRoute: "gemini-developer-api", requestedModel: PRIMARY_MODEL, actualModel, elapsedMs: Date.now() - startedAt, status: 200, retryCount: retries, finishReason, parts: modelContent?.parts?.map((part) => part.functionCall ? "functionCall" : part.text !== undefined ? "text" : "other"), success: true, tokenUsage: usage ? { prompt: usage.promptTokenCount, output: usage.candidatesTokenCount, total: usage.totalTokenCount } : undefined }));
      return { text, functionCalls, modelContent, model: PRIMARY_MODEL, actualModel, fallback: false, retries, usage: { inputTokens: usage?.promptTokenCount ?? 0, outputTokens: usage?.candidatesTokenCount ?? 0 } };
    } catch (error) {
      onProviderRequest?.(Date.now() - startedAt);
      if (error instanceof GenieUnavailableError && !retryable(error)) throw error;
      lastError = error; const status = statusOf(error) ?? 0; const transient = retryable(error);
      const detail = errorText(error).toLowerCase();
      const quotaClass = status === 429 ? /(per day|daily|requests_per_day|requests per day)/i.test(detail) ? "daily" : /(tokens per minute|tokens_per_minute|\btpm\b)/i.test(detail) ? "tpm" : /(requests per minute|requests_per_minute|\brpm\b)/i.test(detail) ? "rpm" : "provider_quota" : undefined;
      const delayMs = retryAfterMs(error);
      console.warn(JSON.stringify({ event: "genie_unary", apiRoute: "gemini-developer-api", requestedModel: PRIMARY_MODEL, elapsedMs: Date.now() - startedAt, httpStatus: status, providerStatus: providerErrorStatus(error), providerMessage: safeProviderMessage(error), providerRequestId: requestIdFrom(error), retryAfterMs: delayMs || undefined, retryCount: retries, success: false, errorClass: status === 429 ? transient ? "short_rate_limit" : "quota_or_project_limit" : status === 400 ? "invalid_request" : status === 401 || status === 403 ? "auth" : status === 404 ? "model_not_found" : "transient_or_empty", quotaClass }));
      if (!transient) throw new GenieUnavailableError(providerFailureMessage(error), status || 503);
      if (attempt + 1 < 4) { retries += 1; const backoff = Math.min(6000, 500 * 2 ** attempt) * (0.75 + Math.random() * 0.5); await wait(Math.max(retryAfterMs(error), backoff), signal); }
    }
  }
  throw new GenieUnavailableError(providerFailureMessage(lastError), statusOf(lastError) || 503);
}
