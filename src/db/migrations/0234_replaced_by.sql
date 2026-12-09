-- «Înlocuit de» (§1094): a cancelled event names the event held in its place. Expand only: one nullable column, null on
-- every event that exists, so nothing on the site changes until an Administrator chooses a replacement; a deleted
-- replacement sets it back to null.
ALTER TABLE "events" ADD COLUMN "replaced_by_event_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_replaced_by_event_id_events_id_fk" FOREIGN KEY ("replaced_by_event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;