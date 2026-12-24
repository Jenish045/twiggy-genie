import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import restaurants from "../references/dataset/restaurants.json";
import dishes from "../references/dataset/dishes.json";

type Manifest = { restaurants: Record<string, string>; dishes: Record<string, string> };
const root = resolve(process.cwd());
const manifestPath = join(root, "src/lib/food-photo-manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
const errors: string[] = [];
const restaurantPaths = Object.values(manifest.restaurants);
const dishPaths = Object.values(manifest.dishes);

function verifyMappings(kind: "restaurants" | "dishes", ids: string[], paths: string[]) {
  const mapping = manifest[kind];
  for (const id of ids) {
    const asset = mapping[id];
    if (!asset) { errors.push(`${kind}: missing photographic asset for ${id}`); continue; }
    if (!asset.startsWith("/food/") || asset.includes("..")) { errors.push(`${kind}: unsafe/non-local asset for ${id}: ${asset}`); continue; }
    const absolute = join(root, "public", asset.slice(1));
    if (!existsSync(absolute)) { errors.push(`${kind}: missing file ${asset} for ${id}`); continue; }
    if (!/\.(jpe?g|webp|avif)$/i.test(absolute)) { errors.push(`${kind}: non-photographic file extension for ${id}: ${asset}`); continue; }
    if (statSync(absolute).size < 12_000) errors.push(`${kind}: suspiciously small raster asset for ${id}: ${asset}`);
  }
  for (const asset of new Set(paths)) {
    const assigned = Object.entries(mapping).filter(([, path]) => path === asset).map(([id]) => id);
    if (assigned.length > 1) errors.push(`${kind}: duplicate photo ${asset} assigned to ${assigned.join(", ")}`);
  }
  for (const id of Object.keys(mapping)) if (!ids.includes(id)) errors.push(`${kind}: unknown dataset ID ${id}`);
}

verifyMappings("restaurants", restaurants.map(({ id }) => id), restaurantPaths);
verifyMappings("dishes", dishes.map(({ id }) => id), dishPaths);
const summary = {
  restaurantPhotos: Object.keys(manifest.restaurants).length,
  restaurantRecords: restaurants.length,
  dishPhotoMappings: Object.keys(manifest.dishes).length,
  dishRecords: dishes.length,
  uniqueRestaurantFiles: new Set(restaurantPaths).size,
  uniqueDishFiles: new Set(dishPaths).size,
  errors: errors.length,
};
console.log(JSON.stringify(summary, null, 2));
if (errors.length) {
  console.error(errors.slice(0, 20).join("\n"));
  if (errors.length > 20) console.error(`...and ${errors.length - 20} more photo coverage errors`);
  process.exitCode = 1;
}
