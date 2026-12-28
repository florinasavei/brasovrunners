import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { declarationAcceptances } from "@/db/schema/declaration-acceptances";
import { events, eventTranslations } from "@/db/schema/events";
import { groupRunDeclarations } from "@/db/schema/group-run-declarations";
import { legalDocuments } from "@/db/schema/legal-documents";
import { registrations } from "@/db/schema/registrations";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { type Locale, routing } from "@/i18n/routing";
import { canReadRegistrations } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import type { SignedDeclarationRow } from "./domain/declarations";

/*
  «Documente legale» → «Declarații semnate» (§1154), the read: every signed declaration the club holds — each registration's newest
  acceptance (the one its PDF prints, `registrations/signed-declaration.ts#findSignedDeclaration`) and every group run's — for whoever
  reads the registrations (§289, asserted here as on the page, BR-REQ-060-01).

  **Two queries, whatever their number**, and the page filters, sorts and pages what they return: a few hundred short rows a year, a
  race's deleted with its registration three years after it (`jobs/retention.ts`), on a page opened a few times a year. Only the page's
  own rows reach the browser.

  A test registration is no evidence of anything and is left out (§30), as the event's own bundle leaves it out. **No identity
  document, address or IP is selected**: no page built on this read can print one. Reading only — the trail is written where a
  declaration is read whole, by the PDF's routes (§324, §393).
*/

type Actor = Pick<StaffUser, "id" | "role">;

/** The event's title in the reader's language and in the default one, each under its own name in the one statement. */
const shown = alias(eventTranslations, "declaration_event_title");
const named = alias(eventTranslations, "declaration_event_series_title");
/** Who recorded a paper declaration (BR-REQ-037-07). */
const recordedBy = alias(staffUsers, "declaration_recorded_by");

const EVENT = { id: events.id, type: events.type, title: shown.title, seriesTitle: named.title, startsAt: events.startsAt, timezone: events.timezone };

/** Every signed declaration of the club, in no particular order: the page sorts them (`domain/declarations.ts`). */
export async function readSignedDeclarations<T extends Record<string, unknown>>(db: Database<T>, actor: Actor, locale: Locale): Promise<SignedDeclarationRow[]> {
  if (!canReadRegistrations(actor.role)) throw new DomainError("FORBIDDEN", `role ${actor.role} may not read the signed declarations`);
  const [registered, groupRuns] = await Promise.all([
    db
      .selectDistinctOn([declarationAcceptances.registrationId], {
        id: declarationAcceptances.registrationId,
        status: registrations.status,
        registeredName: registrations.registeredName,
        guardianName: registrations.guardianName,
        typedName: declarationAcceptances.typedName,
        minorTypedName: declarationAcceptances.minorTypedName,
        signedAt: declarationAcceptances.acceptedAt,
        documentId: declarationAcceptances.legalDocumentId,
        documentKey: legalDocuments.key,
        version: declarationAcceptances.declarationVersion,
        textHash: declarationAcceptances.textHash,
        method: declarationAcceptances.method,
        recordedByName: recordedBy.displayName,
        event: EVENT,
      })
      .from(declarationAcceptances)
      .innerJoin(registrations, eq(registrations.id, declarationAcceptances.registrationId))
      .innerJoin(legalDocuments, eq(legalDocuments.id, declarationAcceptances.legalDocumentId))
      .innerJoin(events, eq(events.id, registrations.eventId))
      .leftJoin(shown, and(eq(shown.eventId, events.id), eq(shown.locale, locale)))
      .leftJoin(named, and(eq(named.eventId, events.id), eq(named.locale, routing.defaultLocale)))
      .leftJoin(recordedBy, eq(recordedBy.id, declarationAcceptances.attestedByStaffUserId))
      .where(eq(registrations.kind, "REAL"))
      .orderBy(declarationAcceptances.registrationId, desc(declarationAcceptances.acceptedAt), desc(declarationAcceptances.createdAt)),
    db
      .select({
        id: groupRunDeclarations.id,
        typedName: groupRunDeclarations.typedName,
        minorTypedName: groupRunDeclarations.minorTypedName,
        signedAt: groupRunDeclarations.acceptedAt,
        documentId: groupRunDeclarations.legalDocumentId,
        documentKey: legalDocuments.key,
        version: groupRunDeclarations.declarationVersion,
        textHash: groupRunDeclarations.textHash,
        seriesKey: groupRunDeclarations.seriesKey,
        event: EVENT,
      })
      .from(groupRunDeclarations)
      .innerJoin(legalDocuments, eq(legalDocuments.id, groupRunDeclarations.legalDocumentId))
      .innerJoin(events, eq(events.id, groupRunDeclarations.eventId))
      .leftJoin(shown, and(eq(shown.eventId, events.id), eq(shown.locale, locale)))
      .leftJoin(named, and(eq(named.eventId, events.id), eq(named.locale, routing.defaultLocale))),
  ]);
  return [
    ...registered.map(({ registeredName, guardianName, typedName, minorTypedName, method, ...row }): SignedDeclarationRow => ({
      ...row,
      source: "registration",
      name: registeredName,
      // The parent who signed: beside the minor's own signature (§330), or alone, as before two were asked (§108).
      guardian: minorTypedName !== null || guardianName !== null ? typedName : null,
      paper: method === "PAPER",
      series: false,
    })),
    ...groupRuns.map(({ typedName, minorTypedName, seriesKey, ...row }): SignedDeclarationRow => ({
      ...row,
      source: "groupRun",
      // A minor's is listed under the minor's own name, the parent beside it (§769), as the run's own fold lists it.
      name: minorTypedName ?? typedName,
      guardian: minorTypedName === null ? null : typedName,
      paper: false,
      recordedByName: null,
      status: null,
      series: seriesKey !== null,
    })),
  ];
}
