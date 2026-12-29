CREATE TABLE "member_races" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_user_id" uuid NOT NULL,
	"event_id" uuid,
	"name" text NOT NULL,
	"race_on" date NOT NULL,
	"place" text,
	"metres" integer,
	"link" text,
	"goal_finish" boolean DEFAULT false NOT NULL,
	"goal_seconds" integer,
	"shown" boolean DEFAULT false NOT NULL,
	"goal_shown" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_races_name_present" CHECK (length(btrim("member_races"."name")) > 0),
	CONSTRAINT "member_races_metres_range" CHECK ("member_races"."metres" IS NULL OR "member_races"."metres" BETWEEN 1 AND 999000),
	CONSTRAINT "member_races_goal_one" CHECK (NOT ("member_races"."goal_finish" AND "member_races"."goal_seconds" IS NOT NULL)),
	CONSTRAINT "member_races_goal_positive" CHECK ("member_races"."goal_seconds" IS NULL OR "member_races"."goal_seconds" > 0),
	CONSTRAINT "member_races_goal_shown_with_race" CHECK ("member_races"."shown" OR NOT "member_races"."goal_shown")
);
--> statement-breakpoint
ALTER TABLE "member_races" ADD CONSTRAINT "member_races_staff_user_id_staff_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_races" ADD CONSTRAINT "member_races_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "member_races_one_per_event" ON "member_races" USING btree ("staff_user_id","event_id") WHERE "member_races"."event_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "member_races_person_idx" ON "member_races" USING btree ("staff_user_id","race_on");--> statement-breakpoint
CREATE INDEX "member_races_shown_idx" ON "member_races" USING btree ("race_on") WHERE "member_races"."shown";