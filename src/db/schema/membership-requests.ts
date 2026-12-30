import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { locale } from "./locale";
import { memberTiers } from "./member-tiers";

/**
 * «Vreau să fiu membru» (§1165; the owner, 2026-12-30): somebody who proved their address at the members' sign-in and asks the
 * club for a member's account. **A row is a request still waiting**: approving it writes the `staff_users` row and deletes this
 * one, declining it or taking it back deletes it too — nothing of a person the club said no to is kept. It opens nothing: no
 * door reads this table but the page that shows the person their own request.
 */
export const membershipRequests = pgTable(
  "membership_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The address the sign-in proved, lowercased as on `staff_users`: one request per address. */
    email: text("email").notNull().unique(),
    displayName: text("display_name").notNull(),
    preferredLocale: locale("preferred_locale").notNull().default("ro"),
    /** The level the person picked; null is «clubul alege». The Administrator may give another. */
    memberTierId: uuid("member_tier_id").references(() => memberTiers.id, { onDelete: "set null" }),
    /** The line about themselves, for the Administrator who decides. */
    about: text("about"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("membership_requests_email_is_lowercase", sql`${t.email} = lower(${t.email})`),
    check("membership_requests_name_present", sql`length(btrim(${t.displayName})) > 0`),
    check("membership_requests_name_short", sql`char_length(${t.displayName}) <= 200`),
    check("membership_requests_about_short", sql`${t.about} IS NULL OR char_length(${t.about}) <= 500`),
    index("membership_requests_created_idx").on(t.createdAt),
  ],
);

export type MembershipRequest = typeof membershipRequests.$inferSelect;
