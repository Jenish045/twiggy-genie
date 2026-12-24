import assert from "node:assert/strict";
import photoManifest from "../src/lib/food-photo-manifest.json";
import { foodPhotoAssets } from "../src/lib/food-photo";

const restaurants = Object.keys(photoManifest.restaurants);
const dishes = Object.keys(photoManifest.dishes);
assert.equal(restaurants.length, 120, "All supplied restaurants need stable photo mappings.");
assert.equal(dishes.length, 3000, "All supplied dishes need stable photo mappings.");
console.log(JSON.stringify({ strategy: "local category-based food photography keyed by source IDs", restaurantMappings: restaurants.length, dishMappings: dishes.length, categoryPhotos: Object.keys(foodPhotoAssets).length }, null, 2));
