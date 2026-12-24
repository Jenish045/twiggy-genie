export type PlannedToolCall<TArgs = Record<string, unknown>> = { id?: string; name: string; args?: TArgs };
export type ToolBatchResult<TCall, TResult> = { call: TCall; result: TResult; elapsedMs: number };

const MUTATIONS = new Set(["add_to_cart", "place_order", "cancel_order", "group_order"]);

/** Preserve model call order while running independent reads with a small fixed worker pool. */
export async function executeToolBatch<TCall extends PlannedToolCall, TResult>(
  calls: TCall[],
  execute: (call: TCall) => Promise<TResult>,
  concurrency = 3,
): Promise<ToolBatchResult<TCall, TResult>[]> {
  const results = new Array<ToolBatchResult<TCall, TResult>>(calls.length);
  const run = async (index: number) => {
    const startedAt = Date.now();
    results[index] = { call: calls[index], result: await execute(calls[index]), elapsedMs: Date.now() - startedAt };
  };
  if (calls.some((call) => MUTATIONS.has(call.name)) || calls.length < 2) {
    for (let index = 0; index < calls.length; index++) await run(index);
  } else {
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), calls.length) }, async () => {
      while (cursor < calls.length) { const index = cursor++; await run(index); }
    }));
  }
  return results;
}

export function compactConversation<T extends { role: string; text: string }>(history: T[], maxMessages = 8) {
  const recent = history.slice(-maxMessages);
  return recent.map((message) => ({
    role: message.role,
    text: message.role === "tool" ? compactToolText(message.text) : message.text.slice(-1200),
  }));
}

function compactToolText(text: string) {
  const separator = text.indexOf(": ");
  if (separator < 0) return text.slice(0, 1200);
  const name = text.slice(0, separator);
  try {
    const value: unknown = JSON.parse(text.slice(separator + 2));
    if (!value || typeof value !== "object") return `${name}: ${String(value)}`;
    const object = value as Record<string, unknown>;
    if (Array.isArray(object.restaurants)) return `${name}: ${JSON.stringify({ restaurants: object.restaurants.slice(0, 5) })}`.slice(0, 2600);
    if (Array.isArray(object.dishes)) return `${name}: ${JSON.stringify({ restaurant: object.restaurant, dishes: object.dishes.slice(0, 8) })}`.slice(0, 2600);
    return `${name}: ${JSON.stringify(object)}`.slice(0, 1800);
  } catch { return `${name}: ${text.slice(separator + 2, separator + 1200)}`; }
}
