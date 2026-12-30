CREATE TABLE "training_enrolments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"staff_user_id" uuid NOT NULL,
	"consented_at" timestamp with time zone NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "training_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workout_id" uuid NOT NULL,
	"staff_user_id" uuid NOT NULL,
	"outcome" text NOT NULL,
	"metres" integer,
	"effort" integer,
	"note" text,
	"reply" text,
	"replied_by_staff_user_id" uuid,
	"replied_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_logs_one_per_person" UNIQUE("workout_id","staff_user_id"),
	CONSTRAINT "training_logs_outcome_known" CHECK ("training_logs"."outcome" IN ('done', 'partly', 'skipped')),
	CONSTRAINT "training_logs_metres_range" CHECK ("training_logs"."metres" IS NULL OR "training_logs"."metres" BETWEEN 0 AND 300000),
	CONSTRAINT "training_logs_effort_range" CHECK ("training_logs"."effort" IS NULL OR "training_logs"."effort" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "training_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_staff_user_id" uuid,
	"title_ro" text NOT NULL,
	"title_en" text NOT NULL,
	"description_ro" text,
	"description_en" text,
	"starts_on" date NOT NULL,
	"weeks" integer NOT NULL,
	"published_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_plans_titles_present" CHECK (length(btrim("training_plans"."title_ro")) > 0 AND length(btrim("training_plans"."title_en")) > 0),
	CONSTRAINT "training_plans_description_both" CHECK (("training_plans"."description_ro" IS NULL) = ("training_plans"."description_en" IS NULL)),
	CONSTRAINT "training_plans_starts_monday" CHECK (extract(isodow from "training_plans"."starts_on") = 1),
	CONSTRAINT "training_plans_weeks_range" CHECK ("training_plans"."weeks" BETWEEN 1 AND 30)
);
--> statement-breakpoint
CREATE TABLE "training_workouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid,
	"day" integer,
	"kind" text NOT NULL,
	"title_ro" text NOT NULL,
	"title_en" text NOT NULL,
	"note_ro" text,
	"note_en" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"planned_metres" integer,
	"planned_seconds" integer,
	"created_by_staff_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_workouts_kind_known" CHECK ("training_workouts"."kind" IN ('easy', 'intervals', 'tempo', 'long', 'race', 'strength', 'rest')),
	CONSTRAINT "training_workouts_day_with_plan" CHECK (("training_workouts"."plan_id" IS NULL) = ("training_workouts"."day" IS NULL)),
	CONSTRAINT "training_workouts_day_range" CHECK ("training_workouts"."day" IS NULL OR "training_workouts"."day" BETWEEN 0 AND 209),
	CONSTRAINT "training_workouts_titles_present" CHECK (length(btrim("training_workouts"."title_ro")) > 0 AND length(btrim("training_workouts"."title_en")) > 0),
	CONSTRAINT "training_workouts_note_both" CHECK (("training_workouts"."note_ro" IS NULL) = ("training_workouts"."note_en" IS NULL)),
	CONSTRAINT "training_workouts_steps_list" CHECK (jsonb_typeof("training_workouts"."steps") = 'array'),
	CONSTRAINT "training_workouts_planned_positive" CHECK (("training_workouts"."planned_metres" IS NULL OR "training_workouts"."planned_metres" > 0) AND ("training_workouts"."planned_seconds" IS NULL OR "training_workouts"."planned_seconds" > 0))
);
--> statement-breakpoint
ALTER TABLE "staff_user_permissions" DROP CONSTRAINT "staff_user_permissions_permission_known";--> statement-breakpoint
ALTER TABLE "training_enrolments" ADD CONSTRAINT "training_enrolments_plan_id_training_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."training_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_enrolments" ADD CONSTRAINT "training_enrolments_staff_user_id_staff_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_logs" ADD CONSTRAINT "training_logs_workout_id_training_workouts_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."training_workouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_logs" ADD CONSTRAINT "training_logs_staff_user_id_staff_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_logs" ADD CONSTRAINT "training_logs_replied_by_staff_user_id_staff_users_id_fk" FOREIGN KEY ("replied_by_staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_plans" ADD CONSTRAINT "training_plans_coach_staff_user_id_staff_users_id_fk" FOREIGN KEY ("coach_staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_workouts" ADD CONSTRAINT "training_workouts_plan_id_training_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."training_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_workouts" ADD CONSTRAINT "training_workouts_created_by_staff_user_id_staff_users_id_fk" FOREIGN KEY ("created_by_staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "training_enrolments_one_active" ON "training_enrolments" USING btree ("plan_id","staff_user_id") WHERE "training_enrolments"."left_at" IS NULL;--> statement-breakpoint
CREATE INDEX "training_enrolments_person_idx" ON "training_enrolments" USING btree ("staff_user_id");--> statement-breakpoint
CREATE INDEX "training_logs_person_idx" ON "training_logs" USING btree ("staff_user_id");--> statement-breakpoint
CREATE INDEX "training_plans_coach_idx" ON "training_plans" USING btree ("coach_staff_user_id");--> statement-breakpoint
CREATE INDEX "training_workouts_plan_day_idx" ON "training_workouts" USING btree ("plan_id","day");--> statement-breakpoint
ALTER TABLE "staff_user_permissions" ADD CONSTRAINT "staff_user_permissions_permission_known" CHECK ("staff_user_permissions"."permission" IN ('shop.manage', 'training.coach'));