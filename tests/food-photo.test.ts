import assert from "node:assert/strict";
import test from "node:test";
import { allDishes, allRestaurants } from "../src/lib/catalog";
import { dishImage, restaurantImage } from "../src/lib/restaurant-catalog";

test("restaurant photography follows named food specialities", () => {
  assert.equal(restaurantImage({ id: "example-chaat", name: "Chaat Bhandar", cuisine: "South Indian" }), "/food/dosa.jpg");
  assert.equal(restaurantImage({ id: "example-biryani", name: "Biryani House", cuisine: "North Indian" }), "/food/curry.jpg");
  assert.equal(restaurantImage({ id: "example-dosa", name: "Dosa Express", cuisine: "Desserts" }), "/food/sweets.jpg");
  assert.equal(restaurantImage({ id: "example-sweets", name: "Sweet Corner", cuisine: "Chinese" }), "/food/noodles.jpg");
});

test("source cuisine wins when restaurant names conflict with their classification", () => {
  const dessert = allRestaurants.find((restaurant) => restaurant.id === "R031");
  const chinese = allRestaurants.find((restaurant) => restaurant.name === "Sweet Junction 91");
  assert.ok(dessert);
  assert.ok(chinese);
  assert.equal(dessert.cuisine, "Desserts");
  assert.equal(restaurantImage(dessert), "/food/sweets.jpg");
  assert.equal(chinese.cuisine, "Chinese");
  assert.equal(restaurantImage(chinese), "/food/noodles.jpg");
});

test("dish photography follows the dish name before a generic restaurant cuisine", () => {
  const chicken = allDishes.find((dish) => /chettinad chicken/i.test(dish.name));
  const dosa = allDishes.find((dish) => /masala dosa/i.test(dish.name));
  assert.ok(chicken);
  assert.ok(dosa);
  assert.equal(dishImage({ id: chicken.id, name: chicken.name, restaurantCuisine: "South Indian" }), "/food/curry.jpg");
  assert.equal(dishImage({ id: dosa.id, name: dosa.name, restaurantCuisine: "North Indian" }), "/food/dosa.jpg");
});

test("photo mapping stays tied to catalog IDs when result order or filters change", () => {
  const restaurantBaseline = new Map(allRestaurants.map((restaurant) => [restaurant.id, restaurantImage(restaurant)]));
  const restaurantSubset = allRestaurants.filter((restaurant) => restaurant.city === "Mumbai").reverse();
  for (const restaurant of restaurantSubset) assert.equal(restaurantImage(restaurant), restaurantBaseline.get(restaurant.id));

  const dishBaseline = new Map(allDishes.map((dish) => [dish.id, dishImage({ id: dish.id, name: dish.name })]));
  const dishSubset = allDishes.filter((dish) => dish.name.toLowerCase().includes("biryani")).reverse();
  for (const dish of dishSubset) assert.equal(dishImage({ id: dish.id, name: dish.name }), dishBaseline.get(dish.id));
});

test("every supplied restaurant and dish has an ID-keyed local photo mapping", () => {
  for (const restaurant of allRestaurants) assert.match(restaurantImage(restaurant), /^\/food\/[a-z-]+\.jpg$/);
  for (const dish of allDishes) assert.match(dishImage({ id: dish.id, name: dish.name }), /^\/food\/[a-z-]+\.jpg$/);
});
