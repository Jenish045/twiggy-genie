import assert from "node:assert/strict";
import { test } from "node:test";
import { compactConversation, executeToolBatch } from "../src/server/genie/orchestration";

test("independent reads run concurrently but results retain Gemini call order", async () => {
  const calls = ["restaurant", "menu-a", "menu-b"].map((name) => ({ name }));
  let active = 0;
  let peak = 0;
  const results = await executeToolBatch(calls, async ({ name }) => {
    active += 1; peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, name === "restaurant" ? 24 : 8));
    active -= 1; return name;
  }, 3);
  assert.equal(peak, 3);
  assert.deepEqual(results.map((row) => row.result), ["restaurant", "menu-a", "menu-b"]);
});

test("mutation batches serialize in original order", async () => {
  const calls = [{ name: "view_cart" }, { name: "add_to_cart" }, { name: "track_order" }];
  let active = 0;
  let peak = 0;
  const order: string[] = [];
  await executeToolBatch(calls, async ({ name }) => {
    active += 1; peak = Math.max(peak, active); order.push(`start:${name}`);
    await new Promise((resolve) => setTimeout(resolve, 3)); order.push(`end:${name}`); active -= 1;
  });
  assert.equal(peak, 1);
  assert.deepEqual(order, ["start:view_cart", "end:view_cart", "start:add_to_cart", "end:add_to_cart", "start:track_order", "end:track_order"]);
});

test("context compaction keeps recent turns and bounds large tool results", () => {
  const history = Array.from({ length: 12 }, (_, index) => ({ role: index % 2 ? "tool" : "user", text: index % 2 ? `search_restaurants: ${JSON.stringify({ restaurants: Array.from({ length: 40 }, (_, n) => ({ id: n, name: `Restaurant ${n}` })) })}` : "find a restaurant" }));
  const compacted = compactConversation(history);
  assert.equal(compacted.length, 8);
  assert.ok(compacted.every((message) => message.text.length <= 2600));
  assert.equal(compacted.at(-1)?.role, "tool"); assert.match(compacted.at(-2)?.text ?? "", /find a restaurant/);
});

