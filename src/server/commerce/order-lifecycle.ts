export const orderLifecycle = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderLifecycleStatus = (typeof orderLifecycle)[number];

const thresholds = [0, 0.1, 0.2, 0.55, 1] as const;

export function simulatedOrderStatus(placedAt: Date, etaMinutes: number, now = new Date()): OrderLifecycleStatus {
  const elapsed = Math.max(0, now.getTime() - placedAt.getTime());
  const eta = Math.max(1, etaMinutes) * 60_000;
  const fraction = elapsed / eta;
  if (fraction >= thresholds[4]) return "DELIVERED";
  if (fraction >= thresholds[3]) return "OUT_FOR_DELIVERY";
  if (fraction >= thresholds[2]) return "PREPARING";
  if (fraction >= thresholds[1]) return "ACCEPTED";
  return "PLACED";
}

export function statusReachedAt(placedAt: Date, etaMinutes: number, status: OrderLifecycleStatus) {
  const index = orderLifecycle.indexOf(status);
  return new Date(placedAt.getTime() + Math.max(1, etaMinutes) * 60_000 * thresholds[index]);
}
