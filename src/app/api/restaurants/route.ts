import { connection } from "next/server";
import { searchRestaurants } from "@/server/commerce/service";
import { handleApiError } from "@/server/http";
import { dishes } from "@/db/schema";
import { inArray, min, max } from "drizzle-orm";
import { getDatabase } from "@/db";

export async function GET(request: Request) {
  await connection();
  try {
    const params = new URL(request.url).searchParams;
    const results = await searchRestaurants({ city: params.get("city") ?? undefined, cuisine: params.get("cuisine") ?? undefined, search: params.get("q") ?? undefined, minRating: params.has("minRating") ? Number(params.get("minRating")) : undefined, openOnly: params.get("open") === "true", vegetarian: params.get("vegetarian") === "true" });
    const ranges = results.length ? await getDatabase().select({ restaurantId: dishes.restaurantId, minPrice: min(dishes.price), maxPrice: max(dishes.price) }).from(dishes).where(inArray(dishes.restaurantId, results.map((restaurant) => restaurant.id))).groupBy(dishes.restaurantId) : [];
    const byId = new Map(ranges.map((range) => [range.restaurantId, range]));
    let restaurantsWithPrices = results.map((restaurant) => ({ ...restaurant, open_hours: restaurant.openHours, is_open: restaurant.isOpen, price_band: restaurant.priceBand, minPrice: byId.get(restaurant.id)?.minPrice ?? null, maxPrice: byId.get(restaurant.id)?.maxPrice ?? null }));
    if (params.has("maxPrice")) { const maxPrice = Number(params.get("maxPrice")); if (!Number.isInteger(maxPrice) || maxPrice < 0) return Response.json({ error: "Invalid maxPrice" }, { status: 400 }); restaurantsWithPrices = restaurantsWithPrices.filter((restaurant) => restaurant.minPrice !== null && restaurant.minPrice <= maxPrice); }
    return Response.json({ restaurants: restaurantsWithPrices });
  } catch (error) { return handleApiError(error); }
}
