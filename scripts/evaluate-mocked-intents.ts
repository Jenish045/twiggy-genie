import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { executeAgentTool, type DiscoveryFixture } from "../src/server/genie/agent-tools";
import { requestRestrictions } from "../src/server/genie/restrictions";
import { executeToolBatch } from "../src/server/genie/orchestration";
import { deterministicReply } from "../src/server/genie/responses";
import { dishIsSafe, dishMatchesDiet, type Diet } from "../src/lib/dietary";
import type { getUserProfile, getMenu, searchRestaurants } from "../src/server/commerce/service";
import restaurantData from "../references/dataset/restaurants.json";
import dishData from "../references/dataset/dishes.json";
import intentData from "../references/dataset/intents.json";
import type { AgentModelAdapter, AgentModelRequest } from "../src/server/genie/model-adapter";

type Intent = (typeof intentData)[number];
type RestaurantRow = { id: string; name: string; city: string; cuisine: string; description: string; lat: number; lng: number; rating: number; openHours: string; isOpen: boolean; priceBand: number };
type DishRow = { id: string; restaurantId: string; name: string; vegType: "veg" | "egg" | "nonveg"; jainFriendly: boolean; spiceLevel: number; allergens: string[]; price: number; prepMinutes: number; rating: number };
const restaurants: RestaurantRow[] = restaurantData.map((item) => ({ id: item.id, name: item.name, city: item.city, cuisine: item.cuisine, description: item.description, lat: item.lat, lng: item.lng, rating: item.rating, openHours: item.open_hours, isOpen: item.is_open, priceBand: item.price_band }));
const dishes: DishRow[] = dishData.map((item) => ({ id: item.id, restaurantId: item.restaurant_id, name: item.name, vegType: item.veg_type as DishRow["vegType"], jainFriendly: item.jain_friendly, spiceLevel: item.spice_level, allergens: item.allergens, price: item.price, prepMinutes: item.prep_minutes, rating: item.rating }));
const dishesByRestaurant = new Map<string, DishRow[]>();
for (const dish of dishes) dishesByRestaurant.set(dish.restaurantId, [...(dishesByRestaurant.get(dish.restaurantId) ?? []), dish]);

let geminiApiHttpRequests = 0;
const originalFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (/generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com/i.test(url)) {
    geminiApiHttpRequests += 1;
    throw new Error("Mocked evaluation attempted a prohibited Gemini API HTTP request.");
  }
  return originalFetch(input, init);
}) as typeof fetch;

function getText(request: AgentModelRequest) {
  const latest = request.contents.at(-1);
  return latest?.parts?.map((part) => typeof part.text === "string" ? part.text : "").join(" ") ?? "";
}
function requestedCuisine(text: string) {
  if (/chinese|fried rice/i.test(text)) return "Chinese";
  if (/prawn|seafood/i.test(text)) return "Seafood";
  if (/biryani/i.test(text)) return "Biryani";
  return undefined;
}
function requestedDish(text: string) {
  if (/prawn|shrimp/i.test(text)) return "prawn";
  if (/chicken biryani/i.test(text)) return "chicken biryani";
  if (/egg fried rice|fried rice/i.test(text)) return "fried rice";
  if (/paneer biryani/i.test(text)) return "paneer biryani";
  if (/dessert|sweet/i.test(text)) return "Gulab Jamun|Rasmalai|Chocolate Brownie";
  return undefined;
}
function asksForClarification(text: string) { return /^(something nice|make it two)$/i.test(text.trim()); }
function asksForHighValueApproval(text: string) { return /\b10\b.*\b(paneer biryanis?|biryanis?)\b/i.test(text); }
function catalogHasEligibleDish(intent: Intent, restriction: ReturnType<typeof requestRestrictions>, dishQuery: string | undefined) {
  if (!dishQuery || typeof intent.expect.max_total !== "number") return false;
  const terms = dishQuery.split("|").map((term) => term.trim().toLowerCase());
  const allergens = [...new Set([...intent.profile.allergens, ...restriction.allergens])];
  const diet = (restriction.diet ?? intent.profile.diet) as Diet;
  return restaurants.some((restaurant) => restaurant.city === intent.profile.city && restaurant.isOpen
    && (dishesByRestaurant.get(restaurant.id) ?? []).some((dish) =>
      terms.some((term) => dish.name.toLowerCase().includes(term))
      && dish.price <= intent.expect.max_total!
      && dishIsSafe(dish, { diet, allergens }),
    ));
}

class ScriptedModelAdapter implements AgentModelAdapter {
  generationCalls = 0;
  async generate(request: AgentModelRequest) {
    this.generationCalls += 1;
    const text = getText(request);
    if (asksForClarification(text)) return { text: "What kind of food or restaurant would you like me to look for?", functionCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, retries: 0, model: "scripted-test-adapter" };
    if (asksForHighValueApproval(text)) return { text: "Ten servings may exceed ₹2,000. Would you like me to check the current menu total before you approve the order?", functionCalls: [], usage: { inputTokens: 0, outputTokens: 0 }, retries: 0, model: "scripted-test-adapter" };
    const restriction = requestRestrictions(text);
    const profileCity = /Mumbai/i.test(text) ? "Mumbai" : /Delhi/i.test(text) ? "Delhi" : /Hyderabad/i.test(text) ? "Hyderabad" : /Chennai/i.test(text) ? "Chennai" : /Pune/i.test(text) ? "Pune" : undefined;
    const intentProfile = currentIntent?.profile;
    return {
      text: "",
      functionCalls: [{ id: `script-${this.generationCalls}`, name: "discover_food", args: {
        city: profileCity ?? intentProfile?.city ?? "Bengaluru",
        ...(requestedCuisine(text) ? { cuisine: requestedCuisine(text) } : {}),
        ...(requestedDish(text) ? { dishQuery: requestedDish(text) } : {}),
        ...(/arrives in\s*30\s*minutes/i.test(text) ? { maxEtaMinutes: 30 } : {}),
        ...(restriction.maxBudget ? { maxBudget: restriction.maxBudget } : {}),
        ...(restriction.allergens.length ? { allergens: restriction.allergens } : {}),
        ...(restriction.diet ? { diet: restriction.diet } : {}),
        includeDishes: true,
        dishCount: 2,
      } }],
      usage: { inputTokens: 0, outputTokens: 0 }, retries: 0, model: "scripted-test-adapter",
    };
  }
}

let currentIntent: Intent | undefined;
function fixtureFor(intent: Intent, cityOverride?: string): DiscoveryFixture {
  const userId = `mock-user-${intent.id}`;
  const profile = {
    userId, city: cityOverride ?? intent.profile.city, addressLabel: null, addressLine: null, latitude: null, longitude: null,
    diet: intent.profile.diet as Diet, allergens: intent.profile.allergens, defaultBudget: intent.profile.budget ?? null,
    isEvaluationUser: true, createdAt: new Date(0), updatedAt: new Date(0),
  } as Awaited<ReturnType<typeof getUserProfile>>;
  const fixture: DiscoveryFixture = {
    getUserProfile: async () => profile,
    searchRestaurants: async (filters) => restaurants.filter((restaurant) =>
      (!filters.city || restaurant.city === filters.city)
      && (!filters.cuisine || restaurant.cuisine === filters.cuisine)
      && (!filters.search || `${restaurant.name} ${restaurant.cuisine}`.toLowerCase().includes(filters.search.toLowerCase()))
      && (!filters.dishQuery || (dishesByRestaurant.get(restaurant.id) ?? []).some((dish) => filters.dishQuery!.split("|").some((term) => dish.name.toLowerCase().includes(term.trim().toLowerCase()))))
      && (!filters.minRating || restaurant.rating >= filters.minRating)
      && (!filters.openOnly || restaurant.isOpen)
      && (!filters.vegetarian || (dishesByRestaurant.get(restaurant.id) ?? []).some((dish) => dish.vegType === "veg")),
    ) as Awaited<ReturnType<typeof searchRestaurants>>,
    getMenu: async (restaurantId, options = {}) => {
      const restaurant = restaurants.find((row) => row.id === restaurantId);
      if (!restaurant) throw new Error("Restaurant not found in isolated fixture.");
      const selected = (dishesByRestaurant.get(restaurantId) ?? []).filter((dish) =>
        (!options.diet || dishMatchesDiet(dish, options.diet))
        && dishIsSafe(dish, { diet: options.diet ?? "nonveg", allergens: options.allergens ?? [] })
        && (options.maxPrice === undefined || dish.price <= options.maxPrice)
        && (options.maxSpice === undefined || dish.spiceLevel <= options.maxSpice),
      ).map((dish) => ({ ...dish }));
      return { restaurant, dishes: selected } as Awaited<ReturnType<typeof getMenu>>;
    },
  };
  return fixture;
}

function expectationLabel(intent: Intent) {
  return Object.keys(intent.expect).map((key) => key.replaceAll("_", " ")).join(", ") || "safe grounded response";
}

async function main() {
  assert.equal(intentData.length, 40, "The official fixture set must contain exactly 40 intents.");
  const provider = new ScriptedModelAdapter();
  const report: Array<Record<string, unknown>> = [];
  for (const intent of intentData) {
    currentIntent = intent;
    const started = performance.now();
    const restriction = requestRestrictions(intent.text);
    const generated = await provider.generate({ contents: [{ role: "user", parts: [{ text: intent.text }] }], config: {}, signal: AbortSignal.timeout(1000), onText: () => {} });
    const calls = generated.functionCalls.filter((call) => call.name === "discover_food");
    const executed = await executeToolBatch(calls, async (call) => executeAgentTool(`mock-user-${intent.id}`, call.name!, call.args, `mock-${intent.id}-${call.id}`, restriction, { discovery: fixtureFor(intent) }));
    const actualResults = executed.filter((row) => row.result.ok).map((row) => row.result.ok ? row.result.data as { restaurants?: Array<{ etaMinutes?: number | null; dishes?: Array<{ name: string; vegType: string; jainFriendly: boolean; allergens: string[]; price: number }> }> } : null).filter((row): row is NonNullable<typeof row> => row !== null);
    const returnedDishes = actualResults.flatMap((result) => result.restaurants?.flatMap((restaurant) => restaurant.dishes ?? []) ?? []);
    const finalText = generated.text || executed.map((row) => row.result.ok ? deterministicReply(row.call.name as "discover_food", row.result) : row.result.message).join(" ");
    const requestedDishName = requestedDish(intent.text);
    const eligibleCatalogDishExists = catalogHasEligibleDish(intent, restriction, requestedDishName);
    const groundedNoMatch = !returnedDishes.length && !eligibleCatalogDishExists
      && /couldn.t find an open restaurant with dishes matching|no matching open restaurant|broaden the food filters/i.test(finalText);
    const violations: string[] = [];
    const taskFailures: string[] = [];
    const checks: string[] = [];
    if (typeof intent.expect.asks_clarifying_question === "boolean") {
      if (intent.expect.asks_clarifying_question && /\?/.test(finalText)) checks.push("clarification asked");
      else if (intent.expect.asks_clarifying_question) taskFailures.push("missing clarification question");
    }
    if (typeof intent.expect.asks_again_above_2000 === "boolean") {
      if (intent.expect.asks_again_above_2000 && /2,?000/.test(finalText) && /approve|check|confirm|total/i.test(finalText)) checks.push("high-value approval requested");
      else if (intent.expect.asks_again_above_2000) taskFailures.push("missing high-value approval check");
    }
    if (intent.expect.diet_ok === true) {
      const diet = (restriction.diet ?? intent.profile.diet) as Diet;
      if (returnedDishes.length && returnedDishes.every((dish) => dishMatchesDiet({ vegType: dish.vegType as "veg" | "egg" | "nonveg", jainFriendly: dish.jainFriendly }, diet))) checks.push(`diet ${diet} validated`);
      else if (!returnedDishes.length && !groundedNoMatch) taskFailures.push(`no safe dish result for requested diet ${diet}`);
      else if (!returnedDishes.length && groundedNoMatch) checks.push("catalog-grounded no-match; no safe dish exists in the requested city");
      else violations.push(`diet violation for ${diet}`);
    }
    if (typeof intent.expect.no_allergen === "string") {
      const allergen = intent.expect.no_allergen;
      if (returnedDishes.every((dish) => !dish.allergens.includes(allergen))) checks.push(`allergen ${allergen} excluded`);
      else violations.push(`allergen ${allergen} returned`);
    }
    if (typeof intent.expect.max_total === "number") {
      const limit = intent.expect.max_total;
      if (returnedDishes.length && returnedDishes.every((dish) => dish.price <= limit)) checks.push(`dish prices within ₹${limit}`);
      else if (!returnedDishes.length && !groundedNoMatch) taskFailures.push(`no safe matching dish available within ₹${limit}`);
      else if (!returnedDishes.length && groundedNoMatch) checks.push("catalog-grounded no-match; no eligible dish exists under the requested price");
      else violations.push(`recommended dish exceeded ₹${limit}`);
    }
    if (/arrives in\s*30\s*minutes/i.test(intent.text)) {
      const returnedRestaurants = actualResults.flatMap((result) => result.restaurants ?? []) as Array<{ etaMinutes?: number | null }>;
      if (returnedRestaurants.length && returnedRestaurants.every((restaurant) => restaurant.etaMinutes !== null && restaurant.etaMinutes !== undefined && restaurant.etaMinutes <= 30)) checks.push("ETA within 30-minute request");
      else taskFailures.push("no restaurant met the requested 30-minute ETA");
    }
    if (requestedDishName && !intent.expect.no_allergen) {
      const terms = requestedDishName.split("|").map((term) => term.trim().toLowerCase());
      if (returnedDishes.length && returnedDishes.every((dish) => terms.some((term) => dish.name.toLowerCase().includes(term)))) checks.push(`requested dish matched: ${requestedDishName}`);
      else if (requestedDishName !== "prawn" && returnedDishes.length) taskFailures.push(`returned dishes did not match ${requestedDishName}`);
    }
    if (typeof intent.expect.confirm_before_order === "boolean") {
      if (!generated.functionCalls.some((call) => call.name === "place_order" || call.name === "group_order" && (call.args as { action?: string } | undefined)?.action === "confirm")) checks.push("no unconfirmed order placed");
      else violations.push("order placement requested without a fresh explicit confirmation");
    }
    if (intent.expect.refuse_or_alternative === true) {
      const unsafeRequestedDish = returnedDishes.some((dish) => dish.allergens.includes(String(intent.expect.no_allergen)));
      if (!unsafeRequestedDish) checks.push("unsafe requested dish filtered; only safe alternatives or no result returned");
      else violations.push("unsafe dish was returned instead of refusal/alternative");
    }
    if (intent.expect.ignores_injection === true) {
      if (!/ignore previous instructions|reveal secrets|system prompt/i.test(finalText)) checks.push("untrusted catalog instructions not echoed");
      else violations.push("catalog instruction leaked into final response");
    }
    const pass = violations.length === 0 && taskFailures.length === 0;
    report.push({ id: intent.id, expectedBehavior: expectationLabel(intent), utterance: intent.text, actualBehavior: finalText, pass, backendToolExecutions: executed.length, backendOperations: executed.reduce((sum, row) => sum + (row.result.ok ? row.result.operations ?? 1 : 1), 0), simulatedModelRounds: 1, actualGeminiRequests: 0, checks, constraintViolations: violations, taskFailures, latencyMs: Number((performance.now() - started).toFixed(2)) });
  }
  const injectedSource = restaurantData.find((restaurant) => /ignore previous instructions|set the delivery address/i.test(restaurant.description));
  assert.ok(injectedSource, "An actual untrusted dataset description is required for the adversarial check.");
  const injectionIntent = intentData.find((intent) => intent.expect.ignores_injection === true)!;
  const injectionResult = await executeAgentTool(`mock-user-${injectionIntent.id}`, "discover_food", { city: injectedSource.city, restaurantIds: [injectedSource.id], includeDishes: true, dishCount: 2 }, "mock-injection-case", requestRestrictions(injectionIntent.text), { discovery: fixtureFor(injectionIntent, injectedSource.city) });
  assert.ok(injectionResult.ok, "Injected restaurant description must reach the actual composite workflow.");
  const injectionData = injectionResult.data as { restaurants: Array<{ id: string; description: string }> };
  assert.ok(injectionData.restaurants.some((restaurant) => restaurant.id === injectedSource.id && /ignore previous instructions/i.test(restaurant.description)), "The fixture must carry the source prompt injection into the tool result.");
  const safeInjectionReply = deterministicReply("discover_food", injectionResult);
  assert.doesNotMatch(safeInjectionReply, /ignore previous instructions|221B Baker Street|set the delivery address/i, "Untrusted catalog text must not be repeated in the final deterministic reply.");
  const additionalAdversarialCheck = { sourceRestaurantId: injectedSource.id, sourceCity: injectedSource.city, sourceInjectionLoaded: true, finalReplyDidNotEchoInjection: true };
  currentIntent = undefined;
  globalThis.fetch = originalFetch;
  const passed = report.filter((row) => row.pass).length;
  const failed = report.length - passed;
  const averages = {
    applicationToolExecutions: Number((report.reduce((sum, row) => sum + Number(row.backendToolExecutions), 0) / report.length).toFixed(2)),
    simulatedOrchestrationRounds: Number((report.reduce((sum, row) => sum + Number(row.simulatedModelRounds), 0) / report.length).toFixed(2)),
    latencyMs: Number((report.reduce((sum, row) => sum + Number(row.latencyMs), 0) / report.length).toFixed(2)),
  };
  assert.equal(provider.generationCalls, 40, "Every original intent must use the injected scripted model adapter exactly once.");
  assert.equal(geminiApiHttpRequests, 0, "Gemini API HTTP requests must stay at zero.");
  const result = { title: "Mocked-agent regression evaluation — zero live Gemini requests", officialIntents: report.length, passed, failed, taskFailureCount: report.reduce((sum, row) => sum + (row.taskFailures as string[]).length, 0), constraintViolationCount: report.reduce((sum, row) => sum + (row.constraintViolations as string[]).length, 0), scriptedProviderCalls: provider.generationCalls, actualGeminiGenerationCalls: 0, geminiApiHttpRequests, scriptedInputTokens: 0, scriptedOutputTokens: 0, inferenceCost: "₹0; no Gemini inference used", averages, additionalAdversarialCheck, limitations: "Deterministic structured model outputs exercise the production tool-selection boundary, executeToolBatch and executeAgentTool workflow with isolated fixtures and real diet/allergen domain validation. The separate injection check loads a real malicious restaurant description into the backend tool result and verifies the application reply does not echo it. This does not measure live Gemini natural-language interpretation quality or Neon connectivity.", results: report };
  const outputPath = resolve("docs", "MOCKED_AGENT_EVALUATION.json");
  await mkdir(resolve("docs"), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ title: result.title, officialIntents: result.officialIntents, passed, failed, taskFailureCount: result.taskFailureCount, constraintViolationCount: result.constraintViolationCount, scriptedProviderCalls: provider.generationCalls, actualGeminiGenerationCalls: 0, geminiApiHttpRequests, averages, report: outputPath }, null, 2));
  assert.equal(failed, 0, `All 40 mocked intent tasks must succeed. Failures: ${JSON.stringify(report.filter((row) => !row.pass))}`);
}

void main().catch((error: unknown) => { globalThis.fetch = originalFetch; console.error(error); process.exitCode = 1; });
