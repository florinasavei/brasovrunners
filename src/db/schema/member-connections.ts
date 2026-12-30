import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { staffUsers } from "./staff-users";

/**
 * A member's own account at a running service, linked by them (§1172; the owner, 2026-12-30: «ar trebui să pot lega conturile mele de
 * strava și de garmin connect», «fiecare își leagă contul lui»): the keys that service gave the site for this one person, and nothing
 * it says about them — no name, no id, no run. Gone with the account.
 */
export const memberConnections = pgTable(
  "member_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: ["strava", "garmin"] }).notNull(),
    /** Sealed with the deployment's secret, so a copy of the database opens nobody's account (`modules/strava/keys.ts`). */
    sealedKeys: text("sealed_keys").notNull(),
    /** Until when one request is changing the keys: the old ones die as the new ones are given, so no second one may try them. */
    renewingUntil: timestamp("renewing_until", { withTimezone: true }),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    /** When the service last took the keys: a link nobody opens is asked about weekly, and goes once the person ended it over there. */
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("member_connections_person_provider_unique").on(t.staffUserId, t.provider), check("member_connections_provider_known", sql`${t.provider} IN ('strava', 'garmin')`)],
);

export type MemberConnection = typeof memberConnections.$inferSelect;
