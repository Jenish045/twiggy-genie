import assert from "node:assert/strict";
import { neon } from "@neondatabase/serverless";
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());
const base = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required for group-order regression tests");
const database = neon(connectionString); const userIds = new Set<string>(); const groupIds = new Set<string>();
type GroupPayload = { profile: { userId: string }; groupId: string; invitationToken: string; items: Array<{ id: string; mine: boolean; quantity: number; ownerLabel?: string; item?: { id: string } }>; group: { status: string; effectiveStatus?: string }; order: { status: string }; contributions: unknown[]; confirmationId: string; [key: string]: unknown };
async function request(path: string, token: string, method = "GET", body?: unknown) {
  const response = await fetch(`${base}${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(12_000) });
  return { status: response.status, data: await response.json() as GroupPayload };
}
async function user(diet: "veg" | "nonveg" | "eggetarian" = "veg", allergens: string[] = []) {
  const created = await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ diet, allergens, city: "Bengaluru", budget: 5000 }), signal: AbortSignal.timeout(12_000) });
  assert.equal(created.status, 201); const { token } = await created.json() as { token: string };
  const profile = await request("/api/profile", token); userIds.add(profile.data.profile.userId); return { token, id: profile.data.profile.userId };
}
async function action(token: string, groupId: string, body: unknown) { return request(`/api/groups/${groupId}`, token, "POST", body); }
async function main() {
  const tests: string[] = [];
  try {
    const host = await user(); const p1 = await user("nonveg", ["peanut"]); const p2 = await user("eggetarian");
    const created = await request("/api/groups", host.token, "POST", { restaurantId: "R001" }); assert.equal(created.status, 201); const groupId = created.data.groupId as string; const invite = created.data.invitationToken as string; groupIds.add(groupId); assert.ok(invite.length >= 40);
    const invalidInvite = await request("/api/groups/join", p1.token, "POST", { invitationToken: "x".repeat(48) }); assert.equal(invalidInvite.status, 409); tests.push("host creation and invalid invitation");
    assert.equal((await request("/api/groups/join", p1.token, "POST", { invitationToken: invite, diet: "veg" })).status, 200);
    assert.equal((await request("/api/groups/join", p2.token, "POST", { invitationToken: invite, diet: "veg" })).status, 200); tests.push("authenticated multi-user join and saved/session restriction union");
    const p1Add = await action(p1.token, groupId, { action: "add", dishId: "D0001", quantity: 1 }); assert.equal(p1Add.status, 200);
    const p1Mine = p1Add.data.items.find((row) => row.mine); assert.ok(p1Mine); const p1Item = p1Mine.id;
    assert.equal((await action(p1.token, groupId, { action: "change", itemId: p1Item, quantity: 2 })).status, 200);
    assert.equal((await action(p2.token, groupId, { action: "add", dishId: "D0001", quantity: 1 })).status, 200);
    const p2Data = await request(`/api/groups/${groupId}`, p2.token); assert.equal(p2Data.data.items.length, 2);
    const p2Mine = p2Data.data.items.find((row) => row.mine); assert.ok(p2Mine); assert.equal(p2Mine.quantity, 1); tests.push("participant-owned edits and shared-cart visibility");
    const before = await request(`/api/groups/${groupId}`, host.token); const victim = before.data.items.find((row) => row.ownerLabel === "Participant 2");
    assert.ok(victim); await action(host.token, groupId, { action: "change", itemId: victim.id, quantity: 0 });
    assert.ok((await request(`/api/groups/${groupId}`, host.token)).data.items.some((row: { id: string }) => row.id === victim.id)); tests.push("cross-participant contribution tampering rejected");
    assert.equal((await action(p1.token, groupId, { action: "add", dishId: "D0010", quantity: 1 })).status, 409);
    assert.equal((await action(p1.token, groupId, { action: "add", dishId: "D0002", quantity: 1 })).status, 409); tests.push("individual peanut and dietary checks");
    assert.equal((await action(p1.token, groupId, { action: "lock", locked: true })).status, 403);
    assert.equal((await action(host.token, groupId, { action: "lock", locked: true })).status, 200);
    assert.equal((await action(p2.token, groupId, { action: "add", dishId: "D0001", quantity: 1 })).status, 409); tests.push("host-only lock and locked-cart immutability");
    const preview = await action(host.token, groupId, { action: "preview" }); assert.equal(preview.status, 200); assert.equal(preview.data.contributions.length, 2);
    const orderResponse = await action(host.token, groupId, { action: "confirm", confirmationId: preview.data.confirmationId, approveOver2000: false }); assert.equal(orderResponse.status, 200);
    const ordered = await request(`/api/groups/${groupId}`, host.token); assert.equal(ordered.data.group.status, "ordered"); assert.equal(ordered.data.order.status, "PLACED");
    assert.equal((await action(host.token, groupId, { action: "confirm", confirmationId: preview.data.confirmationId, approveOver2000: false })).status, 409); tests.push("host preview, existing commerce placement, tracking and duplicate protection");
    assert.equal((await action(p2.token, groupId, { action: "discard" })).status, 403);
    assert.equal((await action(host.token, groupId, { action: "discard" })).status, 409); tests.push("participants cannot discard and ordered groups are retained");
    const revoked = await action(host.token, groupId, { action: "revoke-invite" }); assert.equal(revoked.status, 200);
    assert.equal((await request("/api/groups/join", p2.token, "POST", { invitationToken: invite })).status, 409); tests.push("invitation revocation");

    const second = await request("/api/groups", host.token, "POST", { restaurantId: "R001" }); const secondId = second.data.groupId as string; groupIds.add(secondId);
    await database`update group_invitations set expires_at = now() - interval '1 minute' where group_id = ${secondId}`;
    assert.equal((await request("/api/groups/join", p2.token, "POST", { invitationToken: second.data.invitationToken })).status, 409); tests.push("expired invitation rejection");
    const expiredDetail = await request(`/api/groups/${secondId}`, host.token);
    assert.equal(expiredDetail.data.group.status, "open"); assert.equal(expiredDetail.data.group.effectiveStatus, "expired");
    assert.equal((await action(host.token, secondId, { action: "add", dishId: "D0001", quantity: 1 })).status, 409);
    assert.equal((await action(host.token, secondId, { action: "lock", locked: true })).status, 409);
    assert.equal((await action(host.token, secondId, { action: "discard" })).status, 409);
    assert.equal((await action(host.token, secondId, { action: "preview" })).status, 409); tests.push("expired group history is visible and all lifecycle mutations are blocked");

    const third = await request("/api/groups", host.token, "POST", { restaurantId: "R001" }); const thirdId = third.data.groupId as string; groupIds.add(thirdId);
    assert.equal((await action(host.token, thirdId, { action: "add", dishId: "D0001", quantity: 1 })).status, 200);
    assert.equal((await action(host.token, thirdId, { action: "lock", locked: true })).status, 200);
    const expiring = await action(host.token, thirdId, { action: "preview" });
    await database`update confirmations set expires_at = now() - interval '1 minute' where id = ${expiring.data.confirmationId}`;
    assert.equal((await action(host.token, thirdId, { action: "confirm", confirmationId: expiring.data.confirmationId, approveOver2000: false })).status, 409);
    const stale = await action(host.token, thirdId, { action: "preview" });
    const ownCart = await request("/api/cart", host.token); const ownCartItem = ownCart.data.items[0]?.item; assert.ok(ownCartItem); const ownItem = ownCartItem.id;
    await request(`/api/cart/items/${ownItem}`, host.token, "PATCH", { quantity: 2 });
    assert.equal((await action(host.token, thirdId, { action: "confirm", confirmationId: stale.data.confirmationId, approveOver2000: false })).status, 409); tests.push("expired confirmations and cart-version invalidation");
    console.log(JSON.stringify({ groupScenarios: tests.length, passed: tests, failed: 0 }));
  } finally {
    for (const id of groupIds) await database`delete from group_orders where id = ${id}`;
    for (const id of userIds) { await database`delete from orders where user_id = ${id}`; await database`delete from carts where user_id = ${id}`; await database`delete from api_tokens where user_id = ${id}`; await database`delete from user_profiles where user_id = ${id}`; await database`delete from "user" where id = ${id}`; }
  }
}
void main().catch((error: unknown) => { console.error("Group regression failed:", error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
