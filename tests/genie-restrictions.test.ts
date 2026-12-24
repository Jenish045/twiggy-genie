import assert from "node:assert/strict";
import { test } from "node:test";
import { requestRestrictions } from "../src/server/genie/restrictions";

test("message-level dietary, allergen and budget constraints are extracted without invented limits", () => {
  assert.deepEqual(requestRestrictions("Jain food without nuts under ₹300"), { diet: "jain", allergens: ["tree_nut"], maxBudget: 300 });
  assert.deepEqual(requestRestrictions("I am vegetarian, allergic to peanuts; something arriving in 30 minutes"), { diet: "veg", allergens: ["peanut"] });
  assert.deepEqual(requestRestrictions("Suggest a meal"), { diet: undefined, allergens: [] });
});
