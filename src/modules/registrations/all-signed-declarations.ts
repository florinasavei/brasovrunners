import { aliasedTable, and, desc, eq, gt, notExists, or, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { declarationAcceptances } from "@/db/schema/declaration-acceptances";
import { eventTranslations } from "@/db/schema/events";
import { groupRunDeclarations } from "@/db/schema/group-run-declarations";
import { registrations } from "@/db/schema/registrations";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import type { Locale } from "@/i18n/routing";
import { canReadRegistrations } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";

/**
 * «Declarații semnate» (§NNN): every signed declaration of the club in one list, newest first — a registration's
 * (`declaration_acceptances`) and a group run's (`group_run_declarations`), each with its event and when it was signed.
 *
 * A registration shows its latest signature, the one its confirmation rests on and its PDF prints (§12.7); a series' signature
 * is one line, under the date it was signed on (§523). Never a `TEST` registration's (§12.6). A name, an event and a moment
 * only: the identity document and the address stay in the PDF, whose own route asserts the role again and writes the trail.
 */
export type SignedDeclarationLine = {
  kind: "registration" | "groupRun";
  id: string;
  eventId: string;
  registrationId: string | null;
  /** Whose declaration it is: the minor's own name when a parent signed beside them (§330, §769). */
  name: string;
  /** The parent or guardian who declared for a minor; null for an adult. */
  parentName: string | null;
  eventTitle: string | null;
  acceptedAt: Date;
  version: number;
  /** Signed on paper at the desk (§67), recorded by a member of staff. */
  paper: boolean;
  /** Covers every date of the run (§523). */
  series: boolean;
};

/** A name as it is searched: lower case, without Romanian diacritics, in both spellings of ș and ț. */
const folded = (value: unknown) => sql`translate(lower(${value}), 'ăâîșşțţ', 'aaisstt')`;

export async function listAllSignedDeclarations<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: Pick<StaffUser, "role">,
  options: { locale: Locale; name?: string; limit: number; offset: number },
): Promise<{ rows: SignedDeclarationLine[]; total: number }> {
  if (!canReadRegistrations(actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not read the signed declarations`);
  }
  // `strpos`, never LIKE: what somebody types is text, not a pattern.
  const search = options.name?.trim();
  const named = (typed: unknown, minor: unknown) =>
    search ? sql`strpos(${folded(sql`concat_ws(' ', ${minor}, ${typed})`)}, ${folded(sql`${search}::text`)}) > 0` : undefined;

  // The latest signature of its registration: none after it, the id breaking a tie.
  const later = aliasedTable(declarationAcceptances, "later");
  const isLatest = notExists(
    db
      .select({ one: sql`1` })
      .from(later)
      .where(
        and(
          eq(later.registrationId, declarationAcceptances.registrationId),
          or(gt(later.acceptedAt, declarationAcceptances.acceptedAt), and(eq(later.acceptedAt, declarationAcceptances.acceptedAt), gt(later.id, declarationAcceptances.id))),
        ),
      ),
  );
  const ofRegistrations = db
    .select({
      kind: sql<"registration" | "groupRun">`'registration'`.as("kind"),
      id: sql<string>`${declarationAcceptances.id}`.as("id"),
      eventId: sql<string>`${registrations.eventId}`.as("event_id"),
      registrationId: sql<string | null>`${declarationAcceptances.registrationId}`.as("registration_id"),
      name: sql<string>`coalesce(${declarationAcceptances.minorTypedName}, ${declarationAcceptances.typedName})`.as("name"),
      parentName: sql<string | null>`case when ${declarationAcceptances.minorTypedName} is not null then ${declarationAcceptances.typedName} end`.as("parent_name"),
      eventTitle: sql<string | null>`${eventTranslations.title}`.as("event_title"),
      acceptedAt: sql<Date>`${declarationAcceptances.acceptedAt}`.mapWith(declarationAcceptances.acceptedAt).as("accepted_at"),
      version: sql<number>`${declarationAcceptances.declarationVersion}`.as("version"),
      paper: sql<boolean>`${declarationAcceptances.method} = 'PAPER'`.as("paper"),
      series: sql<boolean>`false`.as("series"),
    })
    .from(declarationAcceptances)
    .innerJoin(registrations, eq(registrations.id, declarationAcceptances.registrationId))
    .leftJoin(eventTranslations, and(eq(eventTranslations.eventId, registrations.eventId), eq(eventTranslations.locale, options.locale)))
    .where(and(isLatest, eq(registrations.kind, "REAL"), named(declarationAcceptances.typedName, declarationAcceptances.minorTypedName)));

  const ofGroupRuns = db
    .select({
      kind: sql<"registration" | "groupRun">`'groupRun'`.as("kind"),
      id: sql<string>`${groupRunDeclarations.id}`.as("id"),
      eventId: sql<string>`${groupRunDeclarations.eventId}`.as("event_id"),
      registrationId: sql<string | null>`null::uuid`.as("registration_id"),
      name: sql<string>`coalesce(${groupRunDeclarations.minorTypedName}, ${groupRunDeclarations.typedName})`.as("name"),
      parentName: sql<string | null>`case when ${groupRunDeclarations.minorTypedName} is not null then ${groupRunDeclarations.typedName} end`.as("parent_name"),
      eventTitle: sql<string | null>`${eventTranslations.title}`.as("event_title"),
      acceptedAt: sql<Date>`${groupRunDeclarations.acceptedAt}`.mapWith(groupRunDeclarations.acceptedAt).as("accepted_at"),
      version: sql<number>`${groupRunDeclarations.declarationVersion}`.as("version"),
      paper: sql<boolean>`false`.as("paper"),
      series: sql<boolean>`${groupRunDeclarations.seriesKey} is not null`.as("series"),
    })
    .from(groupRunDeclarations)
    .leftJoin(eventTranslations, and(eq(eventTranslations.eventId, groupRunDeclarations.eventId), eq(eventTranslations.locale, options.locale)))
    .where(named(groupRunDeclarations.typedName, groupRunDeclarations.minorTypedName));

  const both = unionAll(ofRegistrations, ofGroupRuns).as("signed");
  const [rows, [count]] = await Promise.all([
    db.select().from(both).orderBy(desc(both.acceptedAt), both.name, both.id).limit(options.limit).offset(options.offset),
    db.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(both),
  ]);
  return { rows, total: count?.total ?? 0 };
}
