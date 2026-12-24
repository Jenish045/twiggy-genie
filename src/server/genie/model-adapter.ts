import type { Content, GenerateContentConfig } from "@google/genai";
import { generateGeminiTurn, getGeminiClient } from "@/server/genie/gemini";

export type AgentModelFunctionCall = { id?: string; name?: string; args?: Record<string, unknown> };
export type AgentModelCompletion = { text: string; functionCalls: AgentModelFunctionCall[]; usage: { inputTokens: number; outputTokens: number }; retries: number; model: string };
export type AgentModelRequest = {
  contents: Content[];
  config: GenerateContentConfig;
  signal: AbortSignal;
  onText: (text: string) => void;
  onProviderRequest?: (elapsedMs: number | null) => void;
};

/** One injected provider boundary for production Gemini and deterministic offline fixtures. */
export interface AgentModelAdapter {
  generate(input: AgentModelRequest): Promise<AgentModelCompletion>;
}

export const productionGeminiAdapter: AgentModelAdapter = {
  generate({ contents, config, signal, onText, onProviderRequest }) {
    return generateGeminiTurn(getGeminiClient(), contents, config, "gemini-3.5-flash-lite", signal, onText, onProviderRequest);
  },
};

