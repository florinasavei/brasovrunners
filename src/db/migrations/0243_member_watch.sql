CREATE TABLE "member_watch_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"provider_ref" text NOT NULL,
	"day" date NOT NULL,
	"name" text,
	"metres" integer,
	"seconds" integer,
	"device" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_watch_runs_once" UNIQUE("connection_id","provider_ref"),
	CONSTRAINT "member_watch_runs_measured_positive" CHECK (("member_watch_runs"."metres" IS NULL OR "member_watch_runs"."metres" > 0) AND ("member_watch_runs"."seconds" IS NULL OR "member_watch_runs"."seconds" > 0))
);
--> statement-breakpoint
CREATE TABLE "member_watch_workouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"source" text NOT NULL,
	"day" date NOT NULL,
	"workout_ref" text NOT NULL,
	"schedule_ref" text NOT NULL,
	"fingerprint" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_watch_workouts_once" UNIQUE("connection_id","source")
);
--> statement-breakpoint
ALTER TABLE "member_connections" ADD COLUMN "provider_person" text;--> statement-breakpoint
ALTER TABLE "member_watch_runs" ADD CONSTRAINT "member_watch_runs_connection_id_member_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."member_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_watch_workouts" ADD CONSTRAINT "member_watch_workouts_connection_id_member_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."member_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_watch_runs_day_idx" ON "member_watch_runs" USING btree ("connection_id","day");--> statement-breakpoint
CREATE INDEX "member_connections_provider_person_idx" ON "member_connections" USING btree ("provider","provider_person");