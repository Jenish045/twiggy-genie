export const foodPhotoAssets = {
  chaat: "/food/chaat.jpg",
  sweets: "/food/sweets.jpg",
  biryani: "/food/biryani.jpg",
  dosa: "/food/dosa.jpg",
  chinese: "/food/noodles.jpg",
  seafood: "/food/seafood.jpg",
  healthy: "/food/salad.jpg",
  curry: "/food/curry.jpg",
  street: "/food/street-food.jpg",
} as const;

export type FoodPhotoCategory = keyof typeof foodPhotoAssets;

export function photoForCategory(category: FoodPhotoCategory) {
  return foodPhotoAssets[category];
}

function categoryFromText(name: string, cuisine = ""): FoodPhotoCategory {
  const text = name.toLowerCase();
  if (/chaat|pani puri|golgappa|bhel|kachori|samosa/.test(text)) return "chaat";
  if (/sweet|dessert|gulab|rasmalai|jalebi|laddu|mithai|kheer|kulfi|brownie|cake|pudding/.test(text)) return "sweets";
  if (/biryani/.test(text)) return "biryani";
  if (/dosa|idli|vada|uttapam|upma|sambar|rasam|pongal/.test(text)) return "dosa";
  if (/noodle|hakka|manchurian|dumpling|schezwan|momo|fried rice|chinese/.test(text)) return "chinese";
  if (/seafood|fish|prawn|shrimp|crab|coastal/.test(text)) return "seafood";
  if (/salad|vegan|fresh bowl/.test(text)) return "healthy";
  if (/street food|street-food|pav bhaji|dabeli|kathi roll|vada pav/.test(text)) return "street";
  if (/millet|khichdi|grain bowl/.test(text)) return "healthy";

  const cuisineText = cuisine.toLowerCase();
  if (/chinese/.test(cuisineText)) return "chinese";
  if (/street food/.test(cuisineText)) return "street";
  if (/healthy/.test(cuisineText)) return "healthy";
  if (/dessert/.test(cuisineText)) return "sweets";
  if (/seafood/.test(cuisineText)) return "seafood";
  if (/chicken|mutton|lamb|kebab|tikka|kofta|curry|paneer|punjabi/.test(text)) return "curry";
  if (/dessert/.test(cuisineText)) return "sweets";
  if (/biryani/.test(cuisineText)) return "biryani";
  if (/south indian|dosa/.test(cuisineText)) return "dosa";
  if (/chinese/.test(cuisineText)) return "chinese";
  if (/seafood/.test(cuisineText)) return "seafood";
  if (/healthy/.test(cuisineText)) return "healthy";
  if (/street food/.test(cuisineText)) return "street";
  return "curry";
}

export function classifyRestaurantPhoto(restaurant: { name: string; cuisine: string }): FoodPhotoCategory {
  // A named speciality takes precedence over generic catalog cuisine labels.
  const nameCategory = categoryFromText(restaurant.name);
  if (nameCategory !== "curry") return nameCategory;
  switch (restaurant.cuisine.toLowerCase()) {
    case "desserts": return "sweets";
    case "biryani": return "biryani";
    case "south indian": return "dosa";
    case "chinese": return "chinese";
    case "seafood": return "seafood";
    case "healthy": return "healthy";
    case "street food": return "street";
    case "north indian": return "curry";
    default: return nameCategory;
  }
}

export function classifyDishPhoto(name: string, restaurantCuisine = ""): FoodPhotoCategory {
  return categoryFromText(name, restaurantCuisine);
}
