import { z } from "zod";

export const dietSchema = z.enum(["veg", "eggetarian", "nonveg", "jain"]);
export const profileInputSchema = z.object({
  diet: dietSchema,
  allergens: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]),
  budget: z.number().int().min(0).max(100_000).optional(),
}).strict();
export const cartItemSchema = z.object({ dishId: z.string().regex(/^D\d{4}$/), quantity: z.number().int().min(1).max(99) }).strict();
export const confirmationSchema = z.object({ confirmationId: z.string().uuid(), approveOver2000: z.boolean().optional().default(false) }).strict();
export const profileUpdateSchema = z.object({
  city: profileInputSchema.shape.city.optional(), diet: dietSchema.optional(), allergens: profileInputSchema.shape.allergens.optional(),
  defaultBudget: z.number().int().min(0).max(100_000).nullable().optional(),
  addressLabel: z.string().trim().min(1).max(50).nullable().optional(), addressLine: z.string().trim().min(5).max(300).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(), longitude: z.number().min(-180).max(180).nullable().optional(),
}).strict();
