ALTER TABLE "cart_items" ADD CONSTRAINT "cart_item_price_nonnegative" CHECK ("cart_items"."unit_price" >= 0);--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "cart_status_values" CHECK ("carts"."status" in ('active','locked','ordered','abandoned'));--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dish_veg_type_values" CHECK ("dishes"."veg_type" in ('veg','egg','nonveg'));--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dish_allergens_array" CHECK (jsonb_typeof("dishes"."allergens") = 'array');--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dish_prep_nonnegative" CHECK ("dishes"."prep_minutes" >= 0);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_status_values" CHECK ("orders"."status" in ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED'));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_amounts_nonnegative" CHECK ("orders"."subtotal" >= 0 and "orders"."delivery_fee" >= 0 and "orders"."total" >= 0 and "orders"."eta_minutes" >= 0);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "profile_diet_values" CHECK ("user_profiles"."diet" in ('veg','eggetarian','nonveg','jain'));