import { getMenu } from "@/server/commerce/service";
import { handleApiError } from "@/server/http";

export async function GET(request: Request, { params }: { params: Promise<{ restaurantId: string }> }) {
  try {
    const { restaurantId } = await params;
    const query = new URL(request.url).searchParams;
    const diet = query.get("diet");
    if (diet && !["veg", "eggetarian", "nonveg", "jain"].includes(diet)) return Response.json({ error: "Invalid diet" }, { status: 400 });
    const result = await getMenu(restaurantId, { diet: diet as "veg" | "eggetarian" | "nonveg" | "jain" | undefined, allergens: query.getAll("allergen"), maxPrice: query.has("maxPrice") ? Number(query.get("maxPrice")) : undefined, maxSpice: query.has("maxSpice") ? Number(query.get("maxSpice")) : undefined });
    return Response.json({ ...result, restaurant: { ...result.restaurant, open_hours: result.restaurant.openHours, is_open: result.restaurant.isOpen, price_band: result.restaurant.priceBand } });
  } catch (error) { return handleApiError(error); }
}
