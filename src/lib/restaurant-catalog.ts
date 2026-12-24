import restaurants from "../../references/dataset/restaurants.json";
import { restaurantIllustration } from "@/lib/food-illustration";

export type Restaurant = (typeof restaurants)[number];
export const supportedCities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export const cuisines = ["South Indian", "North Indian", "Chinese", "Street Food", "Healthy", "Seafood", "Biryani", "Desserts"] as const;

/** Stable, locally rendered food illustration tied to the source restaurant ID. */
export function restaurantImage(restaurant: Pick<Restaurant, "id" | "name" | "cuisine">) {
  return restaurantIllustration(restaurant);
}

export function displayRestaurantName(name: string) {
  return name;
}
