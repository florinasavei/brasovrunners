ALTER TABLE "member_workouts" DROP CONSTRAINT "member_workouts_kind_known";--> statement-breakpoint
ALTER TABLE "training_workouts" DROP CONSTRAINT "training_workouts_kind_known";--> statement-breakpoint
ALTER TABLE "training_enrolments" ADD COLUMN "own_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "member_workouts" ADD CONSTRAINT "member_workouts_kind_known" CHECK ("member_workouts"."kind" IN ('easy', 'intervals', 'tempo', 'long', 'race', 'strength', 'yoga', 'other', 'rest'));--> statement-breakpoint
ALTER TABLE "training_workouts" ADD CONSTRAINT "training_workouts_kind_known" CHECK ("training_workouts"."kind" IN ('easy', 'intervals', 'tempo', 'long', 'race', 'strength', 'yoga', 'other', 'rest'));