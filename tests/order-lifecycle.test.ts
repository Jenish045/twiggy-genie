import assert from "node:assert/strict";
import test from "node:test";
import { simulatedOrderStatus, statusReachedAt } from "../src/server/commerce/order-lifecycle";

test("ETA simulation progresses in order and remains at delivered", () => {
  const placed = new Date("2025-01-01T12:00:00.000Z");
  const eta = 40;
  assert.equal(simulatedOrderStatus(placed, eta, new Date("2025-01-01T12:03:59.000Z")), "PLACED");
  assert.equal(simulatedOrderStatus(placed, eta, new Date("2025-01-01T12:04:00.000Z")), "ACCEPTED");
  assert.equal(simulatedOrderStatus(placed, eta, new Date("2025-01-01T12:08:00.000Z")), "PREPARING");
  assert.equal(simulatedOrderStatus(placed, eta, new Date("2025-01-01T12:22:00.000Z")), "OUT_FOR_DELIVERY");
  assert.equal(simulatedOrderStatus(placed, eta, new Date("2025-01-01T12:40:00.000Z")), "DELIVERED");
  assert.equal(simulatedOrderStatus(placed, eta, new Date("2025-01-01T13:00:00.000Z")), "DELIVERED");
});

test("ETA history timestamps are deterministic and ordered", () => {
  const placed = new Date("2025-01-01T12:00:00.000Z");
  const accepted = statusReachedAt(placed, 20, "ACCEPTED");
  const preparing = statusReachedAt(placed, 20, "PREPARING");
  const delivered = statusReachedAt(placed, 20, "DELIVERED");
  assert.equal(accepted.toISOString(), "2025-01-01T12:02:00.000Z");
  assert.ok(accepted < preparing && preparing < delivered);
});
