import "server-only";
import { z } from "zod";
import { supportedCities } from "@/lib/restaurant-catalog";
import { ApiError } from "@/server/errors";
import { CITY_COORDINATES, estimateEtaMinutes } from "@/server/delivery/eta";
import { dishIsSafe, dishMatchesDiet, type Diet } from "@/lib/dietary";
import { getDish, getMenu, getUserProfile, searchRestaurants, viewCart } from "@/server/commerce/service";
import { createGroup, joinGroup, getGroup, addGroupItem, changeGroupItem, setGroupLocked, revokeGroupInvitation, listGroups, previewGroupCheckout, confirmGroupCheckout } from "@/server/groups/service";
import { weatherRecommendations } from "@/server/weather/recommendations";
import { executeGenieTool, executeIdempotentOperation, isGenieToolName, type GenieToolName, type GenieToolResult } from "@/server/mcp/tools";

const diet = z.enum(["veg", "eggetarian", "nonveg", "jain"]);
const city = z.enum(supportedCities);
const discoverSchema = z.object({
  city: city.optional(), cuisine: z.string().trim().min(1).max(80).optional(), search: z.string().trim().min(1).max(120).optional(),
  maxBudget: z.number().int().positive().max(100000).optional(), maxEtaMinutes: z.number().int().min(1).max(240).optional(), dishQuery: z.string().trim().min(1).max(100).optional(), minRating: z.number().min(0).max(5).optional(), diet: diet.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(), includeDishes: z.boolean().default(true), dishCount: z.number().int().min(1).max(4).default(2), restaurantIds: z.array(z.string().regex(/^R\d{3}$/)).max(3).optional(),
}).strict();
const weatherSchema = z.object({ city: city.optional(), maxBudget: z.number().int().positive().max(100000).optional(), allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional() }).strict();
const groupSchema = z.object({
  action: z.enum(["list", "get", "create", "join", "add", "change", "lock", "revoke", "preview", "confirm"]),
  groupId: z.string().uuid().optional(), restaurantId: z.string().regex(/^R\d{3}$/).optional(), invitationToken: z.string().min(40).max(80).optional(),
  dishId: z.string().regex(/^D\d{4}$/).optional(), itemId: z.string().uuid().optional(), quantity: z.number().int().min(0).max(99).optional(), locked: z.boolean().optional(),
  confirmationId: z.string().uuid().optional(), approveOver2000: z.boolean().optional().default(false),
}).strict();

export const agentToolDefinitions = [
  { name: "discover_food", description: "One-call food discovery workflow. Use when the user wants restaurant recommendations, best dishes, safe menu choices, budget-aware suggestions, or restaurant/menu comparisons. The application searches real restaurants, opens up to three relevant menus, enforces saved and explicit restrictions, and returns actual prices and ETA. Use search only when the user names a restaurant or cuisine; never put cravings, moods, dishes, dietary needs, allergens, or spice words in search. Use dishQuery only when the user names a specific dish. Use maxBudget in rupees and maxEtaMinutes only when the user explicitly gives a time limit; never infer a budget. Set includeDishes when the user asks what to eat or wants dish recommendations. Pass restaurantIds for a follow-up comparison.", inputSchema: discoverSchema },
  { name: "weather_recommendations", description: "Get live weather and safe real-menu recommendations for a supported city. Use when the user asks what to eat for today's weather, rain, heat, or forecast. Saved and explicit allergens and diet are enforced by the application; maxBudget is in rupees.", inputSchema: weatherSchema },
  { name: "group_order", description: "Manage an authenticated shared group order: list/get, create, join by invitation, add/change a participant's dish, lock, revoke invitations, preview, or confirm checkout. Use only the existing group ID or invitation token the user supplied or saw earlier. Every participant's diet, allergens and budget are checked by the backend. Confirm only after the user clearly approves the preview.", inputSchema: groupSchema },
] as const;

export type AgentToolName = GenieToolName | (typeof agentToolDefinitions)[number]["name"];
export type RequestRestrictions = { allergens: string[]; diet?: Diet; maxBudget?: number };

const dietRank: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };
function stricterDiet(saved: Diet, requested?: Diet): Diet { return requested && dietRank[requested] > dietRank[saved] ? requested : saved; }
function errorResult(error: unknown): GenieToolResult { return { ok: false, code: error instanceof ApiError ? error.code : "agent_workflow_rejected", message: error instanceof Error ? error.message : "That request could not be completed." }; }
function required<T>(value: T | undefined, name: string): T { if (value === undefined) throw new Error(`Missing ${name} for this group action`); return value; }

export type DiscoveryFixture = {
  getUserProfile: typeof getUserProfile;
  searchRestaurants: typeof searchRestaurants;
  getMenu: typeof getMenu;
};

async function discoverFood(userId: string, input: z.infer<typeof discoverSchema>, restrictions: RequestRestrictions, fixture?: DiscoveryFixture) {
  const readProfile = fixture?.getUserProfile ?? getUserProfile;
  const search = fixture?.searchRestaurants ?? searchRestaurants;
  const menuForRestaurant = fixture?.getMenu ?? getMenu;
  const profile = await readProfile(userId);
  if (input.city && input.city !== profile.city) throw new ApiError("CITY_CHANGE_REQUIRED", 409, `Your delivery city is ${profile.city}. Change it before searching for orderable picks in ${input.city}.`, { selectedCity: profile.city, requestedCity: input.city });
  const effectiveDiet = stricterDiet(profile.diet, restrictions.diet ?? input.diet);
  const allergens = [...new Set([...profile.allergens, ...input.allergens ?? [], ...restrictions.allergens])];
  const budget = input.maxBudget ?? restrictions.maxBudget ?? profile.defaultBudget ?? undefined;
  const searchFilters = { city: input.city ?? profile.city, cuisine: input.cuisine, search: input.search, dishQuery: input.dishQuery, minRating: input.minRating, openOnly: true, vegetarian: effectiveDiet === "veg" || effectiveDiet === "jain" };
  const found = await search(searchFilters);
  const selected = input.restaurantIds?.length ? found.filter((restaurant) => input.restaurantIds!.includes(restaurant.id)) : found.slice(0, input.includeDishes ? 3 : 8);
  const delivery = profile.latitude !== null && profile.longitude !== null ? { latitude: profile.latitude, longitude: profile.longitude } : CITY_COORDINATES[input.city ?? profile.city];
  const restaurants = await Promise.all(selected.map(async (restaurant) => {
    const menu = input.includeDishes ? await menuForRestaurant(restaurant.id, { diet: effectiveDiet, allergens, maxPrice: budget }) : undefined;
    const dishTerms = input.dishQuery?.split("|").map((term) => term.trim().toLowerCase()).filter(Boolean) ?? [];
    const dishes = menu?.dishes.filter((dish) => dishMatchesDiet(dish, effectiveDiet) && (!dishTerms.length || dishTerms.some((term) => dish.name.toLowerCase().includes(term)))).sort((a, b) => b.rating - a.rating || a.price - b.price).slice(0, input.dishCount).map(({ id, name, price, rating, vegType, allergens: itemAllergens, spiceLevel, jainFriendly, prepMinutes }) => ({ id, name, price, rating, vegType, allergens: itemAllergens, spiceLevel, jainFriendly, prepMinutes })) ?? [];
    const etaMinutes = delivery ? estimateEtaMinutes(dishes.length ? Math.min(...dishes.map((dish) => dish.prepMinutes)) : 0, restaurant, delivery) : null;
    return { id: restaurant.id, name: restaurant.name, city: restaurant.city, cuisine: restaurant.cuisine, rating: restaurant.rating, priceBand: restaurant.priceBand, isOpen: restaurant.isOpen, description: restaurant.description, etaMinutes, dishes };
  })).then((rows) => input.includeDishes ? rows.filter((restaurant) => restaurant.dishes.length > 0 && (input.maxEtaMinutes === undefined || (restaurant.etaMinutes !== null && restaurant.etaMinutes <= input.maxEtaMinutes))) : rows);
  return { city: input.city ?? profile.city, maxBudget: budget ?? null, restaurants };
}

async function groupAction(userId: string, input: z.infer<typeof groupSchema>, restrictions: RequestRestrictions) {
  switch (input.action) {
    case "list": return listGroups(userId);
    case "get": return getGroup(userId, required(input.groupId, "groupId"));
    case "create": return createGroup(userId, required(input.restaurantId, "restaurantId"));
    case "join": return joinGroup(userId, required(input.invitationToken, "invitationToken"));
    case "add": return addGroupItem(userId, required(input.groupId, "groupId"), required(input.dishId, "dishId"), required(input.quantity, "quantity"), { diet: restrictions.diet, allergens: restrictions.allergens, maxBudget: restrictions.maxBudget });
    case "change": return changeGroupItem(userId, required(input.groupId, "groupId"), required(input.itemId, "itemId"), required(input.quantity, "quantity"));
    case "lock": return setGroupLocked(userId, required(input.groupId, "groupId"), required(input.locked, "locked"));
    case "revoke": return revokeGroupInvitation(userId, required(input.groupId, "groupId"));
    case "preview": return previewGroupCheckout(userId, required(input.groupId, "groupId"));
    case "confirm": return confirmGroupCheckout(userId, required(input.groupId, "groupId"), required(input.confirmationId, "confirmationId"), input.approveOver2000 ?? false);
  }
}

export async function executeAgentTool(userId: string, name: string, rawInput: unknown, operationId: string, restrictions: RequestRestrictions, fixture?: { discovery?: DiscoveryFixture }): Promise<GenieToolResult> {
  if (isGenieToolName(name)) {
    const profile = ["search_restaurants", "get_menu", "add_to_cart"].includes(name) ? await getUserProfile(userId) : undefined;
    const effectiveDiet = profile ? stricterDiet(profile.diet, restrictions.diet) : undefined;
    if (name === "search_restaurants" && rawInput && typeof rawInput === "object") {
      const args = rawInput as { maxBudget?: number };
      const budget = restrictions.maxBudget ?? profile?.defaultBudget ?? undefined;
      if (budget !== undefined && args.maxBudget === undefined) rawInput = { ...args, maxBudget: budget };
    }
    if (name === "get_menu") {
      const args = rawInput as { allergens?: string[]; diet?: Diet };
      rawInput = { ...args, allergens: [...new Set([...(args.allergens ?? []), ...restrictions.allergens])], ...(effectiveDiet ? { diet: effectiveDiet } : {}) };
    }
    if (name === "add_to_cart" && profile) {
      const args = rawInput as { dishId?: string; itemId?: string; quantity?: number };
      const cart = await viewCart(userId);
      const budget = restrictions.maxBudget ?? profile.defaultBudget ?? undefined;
      let nextTotal = cart.total;
      if (args.dishId) {
        const { dish } = await getDish(args.dishId);
        const diet = stricterDiet(profile.diet, restrictions.diet);
        if (!dishMatchesDiet(dish, diet) || !dishIsSafe(dish, { diet, allergens: [...new Set([...profile.allergens, ...restrictions.allergens])] })) throw new Error("That dish conflicts with your diet or allergy restrictions.");
        nextTotal += dish.price * (args.quantity ?? 1);
      } else if (args.itemId) {
        const line = cart.items.find(({ item }) => item.id === args.itemId);
        if (line && (args.quantity ?? 0) > 0) {
          const diet = stricterDiet(profile.diet, restrictions.diet);
          if (!dishMatchesDiet(line.dish, diet) || !dishIsSafe(line.dish, { diet, allergens: [...new Set([...profile.allergens, ...restrictions.allergens])] })) throw new Error("That dish conflicts with your diet or allergy restrictions.");
          nextTotal += line.item.unitPrice * ((args.quantity ?? 0) - line.item.quantity);
        }
      }
      if (budget !== undefined && nextTotal > budget) throw new Error("That cart change would exceed the applicable budget.");
    }
    return executeGenieTool(userId, name, rawInput, operationId);
  }
  const definition = agentToolDefinitions.find((tool) => tool.name === name);
  if (!definition) return { ok: false, code: "unknown_tool", message: "That Genie action is unavailable." };
  const normalizedInput = rawInput && typeof rawInput === "object" && !Array.isArray(rawInput)
    ? Object.fromEntries(Object.entries(rawInput).filter(([, value]) => value !== null))
    : rawInput;
  const parsed = definition.inputSchema.safeParse(normalizedInput);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => `${issue.path.join(".") || "input"} (${issue.code})`).join(", ");
    return { ok: false, code: "invalid_input", message: `Some details are missing or invalid. Review these fields and try again: ${fields}.` };
  }
  try {
    if (name === "discover_food") {
      const input = parsed.data as z.infer<typeof discoverSchema>; const data = await discoverFood(userId, input, restrictions, fixture?.discovery);
      return { ok: true, data, operations: 1 + (input.includeDishes ? data.restaurants.length : 0) };
    }
    if (name === "weather_recommendations") {
      const input = parsed.data as z.infer<typeof weatherSchema>; const profile = await getUserProfile(userId);
      if (input.city && input.city !== profile.city) throw new ApiError("CITY_CHANGE_REQUIRED", 409, `Your delivery city is ${profile.city}. Change it before requesting weather picks for ${input.city}.`, { selectedCity: profile.city, requestedCity: input.city });
      return { ok: true, data: await weatherRecommendations(userId, input.maxBudget ?? restrictions.maxBudget ?? profile.defaultBudget ?? undefined, [...new Set([...input.allergens ?? [], ...restrictions.allergens])], input.city ?? profile.city), operations: 2 };
    }
    const input = parsed.data as z.infer<typeof groupSchema>;
    const mutating = ["create", "join", "add", "change", "lock", "revoke", "preview", "confirm"].includes(input.action);
    const execute = async () => ({ ok: true as const, data: await groupAction(userId, input, restrictions) });
    return mutating ? executeIdempotentOperation(userId, "group_order", input, operationId, execute) : execute();
  } catch (error) { return errorResult(error); }
}

export function isAgentToolName(name: string): name is AgentToolName { return isGenieToolName(name) || agentToolDefinitions.some((tool) => tool.name === name); }
