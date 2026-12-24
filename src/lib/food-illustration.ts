import dishes from "../../references/dataset/dishes.json";
import restaurantData from "../../references/dataset/restaurants.json";
import { type Restaurant } from "@/lib/restaurant-catalog";

type DishRecord = (typeof dishes)[number];
const restaurantPalette: Record<string, [string, string, string]> = {
  "South Indian": ["#f2cf9b", "#de784f", "#477d65"],
  "North Indian": ["#f3d8b5", "#b9533d", "#6b7e50"],
  Chinese: ["#f5d2a6", "#cb4d35", "#487454"],
  "Street Food": ["#f4d69d", "#db733c", "#57804c"],
  Healthy: ["#e4ebc9", "#729457", "#d18a43"],
  Seafood: ["#d7e9e4", "#e17b56", "#477c84"],
  Biryani: ["#efcf9d", "#bb7040", "#4f764a"],
  Desserts: ["#f4dce1", "#c2677b", "#6f8b60"],
};

function hash(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return result >>> 0;
}

function svgData(svg: string) {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function plateIllustration(key: string, title: string, colors: [string, string, string], kind: "restaurant" | "dish", cuisine = "") {
  const seed = hash(key);
  const base = seed % 360;
  const background = `hsl(${base} 34% 93%)`;
  const ingredient = `hsl(${(base + 18 + seed % 75) % 360} 61% 54%)`;
  const green = `hsl(${(base + 120) % 360} 32% 38%)`;
  const garnish = `hsl(${(base + 180) % 360} 62% 68%)`;
  const positions = Array.from({ length: 8 }, (_, index) => {
    const x = 128 + ((seed >>> (index % 16)) + index * 37) % 122;
    const y = 111 + ((seed >>> ((index + 5) % 18)) + index * 23) % 122;
    const radius = 7 + ((seed >>> (index + 2)) % 9);
    const fill = index % 3 === 0 ? colors[2] : index % 2 === 0 ? garnish : ingredient;
    return `<ellipse cx="${x}" cy="${y}" rx="${radius + 5}" ry="${Math.max(5, radius - 1)}" fill="${fill}" transform="rotate(${(seed + index * 19) % 55 - 27} ${x} ${y})"/>`;
  }).join("");
  const foodName = `${title} ${cuisine}`.toLowerCase();
  const motifs = /dessert|sweet|gulab|rasmalai|brownie|kulfi|kheer|cake|pudding|laddu/.test(foodName)
    ? `<circle cx="175" cy="172" r="25" fill="${ingredient}"/><circle cx="225" cy="152" r="22" fill="${garnish}"/><circle cx="247" cy="199" r="23" fill="${colors[1]}"/><path d="M157 208c28 15 65 16 98 2" fill="none" stroke="${colors[2]}" stroke-width="7" stroke-linecap="round"/>`
    : /chinese|noodle|hakka|fried rice|manchurian|dumpling|schezwan|momo/.test(foodName)
      ? `<path d="M145 165c22 40 89-25 130 18m-128 2c29 39 87-21 123 20m-111-60c12 33 82-21 108 10" fill="none" stroke="${ingredient}" stroke-width="10" stroke-linecap="round"/><circle cx="166" cy="211" r="13" fill="${colors[2]}"/><circle cx="216" cy="181" r="12" fill="${garnish}"/>`
      : /biryani|pulao|rice|khichdi/.test(foodName)
        ? `<path d="M147 195c9-42 40-65 75-64 36 0 65 24 72 64-24 30-121 31-147 0Z" fill="${ingredient}"/><path d="M162 184c23-23 73-30 110-6m-99 28c24-18 66-23 88-11" fill="none" stroke="${colors[0]}" stroke-width="5" stroke-linecap="round"/><circle cx="181" cy="166" r="7" fill="${colors[2]}"/><circle cx="225" cy="159" r="6" fill="${garnish}"/>`
        : /dosa|idli|vada|upma|uttapam|south indian/.test(foodName)
          ? `<path d="M146 188c14-51 100-71 132-25 21 30-22 65-84 63-39-1-57-15-48-38Z" fill="${ingredient}"/><path d="M163 182c22-21 64-33 93-16" fill="none" stroke="${colors[0]}" stroke-width="8" stroke-linecap="round"/><circle cx="158" cy="220" r="13" fill="${colors[2]}"/><circle cx="267" cy="219" r="12" fill="${garnish}"/>`
          : /chaat|pani puri|samosa|street food|bhel|kachori/.test(foodName)
            ? `<circle cx="168" cy="170" r="20" fill="${ingredient}"/><circle cx="213" cy="153" r="19" fill="${garnish}"/><circle cx="250" cy="174" r="21" fill="${colors[1]}"/><circle cx="184" cy="211" r="18" fill="${colors[2]}"/><circle cx="230" cy="207" r="21" fill="${ingredient}"/><circle cx="166" cy="164" r="5" fill="#fffaf1"/>`
            : /seafood|fish|prawn|shrimp|crab/.test(foodName)
              ? `<path d="M145 177c31-42 82-37 111 0-29 38-80 43-111 0Zm111 0 39-28v56l-39-28Z" fill="${ingredient}"/><circle cx="177" cy="171" r="5" fill="#292721"/><path d="M153 215c29-13 64-13 91 0" fill="none" stroke="${colors[2]}" stroke-width="8" stroke-linecap="round"/><path d="m174 160 13 17-13 17" fill="none" stroke="${colors[0]}" stroke-width="5"/>`
              : kind === "restaurant"
                ? `<path d="M127 184c23-63 105-75 150-14 18 25 16 62-8 86-28 28-105 32-142-8-18-20-14-42 0-64Z" fill="${colors[1]}"/><path d="M144 197c27-44 83-50 119-12" fill="none" stroke="${colors[0]}" stroke-width="12" stroke-linecap="round"/><circle cx="204" cy="207" r="17" fill="${colors[2]}"/>`
                : positions;
  const label = title.replace(/[&<>"']/g, "").slice(0, 42);
  return svgData(`<svg xmlns="http://www.w3.org/2000/svg" width="440" height="300" viewBox="0 0 440 300" role="img"><metadata>${key}</metadata><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="${background}"/><stop offset="1" stop-color="${colors[0]}"/></linearGradient><filter id="s"><feDropShadow dx="0" dy="8" stdDeviation="8" flood-opacity=".13"/></filter></defs><rect width="440" height="300" fill="url(#bg)"/><circle cx="360" cy="38" r="92" fill="${colors[0]}" opacity=".46"/><circle cx="44" cy="250" r="96" fill="${colors[1]}" opacity=".11"/><ellipse cx="220" cy="175" rx="130" ry="103" fill="#fffaf1" filter="url(#s)"/><ellipse cx="220" cy="175" rx="108" ry="82" fill="#f8eddd"/><circle cx="220" cy="174" r="70" fill="#fffdf8"/>${motifs}<path d="M114 270h212" stroke="${green}" stroke-width="4" stroke-linecap="round" opacity=".45"/><text x="220" y="282" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="#39352f">${label}</text></svg>`);
}

const dishById = new Map<string, DishRecord>(dishes.map((dish) => [dish.id, dish]));
const restaurantById = new Map<string, Restaurant>(restaurantData.map((restaurant) => [restaurant.id, restaurant as Restaurant]));
const restaurantIllustrations = new Map<string, string>();
const dishIllustrations = new Map<string, string>();

export function restaurantIllustration(restaurant: Pick<Restaurant, "id" | "name" | "cuisine">) {
  let image = restaurantIllustrations.get(restaurant.id);
  if (!image) {
    image = plateIllustration(restaurant.id, restaurant.name, restaurantPalette[restaurant.cuisine] ?? restaurantPalette["Street Food"], "restaurant", restaurant.cuisine);
    restaurantIllustrations.set(restaurant.id, image);
  }
  return image;
}

export function dishIllustration(id: string, name?: string, vegType?: string) {
  let image = dishIllustrations.get(id);
  if (!image) {
    const source = dishById.get(id);
    const title = name ?? source?.name ?? "Menu dish";
    const type = vegType ?? source?.veg_type ?? "veg";
    const colors: [string, string, string] = type === "nonveg"
      ? ["#f2d1a2", "#bb5741", "#5d794f"]
      : type === "egg"
        ? ["#f3dfad", "#d89738", "#648050"]
        : ["#e8e9c8", "#ce7c43", "#527a59"];
    image = plateIllustration(id, title, colors, "dish");
    dishIllustrations.set(id, image);
  }
  return image;
}

export function validateFoodIllustrations() {
  const restaurantIds = Array.from(restaurantById.keys());
  for (const id of restaurantIds) {
    const restaurant = restaurantById.get(id)!;
    if (!restaurantIllustration(restaurant).startsWith("data:image/svg+xml,")) throw new Error(`Missing image for ${id}`);
  }
  for (const dish of dishes) {
    if (!dishIllustration(dish.id).startsWith("data:image/svg+xml,")) throw new Error(`Missing image for ${dish.id}`);
  }
  const uniqueRestaurantImages = new Set(Array.from(restaurantById.values(), restaurantIllustration)).size;
  const uniqueDishImages = new Set(dishes.map((dish) => dishIllustration(dish.id))).size;
  if (uniqueRestaurantImages !== restaurantData.length) throw new Error("Restaurant illustration mapping has duplicate sources.");
  if (uniqueDishImages !== dishes.length) throw new Error("Dish illustration mapping has duplicate sources.");
  return { restaurantCount: restaurantIllustrations.size, uniqueRestaurantImages, dishCount: dishIllustrations.size, uniqueDishImages };
}

