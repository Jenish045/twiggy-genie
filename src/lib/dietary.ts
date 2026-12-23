export type Diet = "veg" | "eggetarian" | "nonveg" | "jain";
export type ClassifiedDish = { vegType: "veg" | "egg" | "nonveg"; jainFriendly: boolean; allergens: string[] };

export function dishMatchesDiet(dish: Pick<ClassifiedDish, "vegType" | "jainFriendly">, diet: Diet) {
  if (diet === "jain") return dish.jainFriendly;
  if (diet === "veg") return dish.vegType === "veg";
  if (diet === "eggetarian") return dish.vegType === "veg" || dish.vegType === "egg";
  return true;
}

export function dishIsSafe(dish: ClassifiedDish, profile: { diet: Diet; allergens: string[] }) {
  return dishMatchesDiet(dish, profile.diet) && !dish.allergens.some((allergen) => profile.allergens.includes(allergen));
}
