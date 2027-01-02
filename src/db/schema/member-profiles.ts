import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { staffUsers } from "./staff-users";

/**
 * A member's own page (§1176; BR-REQ-038-01, -03): the races they ticked, under their name, for whom they chose — nobody but them
 * until they say otherwise. The row is made by their first save; gone with the account.
 */
export const memberProfiles = pgTable(
  "member_profiles",
  {
    staffUserId: uuid("staff_user_id")
      .primaryKey()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    /** The end of the page's address: the name as it was then, and a number for the next one of the same name (§1178). Never changed after, or a link sent to a friend would die. */
    address: text("address").notNull().unique(),
    shownTo: text("shown_to", { enum: ["nobody", "members", "anyone"] }).notNull().default("nobody"),
    /** Since when the workouts they put in alone are on the page too, once done (§1196); null is a tick they never gave, or took back. */
    workoutsShownAt: timestamp("workouts_shown_at", { withTimezone: true }),
    /** Stopped by an Administrator, and why: the member reads the reason, everybody else finds no page. */
    stoppedAt: timestamp("stopped_at", { withTimezone: true }),
    stoppedReason: text("stopped_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("member_profiles_shown_to_known", sql`${t.shownTo} IN ('nobody', 'members', 'anyone')`),
    check("member_profiles_address_shape", sql`${t.address} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check("member_profiles_stopped_with_reason", sql`(${t.stoppedAt} IS NULL) = (${t.stoppedReason} IS NULL)`),
  ],
);

export type MemberProfile = typeof memberProfiles.$inferSelect;
