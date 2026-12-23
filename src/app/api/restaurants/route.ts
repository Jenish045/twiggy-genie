import { connection } from "next/server";
import { searchRestaurants } from "@/server/commerce/service";
import { handleApiError } from "@/server/http";

export async function GET(request: Request) {
  await connection();
  try {
    const params = new URL(request.url).searchParams;
    const results = await searchRestaurants({ city: params.get("city") ?? undefined, cuisine: params.get("cuisine") ?? undefined, search: params.get("q") ?? undefined, maxPrice: params.has("maxPrice") ? Number(params.get("maxPrice")) : undefined, minRating: params.has("minRating") ? Number(params.get("minRating")) : undefined, openOnly: params.get("open") === "true", vegetarian: params.get("vegetarian") === "true" });
    return Response.json({ restaurants: results });
  } catch (error) { return handleApiError(error); }
}
