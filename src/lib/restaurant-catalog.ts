import restaurants from "../../references/dataset/restaurants.json";
import photoManifest from "@/lib/food-photo-manifest.json";
import { classifyRestaurantPhoto, classifyDishPhoto, photoForCategory, type FoodPhotoCategory } from "@/lib/food-photo";

const stablePhotoManifest = photoManifest as unknown as { restaurants: Record<string, string>; dishes: Record<string, string> };

export type Restaurant = (typeof restaurants)[number];
export const supportedCities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export const cuisines = ["South Indian", "North Indian", "Chinese", "Street Food", "Healthy", "Seafood", "Biryani", "Desserts"] as const;

/** Stable, locally stored food photograph tied to the source restaurant ID. */
export function restaurantImage(restaurant: Pick<Restaurant, "id" | "name" | "cuisine">) {
  return stablePhotoManifest.restaurants[restaurant.id] ?? photoForCategory(classifyRestaurantPhoto(restaurant));
}

export type DishPhotoInput = { id: string; name: string; restaurantId?: string; restaurantCuisine?: string };
export function dishImage(dish: DishPhotoInput) {
  return stablePhotoManifest.dishes[dish.id] ?? photoForCategory(classifyDishPhoto(dish.name, dish.restaurantCuisine));
}

export function restaurantPhotoCategory(restaurant: Pick<Restaurant, "name" | "cuisine">): FoodPhotoCategory {
  return classifyRestaurantPhoto(restaurant);
}

export function dishPhotoCategory(dish: Pick<DishPhotoInput, "name" | "restaurantCuisine">): FoodPhotoCategory {
  return classifyDishPhoto(dish.name, dish.restaurantCuisine);
}

export function displayRestaurantName(name: string) {
  return name;
}
