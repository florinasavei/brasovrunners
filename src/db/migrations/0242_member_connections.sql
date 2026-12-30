CREATE TABLE "member_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"sealed_keys" text NOT NULL,
	"renewing_until" timestamp with time zone,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_connections_person_provider_unique" UNIQUE("staff_user_id","provider"),
	CONSTRAINT "member_connections_provider_known" CHECK ("member_connections"."provider" IN ('strava', 'garmin'))
);
--> statement-breakpoint
ALTER TABLE "member_connections" ADD CONSTRAINT "member_connections_staff_user_id_staff_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE cascade ON UPDATE no action;