import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import restaurants from "../references/dataset/restaurants.json";
import dishes from "../references/dataset/dishes.json";
import manifest from "../src/lib/food-photo-manifest.json";
import sources from "../src/lib/food-photo-sources.json";
import { classifyDishPhoto, classifyRestaurantPhoto, photoForCategory } from "../src/lib/food-photo";

const root = resolve(process.cwd());
const errors: string[] = [];
const restaurantById = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]));
const mappings = manifest as { restaurants: Record<string, string>; dishes: Record<string, string> };
const sourceData = sources as { license: string; assets: Record<string, { file: string; source: string }> };

function validate(kind: "restaurants" | "dishes", ids: string[]) {
  const mapping = mappings[kind];
  for (const id of ids) {
    const asset = mapping[id];
    if (!asset) { errors.push(`${kind}: missing photo mapping for ${id}`); continue; }
    if (!asset.startsWith("/food/") || asset.includes("..")) { errors.push(`${kind}: unsafe or non-local photo path for ${id}`); continue; }
    const absolute = join(root, "public", asset.slice(1));
    if (!existsSync(absolute)) { errors.push(`${kind}: missing file ${asset} for ${id}`); continue; }
    if (!/\.(jpe?g|webp|avif)$/i.test(absolute) || statSync(absolute).size < 12_000) errors.push(`${kind}: invalid or suspiciously small raster photo ${asset}`);
    const category = kind === "restaurants"
      ? classifyRestaurantPhoto(restaurants.find((restaurant) => restaurant.id === id)!)
      : classifyDishPhoto(dishes.find((dish) => dish.id === id)!.name, restaurantById.get(dishes.find((dish) => dish.id === id)!.restaurant_id)?.cuisine);
    if (asset !== photoForCategory(category)) errors.push(`${kind}: ${id} is mapped to ${asset}, expected the ${category} category photo`);
  }
  for (const id of Object.keys(mapping)) if (!ids.includes(id)) errors.push(`${kind}: unknown catalog ID ${id}`);
}

validate("restaurants", restaurants.map(({ id }) => id));
validate("dishes", dishes.map(({ id }) => id));
for (const [category, asset] of Object.entries(sourceData.assets)) {
  if (!asset.source.startsWith("https://unsplash.com/photos/")) errors.push(`${category}: missing source page`);
  if (!existsSync(join(root, "public", asset.file.slice(1)))) errors.push(`${category}: credited file is missing`);
}
assert.equal(sourceData.license, "Unsplash License");

const usedFiles = new Set([...Object.values(mappings.restaurants), ...Object.values(mappings.dishes)]);
console.log(JSON.stringify({
  restaurantMappings: Object.keys(mappings.restaurants).length,
  restaurants: restaurants.length,
  dishMappings: Object.keys(mappings.dishes).length,
  dishes: dishes.length,
  localPhotoFiles: usedFiles.size,
  categoryPhotos: Object.keys(sourceData.assets).length,
  license: sourceData.license,
  duplicateAssignmentsAllowed: true,
  errors: errors.length,
}, null, 2));
if (errors.length) {
  console.error(errors.slice(0, 30).join("\n"));
  if (errors.length > 30) console.error(`...and ${errors.length - 30} more photo validation errors`);
  process.exitCode = 1;
}
