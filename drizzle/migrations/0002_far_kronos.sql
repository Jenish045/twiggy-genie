CREATE TABLE "evaluation_rate_limits" (
	"bucket_key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "evaluation_rate_limits_expiry_idx" ON "evaluation_rate_limits" USING btree ("reset_at");