import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDatabase } from "@/db";
import { toolIdempotency } from "@/db/schema";
import { addToCart, cancelOrder, changeCartItem, getMenu, getOrder, getUserProfile, previewOrder, searchRestaurants, viewCart, placeOrder } from "@/server/commerce/service";
import { dishMatchesDiet, type Diet } from "@/lib/dietary";
import { ApiError } from "@/server/errors";

const dietSchema = z.enum(["veg", "eggetarian", "nonveg", "jain"]);
const city = z.string().trim().min(2).max(80).optional();
export const toolSchemas = {
  search_restaurants: z.object({ city, cuisine: z.string().trim().min(1).max(80).optional(), search: z.string().trim().min(1).max(120).optional(), maxPrice: z.number().min(1).max(4).optional(), maxBudget: z.number().positive().max(100000).optional(), minRating: z.number().min(0).max(5).optional(), openOnly: z.boolean().optional(), vegetarian: z.boolean().optional() }),
  get_menu: z.object({ restaurantId: z.string().regex(/^R\d{3}$/), diet: dietSchema.optional(), allergens: z.array(z.string().trim().min(1).max(40)).max(30).optional(), maxPrice: z.number().positive().optional(), maxSpice: z.number().int().min(0).max(5).optional() }),
  add_to_cart: z.object({ dishId: z.string().regex(/^D\d{4}$/).optional(), itemId: z.string().uuid().optional(), quantity: z.number().int().min(0).max(99).default(1), idempotencyKey: z.string().trim().min(8).max(120).optional() }).refine((value) => Boolean(value.dishId || value.itemId), "dishId or itemId is required"),
  view_cart: z.object({}),
  preview_order: z.object({}),
  place_order: z.object({ confirmationId: z.string().uuid(), approveOver2000: z.boolean().optional().default(false), idempotencyKey: z.string().trim().min(8).max(120).optional() }),
  track_order: z.object({ orderId: z.string().uuid() }),
  cancel_order: z.object({ orderId: z.string().uuid(), idempotencyKey: z.string().trim().min(8).max(120).optional() }),
} as const;

export type GenieToolName = keyof typeof toolSchemas;
export type GenieToolInput<K extends GenieToolName> = z.infer<(typeof toolSchemas)[K]>;
export type GenieToolResult = { ok: true; data: unknown; operations?: number } | { ok: false; message: string; code: string };

function publicCart(cart: Awaited<ReturnType<typeof viewCart>>) {
  return { restaurant: cart.restaurant ? { name: cart.restaurant.name } : null, items: cart.items.map(({ item, dish }) => ({ itemId: item.id, dishId: dish.id, name: dish.name, quantity: item.quantity, unitPrice: item.unitPrice, total: item.unitPrice * item.quantity, vegType: dish.vegType, allergens: dish.allergens })), subtotal: cart.subtotal, deliveryFee: cart.deliveryFee, total: cart.total, etaMinutes: cart.etaMinutes };
}
function publicOrder(order: Awaited<ReturnType<typeof getOrder>>) {
  return { orderId: order.id, status: order.status, restaurantId: order.restaurantId, items: order.items.map((item) => ({ name: item.dishName, quantity: item.quantity, unitPrice: item.unitPrice, total: item.quantity * item.unitPrice })), subtotal: order.subtotal, deliveryFee: order.deliveryFee, total: order.total, etaMinutes: order.etaMinutes, placedAt: order.placedAt };
}

export const registeredGenieTools: ReadonlyArray<{ name: GenieToolName; title: string; description: string; inputSchema: (typeof toolSchemas)[GenieToolName] }> = [
  { name: "search_restaurants", title: "Search restaurants", description: "Find real restaurants in the user's city. Use maxBudget for a rupee budget; maxPrice is the restaurant price-band filter from 1 to 4. Returns verified names, cuisines, ratings and opening status.", inputSchema: toolSchemas.search_restaurants },
  { name: "get_menu", title: "Get restaurant menu", description: "Fetch real dishes for one restaurant. Applies the user's saved diet and allergen exclusions by default; explicit arguments can narrow the menu further.", inputSchema: toolSchemas.get_menu },
  { name: "add_to_cart", title: "Update cart", description: "Add a dish by dishId, or change/remove an existing cart line by itemId and quantity (0 removes it). Supply a stable idempotencyKey when retrying the same action. Backend dietary, allergen, restaurant and ownership checks always apply.", inputSchema: toolSchemas.add_to_cart },
  { name: "view_cart", title: "View cart", description: "Read the authenticated user's current cart, exact item prices, subtotal, delivery fee, total and ETA.", inputSchema: toolSchemas.view_cart },
  { name: "preview_order", title: "Preview order", description: "Validate and preview the current cart. Returns exact totals, ETA and a short-lived single-use confirmation ID. Does not place the order.", inputSchema: toolSchemas.preview_order },
  { name: "place_order", title: "Place confirmed order", description: "Place an order using a current preview confirmation ID. Never call until the user explicitly confirms. Set approveOver2000 true only after the user explicitly approves the additional amount.", inputSchema: toolSchemas.place_order },
  { name: "track_order", title: "Track order", description: "Read the authenticated user's order status and item details. Other users' orders are not visible.", inputSchema: toolSchemas.track_order },
  { name: "cancel_order", title: "Cancel order", description: "Cancel the authenticated user's order only while its current status permits cancellation.", inputSchema: toolSchemas.cancel_order },
];

async function executeParsedTool(userId: string, name: GenieToolName, input: unknown): Promise<GenieToolResult> {
  const definition = registeredGenieTools.find((tool) => tool.name === name);
  if (!definition) return { ok: false, code: "unknown_tool", message: "That Genie action is unavailable." };
  const parsed = definition.inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input", message: "Some details are missing or invalid. Please check the request and try again." };
  try {
    const args = parsed.data as Record<string, unknown>;
    let data: unknown;
    switch (name) {
      case "search_restaurants": {
        const profile = await getUserProfile(userId);
        if (typeof args.city === "string" && args.city !== profile.city) throw new ApiError("CITY_CHANGE_REQUIRED", 409, `Your delivery city is ${profile.city}. Change it before searching in ${args.city}.`, { selectedCity: profile.city, requestedCity: args.city });
        const budgetBand = typeof args.maxBudget === "number" ? Math.max(1, Math.min(4, Math.ceil(args.maxBudget / 250))) : undefined;
        const rows = await searchRestaurants({ city: (args.city as string | undefined) ?? profile.city, cuisine: args.cuisine as string | undefined, search: args.search as string | undefined, maxPrice: args.maxPrice as number | undefined ?? budgetBand, minRating: args.minRating as number | undefined, openOnly: args.openOnly as boolean | undefined, vegetarian: (args.vegetarian as boolean | undefined) ?? (profile.diet === "veg" || profile.diet === "jain") });
        data = { restaurants: rows.slice(0, 20).map(({ id, name, city: cityName, cuisine, rating, priceBand, isOpen, description }) => ({ id, name, city: cityName, cuisine, rating, priceBand, isOpen, description })) };
        break;
      }
      case "get_menu": {
        const profile = await getUserProfile(userId);
        const requestedDiet = args.diet as Diet | undefined;
        const exclusions = [...new Set([...profile.allergens, ...((args.allergens as string[] | undefined) ?? [])])];
        const result = await getMenu(args.restaurantId as string, { diet: profile.diet, allergens: exclusions, maxPrice: args.maxPrice as number | undefined, maxSpice: args.maxSpice as number | undefined });
        const safeDishes = requestedDiet ? result.dishes.filter((dish) => dishMatchesDiet(dish, requestedDiet)) : result.dishes;
        data = { restaurant: { id: result.restaurant.id, name: result.restaurant.name, city: result.restaurant.city, isOpen: result.restaurant.isOpen }, dishes: safeDishes.map(({ id, name, price, vegType, allergens, spiceLevel, jainFriendly, prepMinutes }) => ({ id, name, price, vegType, allergens, spiceLevel, jainFriendly, prepMinutes })) };
        break;
      }
      case "add_to_cart":
        data = publicCart(args.itemId ? await changeCartItem(userId, args.itemId as string, args.quantity as number) : await addToCart(userId, args.dishId as string, args.quantity as number));
        break;
      case "view_cart": data = publicCart(await viewCart(userId)); break;
      case "preview_order": data = await previewOrder(userId); break;
      case "place_order": data = publicOrder(await getOrder(userId, (await placeOrder(userId, args.confirmationId as string, args.approveOver2000 as boolean)).id as string)); break;
      case "track_order": data = publicOrder(await getOrder(userId, args.orderId as string)); break;
      case "cancel_order": data = publicOrder(await cancelOrder(userId, args.orderId as string)); break;
    }
    return { ok: true, data };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The action could not be completed.";
    return { ok: false, code: error instanceof ApiError ? error.code : "commerce_rejected", message };
  }
}

export async function executeIdempotentOperation(userId: string, name: string, input: unknown, operationId: string | number, work: () => Promise<GenieToolResult>): Promise<GenieToolResult> {
  const inputKey = typeof input === "object" && input !== null && "idempotencyKey" in input && typeof input.idempotencyKey === "string" ? input.idempotencyKey : undefined;
  const key = String(inputKey ?? operationId).slice(0, 120);
  const inputHash = createHash("sha256").update(`${name}:${JSON.stringify(input)}`).digest("hex");
  const db = getDatabase();
  const [existing] = await db.select().from(toolIdempotency).where(and(eq(toolIdempotency.userId, userId), eq(toolIdempotency.key, key))).limit(1);
  if (existing) {
    if (existing.toolName !== name || existing.inputHash !== inputHash) return { ok: false, code: "idempotency_conflict", message: "This action key was already used for a different request." };
    if (existing.status !== "completed" || !existing.result) return { ok: false, code: "action_in_progress", message: "That action is still being processed. Please check the cart before trying again." };
    return existing.result as unknown as GenieToolResult;
  }
  const [reserved] = await db.insert(toolIdempotency).values({ userId, key, toolName: name, inputHash }).onConflictDoNothing().returning({ id: toolIdempotency.id });
  if (!reserved) {
    const [raced] = await db.select().from(toolIdempotency).where(and(eq(toolIdempotency.userId, userId), eq(toolIdempotency.key, key))).limit(1);
    if (raced && (raced.toolName !== name || raced.inputHash !== inputHash)) return { ok: false, code: "idempotency_conflict", message: "This action key was already used for a different request." };
    if (raced?.status === "completed" && raced.result) return raced.result as unknown as GenieToolResult;
    return { ok: false, code: "action_in_progress", message: "That action is still being processed. Please check the cart before trying again." };
  }
  let result: GenieToolResult;
  try { result = await work(); }
  catch (error) { result = { ok: false, code: "operation_rejected", message: error instanceof Error ? error.message : "That action could not be completed." }; }
  await db.update(toolIdempotency).set({ status: "completed", result: result as unknown as Record<string, unknown> }).where(eq(toolIdempotency.id, reserved.id));
  return result;
}

export async function executeGenieTool(userId: string, name: GenieToolName, input: unknown, operationId?: string | number): Promise<GenieToolResult> {
  const mutation = name === "add_to_cart" || name === "place_order" || name === "cancel_order";
  if (!mutation || operationId === undefined) return executeParsedTool(userId, name, input);
  return executeIdempotentOperation(userId, name, input, operationId, () => executeParsedTool(userId, name, input));
}

export function isGenieToolName(value: string): value is GenieToolName {
  return registeredGenieTools.some((tool) => tool.name === value);
}


