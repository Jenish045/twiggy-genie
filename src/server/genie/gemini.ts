import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { Content, FunctionCall, GenerateContentConfig } from "@google/genai";
import { z } from "zod";
import { registeredGenieTools } from "@/server/mcp/tools";

export const PRIMARY_MODEL = process.env.GEMINI_MODEL ?? "gemini-3.8-flash";
export const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL ?? "gemini-3.5-flash-lite";

export class GenieUnavailableError extends Error {
  constructor(message: string, readonly status = 503) { super(message); }
}

export function getGeminiClient() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GenieUnavailableError("Genie is not configured yet. Add GEMINI_API_KEY to the server environment.", 503);
  return new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 20_000, retryOptions: { attempts: 1 } } });
}

export const geminiTools = [{ functionDeclarations: registeredGenieTools.map((tool) => ({ name: tool.name, description: tool.description, parametersJsonSchema: z.toJSONSchema(tool.inputSchema) })) }];

function statusOf(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error && typeof error.status === "number") return error.status;
  return undefined;
}
function errorText(error: unknown) { return error instanceof Error ? error.message : String(error); }
function transient(error: unknown) {
  const status = statusOf(error);
  if ([500, 502, 503, 504].includes(status ?? 0)) return true;
  if (!status && /(timed? ?out|timeout|fetch failed|network|socket)/i.test(errorText(error))) return true;
  if (status !== 429) return false;
  const text = errorText(error).toLowerCase();
  if (/(billing|daily|monthly|free tier.*unavailable|quota.*(exhausted|exceeded)|limit.*exceed)/.test(text)) return false;
  return /(per minute|requests per minute|rate limit|too many requests|retry[- ]after|try again in)/.test(text);
}
function providerFailureMessage(error: unknown) {
  if (statusOf(error) === 429 && !transient(error)) return "Gemini free-tier quota is unavailable or exhausted. Genie will not switch to paid inference.";
  if (statusOf(error) === 429) return "Gemini is rate limiting requests. Please wait briefly and retry.";
  if (statusOf(error) === 401 || statusOf(error) === 403) return "Gemini rejected the configured credentials or project access.";
  if (statusOf(error) === 404) return "The configured Gemini model is unavailable.";
  return "Genie could not reach Gemini. Please try again shortly.";
}
function retryAfterMs(error: unknown) {
  if (typeof error !== "object" || error === null || !("headers" in error)) return undefined;
  const headers = error.headers as { get?: (name: string) => string | null; [key: string]: unknown };
  const raw = typeof headers?.get === "function" ? headers.get("retry-after") : headers?.["retry-after"];
  if (typeof raw !== "string") return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, Math.min(20_000, seconds * 1000));
  const date = Date.parse(raw);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.min(20_000, date - Date.now()));
}
function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });
}

export async function streamGeminiTurn(ai: GoogleGenAI, contents: Content[], config: GenerateContentConfig, preferredModel: string, signal: AbortSignal, onText: (text: string) => void) {
  const models = preferredModel === PRIMARY_MODEL ? [PRIMARY_MODEL, FALLBACK_MODEL] : [preferredModel];
  let retries = 0;
  let lastError: unknown;
  for (let modelIndex = 0; modelIndex < models.length; modelIndex += 1) {
    const model = models[modelIndex];
    const maxAttempts = modelIndex === 0 && models.length > 1 ? 4 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let hasSentText = false;
      const startedAt = Date.now();
      try {
        const chunks = await ai.models.generateContentStream({ model, contents, config: { ...config, abortSignal: signal } });
        let text = "";
        let modelContent: Content | undefined;
        let actualModel = model;
        let usage: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number } | undefined;
        const functionCalls: FunctionCall[] = [];
        for await (const chunk of chunks) {
          if (signal.aborted) throw signal.reason;
          if (chunk.text) { text += chunk.text; hasSentText = true; onText(chunk.text); }
          const candidate = chunk.candidates?.[0]?.content;
          if (candidate) modelContent = candidate;
          if (chunk.modelVersion) actualModel = chunk.modelVersion;
          if (chunk.usageMetadata) usage = chunk.usageMetadata;
          for (const call of chunk.functionCalls ?? []) {
            const key = call.id ?? `${call.name}:${JSON.stringify(call.args ?? {})}`;
            const existing = functionCalls.findIndex((item) => (item.id ?? `${item.name}:${JSON.stringify(item.args ?? {})}`) === key);
            if (existing < 0) functionCalls.push(call); else functionCalls[existing] = call;
          }
        }
        if (!modelContent && functionCalls.length) modelContent = { role: "model", parts: functionCalls.map((functionCall) => ({ functionCall })) };
        console.info(JSON.stringify({ event: "genie_stream", requestedModel: model, actualModel, elapsedMs: Date.now() - startedAt, status: 200, retryCount: retries, fallbackUsage: modelIndex > 0, tokenUsage: usage ? { prompt: usage.promptTokenCount, output: usage.candidatesTokenCount, total: usage.totalTokenCount } : undefined, success: true }));
        return { text, functionCalls, modelContent, model, actualModel, fallback: modelIndex > 0, retries };
      } catch (error) {
        lastError = error;
        const status = statusOf(error) ?? 0;
        console.warn(JSON.stringify({ event: "genie_stream", requestedModel: model, elapsedMs: Date.now() - startedAt, status, retryCount: retries, fallbackUsage: modelIndex > 0, success: false }));
        if (hasSentText) throw new GenieUnavailableError("The response stream stopped. Please continue from the text already shown; Genie will not replay it.", status || 503);
        if (!transient(error)) throw new GenieUnavailableError(providerFailureMessage(error), status || 503);
        if (attempt + 1 < maxAttempts) {
          retries += 1;
          const serverDelay = retryAfterMs(error) ?? 0;
          const backoff = Math.min(4000, 1000 * (2 ** attempt)) * (0.75 + Math.random() * 0.5);
          await wait(Math.max(serverDelay, backoff), signal);
        }
      }
    }
    if (modelIndex === 0 && statusOf(lastError) === 429) break;
  }
  throw new GenieUnavailableError(providerFailureMessage(lastError));
}
