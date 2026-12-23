import restaurants from "../../references/dataset/restaurants.json";
import dishes from "../../references/dataset/dishes.json";

export type Restaurant = (typeof restaurants)[number];
export type Dish = (typeof dishes)[number];

export const allRestaurants = restaurants;
export const allDishes = dishes;

export function restaurantDishes(restaurantId: string) {
  return dishes.filter((dish) => dish.restaurant_id === restaurantId);
}

export function isDietCompatible(
  dish: Dish,
  diet: "veg" | "eggetarian" | "nonveg" | "jain",
) {
  if (diet === "jain") return dish.jain_friendly;
  if (diet === "veg") return dish.veg_type === "veg";
  if (diet === "eggetarian") return dish.veg_type !== "nonveg";
  return true;
}

export function isDishSafe(dish: Dish, diet: "veg" | "eggetarian" | "nonveg" | "jain", allergens: string[]) {
  return isDietCompatible(dish, diet) && !allergens.some((allergen) => dish.allergens.includes(allergen));
}

