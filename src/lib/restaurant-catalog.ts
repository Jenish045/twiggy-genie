import restaurants from "../../references/dataset/restaurants.json";

export type Restaurant = (typeof restaurants)[number];
export const featuredRestaurants = ["R001", "R004", "R015", "R019", "R033", "R051"]
  .map((id) => restaurants.find((restaurant) => restaurant.id === id))
  .filter((restaurant): restaurant is Restaurant => Boolean(restaurant));
export const foodPhotos = [
  "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1000&q=85",
];
