import { GoogleGenAI, Type, FunctionCallingConfigMode, type Content } from "@google/genai";
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());
const model = "gemini-3.5-flash-lite";
const configured = { model: process.env.GEMINI_MODEL, keyPresent: !!process.env.GEMINI_API_KEY, vertexEnvironment: !!process.env.GOOGLE_GENAI_USE_VERTEXAI, googleProjectEnvironment: !!process.env.GOOGLE_CLOUD_PROJECT };
const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error("GEMINI_API_KEY is missing from the server environment");
const ai = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 20_000, retryOptions: { attempts: 1 } } });
const search = { name: "search_restaurants", description: "Search restaurants in a city.", parameters: { type: Type.OBJECT, properties: { city: { type: Type.STRING }, cuisine: { type: Type.STRING }, openOnly: { type: Type.BOOLEAN } }, required: ["city"] } };
const add = { name: "add_to_cart", description: "Add one menu dish to the user's cart.", parameters: { type: Type.OBJECT, properties: { dishId: { type: Type.STRING }, quantity: { type: Type.NUMBER } }, required: ["dishId", "quantity"] } };
function summary(response: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>) {
  const content = response.candidates?.[0]?.content;
  const functions = response.functionCalls ?? content?.parts?.flatMap((part) => part.functionCall ? [part.functionCall] : []) ?? [];
  const text = response.text || content?.parts?.flatMap((part) => part.text ? [part.text] : []).join("") || "";
  return { modelVersion: response.modelVersion, finishReason: response.candidates?.[0]?.finishReason, candidateCount: response.candidates?.length ?? 0, contentRole: content?.role, partKinds: content?.parts?.map((part) => part.functionCall ? "functionCall" : part.text !== undefined ? "text" : "other") ?? [], textPresent: !!text.trim(), textPreview: text.trim().slice(0, 100), functionCalls: functions.map((call) => ({ name: call.name, args: call.args, idPresent: !!call.id })), tokens: response.usageMetadata?.totalTokenCount, content, text, functions };
}
async function checkModel() {
  const checks: Array<Record<string, unknown>> = []; let routedModel: string | undefined;
  try {
    const basicResponse = await ai.models.generateContent({ model, contents: "Reply with the single word READY.", config: { maxOutputTokens: 40 } });
    const basic = summary(basicResponse); routedModel = basic.modelVersion ?? model;
    checks.push({ check: "basic text", ok: basic.textPresent && routedModel === model, details: { modelVersion: basic.modelVersion, finishReason: basic.finishReason, candidateCount: basic.candidateCount, contentRole: basic.contentRole, partKinds: basic.partKinds, textPresent: basic.textPresent, textPreview: basic.textPreview, tokens: basic.tokens } });

    const searchPrompt = "Find open South Indian restaurants in Bengaluru. Call search_restaurants; do not answer until the tool result arrives.";
    const searchResponse = await ai.models.generateContent({ model, contents: searchPrompt, config: { tools: [{ functionDeclarations: [search] }], toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY, allowedFunctionNames: ["search_restaurants"] } }, maxOutputTokens: 180 } });
    const searchResult = summary(searchResponse); routedModel = searchResult.modelVersion ?? routedModel;
    const searchCall = searchResult.functions[0] as { name?: string; args?: Record<string, unknown>; id?: string } | undefined;
    checks.push({ check: "restaurant search function call", ok: searchCall?.name === "search_restaurants", details: { modelVersion: searchResult.modelVersion, finishReason: searchResult.finishReason, candidateCount: searchResult.candidateCount, contentRole: searchResult.contentRole, partKinds: searchResult.partKinds, functionCalls: searchResult.functionCalls } });

    let searchSummary: Record<string, unknown> | undefined;
    if (searchCall?.name) {
      const contents: Content[] = [{ role: "user", parts: [{ text: searchPrompt }] }, searchResult.content as Content, { role: "user", parts: [{ functionResponse: { id: searchCall.id, name: searchCall.name, response: { restaurants: [{ id: "R001", name: "Bengaluru Kitchen", cuisine: "South Indian", isOpen: true, rating: 4.5 }] } } }] }];
      const followup = summary(await ai.models.generateContent({ model, contents, config: { tools: [{ functionDeclarations: [search] }], maxOutputTokens: 180 } }));
      searchSummary = { modelVersion: followup.modelVersion, finishReason: followup.finishReason, textPresent: followup.textPresent, textPreview: followup.textPreview, tokens: followup.tokens };
      checks.push({ check: "multi-turn tool-result processing", ok: followup.textPresent, details: searchSummary });
    } else checks.push({ check: "multi-turn tool-result processing", ok: false, skipped: "No search function call was returned." });

    const cartPrompt = "Add one of dish D0001 to my cart. Call add_to_cart with quantity 1. Do not answer in text.";
    const cartResponse = summary(await ai.models.generateContent({ model, contents: cartPrompt, config: { tools: [{ functionDeclarations: [add] }], toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY, allowedFunctionNames: ["add_to_cart"] } }, maxOutputTokens: 100 } }));
    const cartCall = cartResponse.functions[0] as { name?: string; args?: Record<string, unknown>; id?: string } | undefined;
    const cartCalled = cartCall?.name === "add_to_cart" && cartCall.args?.dishId === "D0001" && cartCall.args?.quantity === 1;
    checks.push({ check: "cart-operation function call", ok: cartCalled, details: { modelVersion: cartResponse.modelVersion, finishReason: cartResponse.finishReason, partKinds: cartResponse.partKinds, functionCalls: cartResponse.functionCalls } });
    if (cartCall?.name) {
      const contents: Content[] = [{ role: "user", parts: [{ text: cartPrompt }] }, cartResponse.content as Content, { role: "user", parts: [{ functionResponse: { id: cartCall.id, name: cartCall.name, response: { ok: true, data: { items: [{ dishId: "D0001", quantity: 1 }], total: 343 } } } }] }];
      contents.push({ role: "user", parts: [{ text: "The cart tool has completed. Give a brief user-facing confirmation in plain text. Do not call any tools." }] });
      const response = summary(await ai.models.generateContent({ model, contents, config: { maxOutputTokens: 140 } }));
      checks.push({ check: "cart tool-result processing", ok: response.textPresent && response.functions.length === 0, details: { modelVersion: response.modelVersion, finishReason: response.finishReason, partKinds: response.partKinds, textPresent: response.textPresent, textPreview: response.textPreview, tokens: response.tokens } });
    } else checks.push({ check: "cart tool-result processing", ok: false, skipped: "No add_to_cart function call was returned." });
  } catch (error) {
    const e = error as { status?: number; message?: string };
    checks.push({ check: "request error", ok: false, status: e.status, error: e.message ?? "Gemini request failed" });
  }
  return { requestedModel: model, actualModel: routedModel, checks, passed: checks.filter((check) => check.ok).length, total: checks.length };
}
async function main() {
  const results = [await checkModel()];
  const report = { apiRoute: "@google/genai with AI Studio GEMINI_API_KEY (Gemini Developer API; v1beta generateContent)", configured, results, passed: results[0].passed, total: results[0].total };
  console.log(JSON.stringify(report, null, 2));
  if (results.some((row) => row.passed !== row.total)) process.exitCode = 1;
}
void main();
