import type { AgentToolName } from "@/server/genie/agent-tools";

export function deterministicReply(name: AgentToolName, result: { ok: boolean; data?: unknown; message?: string }) {
  if (!result.ok) return result.message ?? "I couldn't complete that action. Please check the details and try again.";
  const data = result.data as Record<string, unknown>;
  if (name === "discover_food") {
    const restaurants = Array.isArray(data.restaurants) ? data.restaurants as Array<{ name: string; cuisine: string; rating: number; etaMinutes?: number | null; dishes: Array<{ name: string; price: number; rating: number }> }> : [];
    if (!restaurants.length) return "I couldn't find an open restaurant with dishes matching those requirements. You can try another city or broaden the food filters.";
    return restaurants.map((restaurant) => `${restaurant.name} · ${restaurant.cuisine} · ★ ${restaurant.rating.toFixed(1)}${restaurant.etaMinutes === null || restaurant.etaMinutes === undefined ? "" : ` · ${restaurant.etaMinutes} min ETA`}${restaurant.dishes.length ? `\n${restaurant.dishes.map((dish) => `${dish.name} ₹${dish.price} · ★ ${dish.rating.toFixed(1)}`).join("\n")}` : ""}`).join("\n\n");
  }
  if (name === "weather_recommendations") {
    const rows = Array.isArray(data.recommendations) ? data.recommendations as Array<{ dishName: string; restaurantName: string; price: number; reason?: string }> : [];
    return rows.length ? `Weather-aware options for ${String(data.city)}:\n${rows.slice(0, 5).map((dish) => `${dish.dishName} at ${dish.restaurantName} · ₹${dish.price}${dish.reason ? ` · ${dish.reason}` : ""}`).join("\n")}` : `I couldn't find a suitable weather recommendation for ${String(data.city)} right now.`;
  }
  if (name === "group_order") return "Your group-order details are ready. See the verified group cards below for the latest members, items and status.";
  if (name === "search_restaurants") {
    const restaurants = Array.isArray(data.restaurants) ? data.restaurants as Array<{ name: string; cuisine: string; rating: number; isOpen: boolean }> : [];
    return restaurants.length ? `I found ${restaurants.length} open restaurant${restaurants.length === 1 ? "" : "s"}. The cards show current ratings and restaurant details.` : "I couldn't find an open restaurant matching those filters.";
  }
  if (name === "get_menu") return "Here are the verified menu options and prices. The menu cards include the dietary and allergen details.";
  if (name === "add_to_cart") return "Your cart was updated. The basket now shows the verified items and total.";
  if (name === "view_cart") return "Here is your current cart with its actual item prices, total and ETA.";
  if (name === "preview_order") return "Your order preview is ready. Review the items, total and ETA, then confirm when you want to place it.";
  if (name === "place_order") return "Your order is confirmed. The order card below has the tracking details.";
  if (name === "track_order") return "Here is the latest verified status for your order.";
  return "The order cancellation request completed. The order card below shows its latest status.";
}
