ALTER TABLE "member_profiles" ADD COLUMN "workouts_shown_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "staff_users" ADD COLUMN "picture_asset_id" uuid;