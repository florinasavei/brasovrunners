import { sql } from "drizzle-orm";
import { type AnyPgColumn, check, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { locale } from "./locale";
import { memberTiers } from "./member-tiers";

/**
 * The three staff roles of AGENTS.md §10.2. A database enum, so a row with role `SUPERUSER`
 * cannot exist even if application code is bypassed (BR-REQ-060-01).
 */
// `COPYWRITER` since §103; `CONTRIBUTOR` is the volunteer since the same decision. `MEMBER`
// since §524: a club member with a sign-in and no backoffice, placed first (below the volunteer).
export const staffRole = pgEnum("staff_role", ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN", "SUPERADMIN"]);

/**
 * Staff users. AGENTS.md §12.1.
 *
 * One departure from an ordinary allowlist table, recorded in DECISIONS.md §26: the column is
 * nullable. An Administrator invites a colleague by email and role before that person has ever
 * signed in, and until they do there is no Zitadel subject to store. The row is the allowlist
 * entry: no row, no access, whatever Zitadel asserts — an invited-but-unbound row grants
 * nothing, and a bound one is refused the moment it is deleted.
 *
 * No password and no provider token is stored here, ever — Zitadel holds credentials, this
 * table holds only the immutable subject claim it issues once someone signs in.
 *
 * Until the real login exists in a given environment (`STAFF_AUTH_MODE=disabled`), the only
 * writer of `zitadel_subject` is the development staff switcher (AGENTS.md §13.1), whose
 * synthetic subjects are prefixed `dev:` and which refuses to run outside local and test.
 */
export const staffUsers = pgTable(
  "staff_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    /** Zitadel's immutable subject claim, or null until this person first signs in. */
    zitadelSubject: text("zitadel_subject").unique(),

    /**
     * The allowlist key, lowercased. Unique, because two rows for one address is two answers
     * to "what may this person do" and the code would take whichever the database returned
     * first.
     */
    email: text("email").notNull().unique(),

    displayName: text("display_name").notNull(),
    preferredLocale: locale("preferred_locale").notNull().default("ro"),
    role: staffRole("role").notNull(),

    /**
     * The member's level (§811, «Niveluri de membru»): a label and its benefits, never a permission —
     * no role, door or verb reads it. Null is simply «Membru». Given to a `MEMBER` row only (the
     * service refuses the rest); a deleted tier is refused while anyone holds it, `SET NULL` the net.
     */
    memberTierId: uuid("member_tier_id").references((): AnyPgColumn => memberTiers.id, { onDelete: "set null" }),

    /**
     * Their own picture (§1196), beside their name in the members' zone and on their own page; null until they put one. No foreign key,
     * as an event's cover has none (`events.ts`): the two schema files would import each other. `media/references.ts` counts it instead.
     */
    pictureAssetId: uuid("picture_asset_id"),

    /** When an Administrator added this person. The invitation is the row itself. */
    invitedAt: timestamp("invited_at", { withTimezone: true }).notNull().defaultNow(),
    /** First successful sign-in, or null while the invitation is outstanding. */
    firstSignedInAt: timestamp("first_signed_in_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Lowercase at the database as well as in the service: an invitation typed as
    // "Ana@Example.test" and a sign-in asserting "ana@example.test" must be one person, and a
    // second row for the same address would be a second, contradictory permission set.
    check("staff_users_email_is_lowercase", sql`${t.email} = lower(${t.email})`),
    // A subject only ever arrives with a sign-in, and a sign-in only ever arrives with a
    // subject. Either alone means the sign-in path wrote half a row.
    check(
      "staff_users_signed_in_has_subject",
      sql`(${t.zitadelSubject} IS NULL) = (${t.firstSignedInAt} IS NULL)`,
    ),
  ],
);

export type StaffUser = typeof staffUsers.$inferSelect;
