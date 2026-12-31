CREATE TABLE "member_profiles" (
	"staff_user_id" uuid PRIMARY KEY NOT NULL,
	"address" text NOT NULL,
	"shown_to" text DEFAULT 'nobody' NOT NULL,
	"stopped_at" timestamp with time zone,
	"stopped_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_profiles_address_unique" UNIQUE("address"),
	CONSTRAINT "member_profiles_shown_to_known" CHECK ("member_profiles"."shown_to" IN ('nobody', 'members', 'anyone')),
	CONSTRAINT "member_profiles_address_shape" CHECK ("member_profiles"."address" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "member_profiles_stopped_with_reason" CHECK (("member_profiles"."stopped_at" IS NULL) = ("member_profiles"."stopped_reason" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "member_races" ADD COLUMN "result_seconds" integer;--> statement-breakpoint
ALTER TABLE "member_races" ADD COLUMN "elevation_metres" integer;--> statement-breakpoint
ALTER TABLE "member_races" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "member_races" ADD COLUMN "pace_seconds" integer;--> statement-breakpoint
ALTER TABLE "member_races" ADD COLUMN "personal_best" text;--> statement-breakpoint
ALTER TABLE "member_races" ADD COLUMN "strava_link" text;--> statement-breakpoint
ALTER TABLE "member_races" ADD COLUMN "picture_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "member_workouts" ADD COLUMN "strava_link" text;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_staff_user_id_staff_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_races" ADD CONSTRAINT "member_races_picture_asset_id_media_assets_id_fk" FOREIGN KEY ("picture_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_races" ADD CONSTRAINT "member_races_result_range" CHECK ("member_races"."result_seconds" IS NULL OR "member_races"."result_seconds" BETWEEN 1 AND 86400);--> statement-breakpoint
ALTER TABLE "member_races" ADD CONSTRAINT "member_races_elevation_range" CHECK ("member_races"."elevation_metres" IS NULL OR "member_races"."elevation_metres" BETWEEN 0 AND 20000);--> statement-breakpoint
ALTER TABLE "member_races" ADD CONSTRAINT "member_races_pace_range" CHECK ("member_races"."pace_seconds" IS NULL OR "member_races"."pace_seconds" BETWEEN 120 AND 1200);--> statement-breakpoint
ALTER TABLE "member_races" ADD CONSTRAINT "member_races_strava_link" CHECK ("member_races"."strava_link" IS NULL OR "member_races"."strava_link" ~ '^https://www[.]strava[.]com/activities/[0-9]+$');--> statement-breakpoint
ALTER TABLE "member_workouts" ADD CONSTRAINT "member_workouts_strava_link" CHECK ("member_workouts"."strava_link" IS NULL OR ("member_workouts"."outcome" IN ('done', 'partly') IS TRUE AND "member_workouts"."strava_link" ~ '^https://www[.]strava[.]com/activities/[0-9]+$'));