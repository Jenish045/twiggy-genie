import { validateFoodIllustrations } from "../src/lib/food-illustration";

const coverage = validateFoodIllustrations();
console.log(JSON.stringify({ strategy: "deterministic local SVG food illustration keyed by original IDs", ...coverage }, null, 2));
