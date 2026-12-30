CREATE TABLE "member_workouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"title" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"planned_metres" integer,
	"planned_seconds" integer,
	"outcome" text,
	"metres" integer,
	"seconds" integer,
	"effort" integer,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_workouts_kind_known" CHECK ("member_workouts"."kind" IN ('easy', 'intervals', 'tempo', 'long', 'race', 'strength', 'rest')),
	CONSTRAINT "member_workouts_title_present" CHECK ("member_workouts"."title" IS NULL OR length(btrim("member_workouts"."title")) > 0),
	CONSTRAINT "member_workouts_steps_list" CHECK (jsonb_typeof("member_workouts"."steps") = 'array'),
	CONSTRAINT "member_workouts_planned_positive" CHECK (("member_workouts"."planned_metres" IS NULL OR "member_workouts"."planned_metres" > 0) AND ("member_workouts"."planned_seconds" IS NULL OR "member_workouts"."planned_seconds" > 0)),
	CONSTRAINT "member_workouts_outcome_known" CHECK ("member_workouts"."outcome" IS NULL OR "member_workouts"."outcome" IN ('done', 'partly', 'skipped')),
	CONSTRAINT "member_workouts_metres_range" CHECK ("member_workouts"."metres" IS NULL OR "member_workouts"."metres" BETWEEN 1 AND 300000),
	CONSTRAINT "member_workouts_seconds_range" CHECK ("member_workouts"."seconds" IS NULL OR "member_workouts"."seconds" BETWEEN 1 AND 86400),
	CONSTRAINT "member_workouts_effort_range" CHECK ("member_workouts"."effort" IS NULL OR "member_workouts"."effort" BETWEEN 1 AND 5),
	CONSTRAINT "member_workouts_facts_when_run" CHECK ("member_workouts"."outcome" IN ('done', 'partly') IS TRUE OR ("member_workouts"."metres" IS NULL AND "member_workouts"."seconds" IS NULL AND "member_workouts"."effort" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "member_workouts" ADD CONSTRAINT "member_workouts_staff_user_id_staff_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_workouts_person_day_idx" ON "member_workouts" USING btree ("staff_user_id","day");