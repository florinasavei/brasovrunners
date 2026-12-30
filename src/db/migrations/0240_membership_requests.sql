ALTER TYPE "public"."email_message_type" ADD VALUE 'MEMBERSHIP_APPROVED';--> statement-breakpoint
ALTER TYPE "public"."email_message_type" ADD VALUE 'MEMBERSHIP_DECLINED';--> statement-breakpoint
CREATE TABLE "membership_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"preferred_locale" "locale" DEFAULT 'ro' NOT NULL,
	"member_tier_id" uuid,
	"about" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_requests_email_unique" UNIQUE("email"),
	CONSTRAINT "membership_requests_email_is_lowercase" CHECK ("membership_requests"."email" = lower("membership_requests"."email")),
	CONSTRAINT "membership_requests_name_present" CHECK (length(btrim("membership_requests"."display_name")) > 0),
	CONSTRAINT "membership_requests_name_short" CHECK (char_length("membership_requests"."display_name") <= 200),
	CONSTRAINT "membership_requests_about_short" CHECK ("membership_requests"."about" IS NULL OR char_length("membership_requests"."about") <= 500)
);
--> statement-breakpoint
ALTER TABLE "membership_requests" ADD CONSTRAINT "membership_requests_member_tier_id_member_tiers_id_fk" FOREIGN KEY ("member_tier_id") REFERENCES "public"."member_tiers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "membership_requests_created_idx" ON "membership_requests" USING btree ("created_at");