CREATE TABLE "tool_idempotency" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"tool_name" text NOT NULL,
	"input_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tool_idempotency_status_check" CHECK ("tool_idempotency"."status" in ('pending', 'completed'))
);
--> statement-breakpoint
ALTER TABLE "tool_idempotency" ADD CONSTRAINT "tool_idempotency_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tool_idempotency_user_key_uq" ON "tool_idempotency" USING btree ("user_id","key");--> statement-breakpoint
CREATE INDEX "tool_idempotency_created_idx" ON "tool_idempotency" USING btree ("created_at");