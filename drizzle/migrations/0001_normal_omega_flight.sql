CREATE UNIQUE INDEX "carts_id_user_owner_idx" ON "carts" USING btree ("id","user_id");--> statement-breakpoint
ALTER TABLE "confirmations" ADD CONSTRAINT "confirmations_cart_user_owner_fk" FOREIGN KEY ("cart_id","user_id") REFERENCES "public"."carts"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_cart_user_owner_fk" FOREIGN KEY ("cart_id","user_id") REFERENCES "public"."carts"("id","user_id") ON DELETE restrict ON UPDATE no action;
