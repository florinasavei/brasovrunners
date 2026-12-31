import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { staffUsers } from "./staff-users";

/**
 * A member's own account at a running service, linked by them (§1172; the owner, 2026-12-30: «ar trebui să pot lega conturile mele de
 * strava și de garmin connect», «fiecare își leagă contul lui»): the keys that service gave the site for this one person, and nothing
 * it says about them — no name, no run. Gone with the account, and with it whatever hangs on it (`member-watch.ts`).
 */
export const memberConnections = pgTable(
  "member_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: ["strava", "garmin"] }).notNull(),
    /**
     * Sealed with the deployment's secret, so a copy of the database opens nobody's account (`modules/strava/keys.ts`,
     * `modules/watch/keys.ts`). Empty: the service refuses them, and what came from it waits for its person to link again or to unlink (§1175).
     */
    sealedKeys: text("sealed_keys").notNull(),
    /**
     * Who this is over there (§1175): a watch sends its runs by itself, under its maker's own name for the person. Kept as a digest made
     * with the deployment's secret, and nowhere as itself; null for a service that sends nothing.
     */
    providerPerson: text("provider_person"),
    /** Until when one request is at work with the keys: the old ones die as the new ones are given, so no second one may try them. */
    renewingUntil: timestamp("renewing_until", { withTimezone: true }),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    /** When the service last took the keys: a link nobody opens is asked about weekly, and goes once the person ended it over there. */
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("member_connections_person_provider_unique").on(t.staffUserId, t.provider),
    check("member_connections_provider_known", sql`${t.provider} IN ('strava', 'garmin')`),
    // Not unique: one person's watch may be linked from two accounts of theirs, and its runs reach both.
    index("member_connections_provider_person_idx").on(t.provider, t.providerPerson),
  ],
);

export type MemberConnection = typeof memberConnections.$inferSelect;
