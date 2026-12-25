import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { getDatabase } from "@/db";
import { cartItems, carts, dishes, groupInvitations, groupItems, groupMembers, groupOrders, restaurants } from "@/db/schema";
import { dishIsSafe, dishMatchesDiet, type Diet } from "@/lib/dietary";
import { getUserProfile } from "@/server/commerce/service";
import { getOrder, placeOrder, previewOrder } from "@/server/commerce/service";
import { isGroupExpired } from "@/lib/group-expiry";

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const newInvite = () => randomBytes(32).toString("base64url");

export async function createGroup(hostUserId: string, restaurantId: string) {
  const db = getDatabase();
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (!restaurant || !restaurant.isOpen) throw new Error("Choose an open restaurant");
  const profile = await getUserProfile(hostUserId);
  if (profile.city !== restaurant.city) throw new Error(`Choose a restaurant in your delivery city (${profile.city})`);
  const [group] = await db.insert(groupOrders).values({ hostUserId, restaurantId }).returning();
  await db.insert(groupMembers).values({ groupId: group.id, userId: hostUserId, role: "host", diet: profile.diet, allergens: profile.allergens });
  const raw = newInvite();
  await db.insert(groupInvitations).values({ groupId: group.id, tokenHash: tokenHash(raw), expiresAt: new Date(Date.now() + 24 * 60 * 60_000) });
  return { groupId: group.id, invitationToken: raw, expiresInHours: 24 };
}

function stricterDiet(a: string, b: string) { const rank: Record<string, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 }; return rank[a] >= rank[b] ? a : b; }
export async function joinGroup(userId: string, rawToken: string, session?: { diet?: "veg" | "eggetarian" | "nonveg" | "jain"; allergens?: string[] }) {
  const [invitation] = await getDatabase().select().from(groupInvitations).where(and(eq(groupInvitations.tokenHash, tokenHash(rawToken)), isNull(groupInvitations.revokedAt), gt(groupInvitations.expiresAt, new Date()))).limit(1);
  if (!invitation) throw new Error("Invitation is invalid, expired, or revoked");
  const [group] = await getDatabase().select().from(groupOrders).where(and(eq(groupOrders.id, invitation.groupId), eq(groupOrders.status, "open"))).limit(1);
  if (!group) throw new Error("This group is locked or no longer accepting members");
  const profile = await getUserProfile(userId);
  await getDatabase().insert(groupMembers).values({ groupId: group.id, userId, role: "participant", diet: stricterDiet(profile.diet, session?.diet ?? profile.diet) as typeof profile.diet, allergens: [...new Set([...(profile.allergens ?? []), ...(session?.allergens ?? [])])] }).onConflictDoNothing();
  return getGroup(userId, group.id);
}

async function requireMembership(userId: string, groupId: string) {
  const [group] = await getDatabase().select().from(groupOrders).innerJoin(groupMembers, eq(groupMembers.groupId, groupOrders.id)).where(and(eq(groupOrders.id, groupId), eq(groupMembers.userId, userId))).limit(1);
  if (!group) throw new Error("Group not found");
  return { group: group.group_orders, member: group.group_members };
}

async function groupExpiry(groupId: string) {
  const [invitation] = await getDatabase().select({ expiresAt: groupInvitations.expiresAt }).from(groupInvitations).where(eq(groupInvitations.groupId, groupId)).orderBy(desc(groupInvitations.expiresAt)).limit(1);
  return invitation?.expiresAt ?? null;
}

async function requireGroupNotExpired(group: typeof groupOrders.$inferSelect) {
  const expiresAt = await groupExpiry(group.id);
  if (isGroupExpired(group.status, expiresAt)) throw new Error("This group has expired and is read-only");
  return expiresAt;
}

export async function getGroup(userId: string, groupId: string) {
  const { group, member } = await requireMembership(userId, groupId);
  const db = getDatabase();
  const expiresAt = await groupExpiry(groupId);
  const expired = isGroupExpired(group.status, expiresAt);
  const members = await db.select({ userId: groupMembers.userId, role: groupMembers.role, joinedAt: groupMembers.joinedAt }).from(groupMembers).where(eq(groupMembers.groupId, groupId));
  const items = await db.select({ item: groupItems, dish: dishes }).from(groupItems).innerJoin(dishes, eq(groupItems.dishId, dishes.id)).where(eq(groupItems.groupId, groupId));
  const totals = new Map<string, number>();
  for (const row of items) totals.set(row.item.addedBy, (totals.get(row.item.addedBy) ?? 0) + row.item.unitPrice * row.item.quantity);
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, group.restaurantId)).limit(1);
  const labels = new Map(members.map((m, index) => [m.userId, m.userId === userId ? "You" : `Participant ${index + 1}`]));
  let order: { id: string; status: string; total: number; etaMinutes: number; statuses: Array<{ status: string; createdAt: Date }> } | null = null;
  if (member.role === "host" && group.orderId) { const placed = await getOrder(userId, group.orderId); order = { id: placed.id, status: placed.status, total: placed.total, etaMinutes: placed.etaMinutes, statuses: placed.statuses.map(({ status, createdAt }) => ({ status, createdAt })) }; }
  return { group: { id: group.id, status: group.status, effectiveStatus: expired ? "expired" : group.status, expiresAt, restaurantId: group.restaurantId, createdAt: group.createdAt, updatedAt: group.updatedAt }, restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, city: restaurant.city } : null, members: members.map((m) => ({ label: labels.get(m.userId), role: m.role, joinedAt: m.joinedAt, contribution: totals.get(m.userId) ?? 0, isYou: m.userId === userId })), items: items.map(({ item, dish }) => ({ id: item.id, dishId: dish.id, dish, quantity: item.quantity, unitPrice: item.unitPrice, mine: item.addedBy === userId, ownerLabel: labels.get(item.addedBy) })), myRole: member.role, total: items.reduce((n, row) => n + row.item.unitPrice * row.item.quantity, 0), order };
}

export async function addGroupItem(userId: string, groupId: string, dishId: string, quantity: number, explicit?: { diet?: Diet; allergens?: string[]; maxBudget?: number }) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new Error("Quantity must be between 1 and 99");
  const { group, member } = await requireMembership(userId, groupId);
  await requireGroupNotExpired(group);
  if (group.status !== "open") throw new Error("Group is not accepting cart changes");
  const [dish] = await getDatabase().select().from(dishes).where(and(eq(dishes.id, dishId), eq(dishes.restaurantId, group.restaurantId))).limit(1);
  if (!dish) throw new Error("Dish does not belong to this group's restaurant");
  const profile = await getUserProfile(userId);
  const diet = stricterDiet(stricterDiet(profile.diet, member.diet), explicit?.diet ?? profile.diet) as Diet;
  const allergens = [...new Set([...(profile.allergens ?? []), ...(member.allergens ?? []), ...(explicit?.allergens ?? [])])];
  if (!dishMatchesDiet(dish, diet) || !dishIsSafe(dish, { diet, allergens })) throw new Error("Dish does not match your saved group dietary or allergen restrictions");
  const db = getDatabase();
  const budget = explicit?.maxBudget ?? profile.defaultBudget ?? undefined;
  if (budget !== undefined) {
    const currentRows = await db.select({ quantity: groupItems.quantity, unitPrice: groupItems.unitPrice }).from(groupItems).where(and(eq(groupItems.groupId, groupId), eq(groupItems.addedBy, userId)));
    const current = currentRows.reduce((sum, row) => sum + row.quantity * row.unitPrice, 0);
    if (current + quantity * dish.price > budget) throw new Error("This group contribution would exceed your applicable budget");
  }
  const [existing] = await db.select().from(groupItems).where(and(eq(groupItems.groupId, groupId), eq(groupItems.addedBy, userId), eq(groupItems.dishId, dishId))).limit(1);
  if (existing) {
    const next = existing.quantity + quantity;
    if (next > 99) throw new Error("Quantity cannot exceed 99");
    await db.update(groupItems).set({ quantity: next, updatedAt: new Date() }).where(eq(groupItems.id, existing.id));
  } else await db.insert(groupItems).values({ groupId, addedBy: userId, dishId, quantity, unitPrice: dish.price });
  return getGroup(userId, groupId);
}

export async function changeGroupItem(userId: string, groupId: string, itemId: string, quantity: number) {
  const { group } = await requireMembership(userId, groupId);
  await requireGroupNotExpired(group);
  if (group.status !== "open") throw new Error("Group is not accepting cart changes");
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 99) throw new Error("Quantity must be between 0 and 99");
  const db = getDatabase();
  const condition = and(eq(groupItems.id, itemId), eq(groupItems.groupId, groupId), eq(groupItems.addedBy, userId));
  if (quantity === 0) await db.delete(groupItems).where(condition);
  else await db.update(groupItems).set({ quantity, updatedAt: new Date() }).where(condition);
  return getGroup(userId, groupId);
}

export async function setGroupLocked(userId: string, groupId: string, locked: boolean) {
  const { group } = await requireMembership(userId, groupId);
  await requireGroupNotExpired(group);
  if (group.hostUserId !== userId) throw new Error("Only the host can lock this group");
  if (!(["open", "locked"] as string[]).includes(group.status)) throw new Error("Group can no longer be changed");
  await getDatabase().update(groupOrders).set({ status: locked ? "locked" : "open", updatedAt: new Date() }).where(eq(groupOrders.id, groupId));
  return getGroup(userId, groupId);
}

export async function revokeGroupInvitation(userId: string, groupId: string) {
  const { group } = await requireMembership(userId, groupId);
  if (group.hostUserId !== userId) throw new Error("Only the host can revoke invitations");
  await getDatabase().update(groupInvitations).set({ revokedAt: new Date() }).where(and(eq(groupInvitations.groupId, groupId), isNull(groupInvitations.revokedAt)));
  return { revoked: true };
}

export async function listGroups(userId: string) {
  const rows = await getDatabase().select({ group: groupOrders }).from(groupMembers).innerJoin(groupOrders, eq(groupOrders.id, groupMembers.groupId)).where(eq(groupMembers.userId, userId)).orderBy(desc(groupOrders.createdAt));
  const unique = new Map(rows.map(({ group }) => [group.id, group]));
  return Promise.all([...unique.values()].map(async (group) => { const expiresAt = await groupExpiry(group.id); const expired = isGroupExpired(group.status, expiresAt); return { id: group.id, status: expired ? "expired" : group.status, storedStatus: group.status, expiresAt, restaurantId: group.restaurantId, createdAt: group.createdAt, hostedByYou: group.hostUserId === userId }; }));
}

export async function discardGroup(userId: string, groupId: string) {
  const { group } = await requireMembership(userId, groupId);
  await requireGroupNotExpired(group);
  if (group.hostUserId !== userId) throw new Error("Only the host can discard this group");
  if (group.status !== "open" || group.orderId) throw new Error("Only an open group without an order can be discarded");
  const db = getDatabase();
  const [updated] = await db.update(groupOrders).set({ status: "cancelled", updatedAt: new Date() }).where(and(eq(groupOrders.id, groupId), eq(groupOrders.hostUserId, userId), eq(groupOrders.status, "open"), isNull(groupOrders.orderId))).returning({ id: groupOrders.id });
  if (!updated) throw new Error("Group can no longer be discarded");
  await db.update(groupInvitations).set({ revokedAt: new Date() }).where(and(eq(groupInvitations.groupId, groupId), isNull(groupInvitations.revokedAt)));
  return getGroup(userId, groupId);
}

export async function previewGroupCheckout(userId: string, groupId: string) {
  const { group, member } = await requireMembership(userId, groupId);
  await requireGroupNotExpired(group);
  if (group.hostUserId !== userId || member.role !== "host") throw new Error("Only the host can prepare group checkout");
  if (group.status !== "locked") throw new Error("Lock the group before checkout");
  const db = getDatabase();
  const rows = await db.select({ item: groupItems, dish: dishes, member: groupMembers }).from(groupItems).innerJoin(dishes, eq(groupItems.dishId, dishes.id)).innerJoin(groupMembers, and(eq(groupMembers.groupId, groupItems.groupId), eq(groupMembers.userId, groupItems.addedBy))).where(eq(groupItems.groupId, groupId));
  if (!rows.length) throw new Error("Group cart is empty");
  const contribution = new Map<string, number>();
  for (const row of rows) {
    const profile = await getUserProfile(row.item.addedBy);
    const diet = stricterDiet(profile.diet, row.member.diet) as typeof profile.diet;
    const allergens = [...new Set([...(profile.allergens ?? []), ...(row.member.allergens ?? [])])];
    if (!dishMatchesDiet(row.dish, diet) || !dishIsSafe(row.dish, { diet, allergens })) throw new Error("A group item no longer meets its owner's dietary restrictions");
    contribution.set(row.item.addedBy, (contribution.get(row.item.addedBy) ?? 0) + row.item.quantity * row.item.unitPrice);
  }
  for (const [ownerId, total] of contribution) { const profile = await getUserProfile(ownerId); if (profile.defaultBudget !== null && total > profile.defaultBudget) throw new Error("A participant's group contribution exceeds their saved budget"); }
  const aggregated = new Map<string, { quantity: number; value: number }>();
  for (const row of rows) { const item = aggregated.get(row.item.dishId) ?? { quantity: 0, value: 0 }; item.quantity += row.item.quantity; item.value += row.item.quantity * row.item.unitPrice; aggregated.set(row.item.dishId, item); }
  for (const item of aggregated.values()) if (item.quantity > 99) throw new Error("A consolidated dish quantity exceeds 99");
  const [existing] = await db.select().from(carts).where(and(eq(carts.userId, userId), eq(carts.status, "active"))).limit(1);
  let alreadyPrepared = false;
  if (existing) {
    const existingItems = await db.select().from(cartItems).where(eq(cartItems.cartId, existing.id));
    if (existing.restaurantId !== group.restaurantId) throw new Error("Empty your personal cart before group checkout");
    if (existingItems.length) {
      alreadyPrepared = existingItems.length === aggregated.size && existingItems.every((item) => { const expected = aggregated.get(item.dishId); return !!expected && item.quantity === expected.quantity && item.unitPrice === Math.round(expected.value / expected.quantity); });
      if (!alreadyPrepared) throw new Error("Empty your personal cart before group checkout");
    }
  }
  const [cart] = existing ? [existing] : await db.insert(carts).values({ userId, restaurantId: group.restaurantId }).returning();
  if (!alreadyPrepared) {
    for (const [dishId, item] of aggregated) await db.insert(cartItems).values({ cartId: cart.id, dishId, quantity: item.quantity, unitPrice: Math.round(item.value / item.quantity) });
    await db.update(carts).set({ version: sql`${carts.version} + 1`, updatedAt: new Date() }).where(eq(carts.id, cart.id));
  }
  const preview = await previewOrder(userId, true);
  const members = await db.select({ userId: groupMembers.userId, joinedAt: groupMembers.joinedAt }).from(groupMembers).where(eq(groupMembers.groupId, groupId)).orderBy(asc(groupMembers.joinedAt));
  const labels = new Map(members.map((m, index) => [m.userId, m.userId === userId ? "You" : `Participant ${index + 1}`]));
  return { ...preview, groupId, contributions: [...contribution.entries()].map(([participantId, total]) => ({ participant: labels.get(participantId), total })) };
}

export async function confirmGroupCheckout(userId: string, groupId: string, confirmationId: string, approveOver2000: boolean) {
  const { group, member } = await requireMembership(userId, groupId);
  await requireGroupNotExpired(group);
  if (group.hostUserId !== userId || member.role !== "host" || group.status !== "locked" || group.orderId) throw new Error("Group is not available for checkout");
  const db = getDatabase();
  const rows = await db.select({ item: groupItems, dish: dishes, member: groupMembers }).from(groupItems).innerJoin(dishes, eq(groupItems.dishId, dishes.id)).innerJoin(groupMembers, and(eq(groupMembers.groupId, groupItems.groupId), eq(groupMembers.userId, groupItems.addedBy))).where(eq(groupItems.groupId, groupId));
  if (!rows.length) throw new Error("Group cart is empty");
  const totals = new Map<string, number>(); const expected = new Map<string, { quantity: number; value: number }>();
  for (const row of rows) {
    const profile = await getUserProfile(row.item.addedBy); const diet = stricterDiet(profile.diet, row.member.diet) as Diet;
    const allergens = [...new Set([...(profile.allergens ?? []), ...(row.member.allergens ?? [])])];
    if (!dishMatchesDiet(row.dish, diet) || !dishIsSafe(row.dish, { diet, allergens })) throw new Error("A group item no longer meets its owner's dietary restrictions");
    const amount = row.item.quantity * row.item.unitPrice; totals.set(row.item.addedBy, (totals.get(row.item.addedBy) ?? 0) + amount);
    const aggregate = expected.get(row.item.dishId) ?? { quantity: 0, value: 0 }; aggregate.quantity += row.item.quantity; aggregate.value += amount; expected.set(row.item.dishId, aggregate);
  }
  for (const [ownerId, total] of totals) { const profile = await getUserProfile(ownerId); if (profile.defaultBudget !== null && total > profile.defaultBudget) throw new Error("A participant's group contribution exceeds their saved budget"); }
  const [activeCart] = await db.select().from(carts).where(and(eq(carts.userId, userId), eq(carts.status, "active"))).limit(1);
  if (!activeCart || activeCart.restaurantId !== group.restaurantId) throw new Error("Group checkout cart is missing or changed");
  const currentCartItems = await db.select().from(cartItems).where(eq(cartItems.cartId, activeCart.id));
  if (currentCartItems.length !== expected.size || currentCartItems.some((item) => { const e = expected.get(item.dishId); return !e || e.quantity !== item.quantity || Math.round(e.value / e.quantity) !== item.unitPrice; })) throw new Error("Shared group cart changed after preview; prepare a new preview");
  const order = await placeOrder(userId, confirmationId, approveOver2000, true);
  const [updated] = await getDatabase().update(groupOrders).set({ status: "ordered", orderId: String(order.id), updatedAt: new Date() }).where(and(eq(groupOrders.id, groupId), eq(groupOrders.status, "locked"), isNull(groupOrders.orderId))).returning({ id: groupOrders.id });
  if (!updated) throw new Error("Order was placed but the group history could not be updated");
  return { order, groupId };
}
