import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { auditLogs } from "@/db/schema/audit-logs";
import { declarationAcceptances } from "@/db/schema/declaration-acceptances";
import { emailActionTokens } from "@/db/schema/email-action-tokens";
import { emailOutbox } from "@/db/schema/email-outbox";
import { eventInvitations } from "@/db/schema/event-invitations";
import { eventCheckpoints } from "@/db/schema/event-checkpoints";
import { eventResults } from "@/db/schema/event-results";
import { eventRsvps, rsvpAskRefusals } from "@/db/schema/event-rsvps";
import { personSessions } from "@/db/schema/person-sessions";
import { eventTodos } from "@/db/schema/event-todos";
import { eventRaceDayItems } from "@/db/schema/race-day-items";
import { eventVolunteerDocuments, eventVolunteerDocumentUploads } from "@/db/schema/event-volunteer-documents";
import { prKitLogoFiles } from "@/db/schema/pr-kit-logo-files";
import { eventVolunteerNotes } from "@/db/schema/event-volunteer-notes";
import { eventVolunteerCategories, eventVolunteerRoles, eventVolunteers } from "@/db/schema/event-volunteers";
import { eventTranslations, events } from "@/db/schema/events";
import { pendingFamilyEntries } from "@/db/schema/family-entries";
import { jobRuns } from "@/db/schema/job-runs";
import {
  legalDocumentNumbering,
  legalDocumentTranslations,
  legalDocuments,
} from "@/db/schema/legal-documents";
import { galleryAlbums, galleryAlbumTranslations, galleryItems, mediaAssets } from "@/db/schema/gallery";
import { groupRunDeclarations } from "@/db/schema/group-run-declarations";
import { pages, pageTranslations } from "@/db/schema/pages";
import { participants } from "@/db/schema/participants";
import { platformSettings } from "@/db/schema/platform-settings";
import { rateLimitBuckets } from "@/db/schema/rate-limit";
import { registrationInterests } from "@/db/schema/registration-interests";
import { registrationNotes } from "@/db/schema/registration-notes";
import { registrationReconfirmations } from "@/db/schema/registration-reconfirmations";
import { eventReserveEntries } from "@/db/schema/event-reserve-entries";
import { eventEliteEntries } from "@/db/schema/event-elite-entries";
import { newsletterSends, newsletterSubscribers, newsletterTokens } from "@/db/schema/newsletter";
import { registrations } from "@/db/schema/registrations";
import { staffTeamAgreementAcceptances, staffTeamAgreementSignInAcceptances } from "@/db/schema/staff-team-agreement-acceptances";
import { staffUsers } from "@/db/schema/staff-users";
import { teamMembers, teamPageBoxes } from "@/db/schema/team";
import { faqQuestions } from "@/db/schema/faq";
import { memberDiscountCodes } from "@/db/schema/member-discount-codes";
import { memberConnections } from "@/db/schema/member-connections";
import { memberProfiles } from "@/db/schema/member-profiles";
import { memberRaces } from "@/db/schema/member-races";
import { memberTiers } from "@/db/schema/member-tiers";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { membershipRequests } from "@/db/schema/membership-requests";
import { trainingEnrolments, trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import { shopOrders, shopProducts, shopProductVariants } from "@/db/schema/shop";
import { unreachableWindows } from "@/db/schema/unreachable-windows";
import { eventVolunteerPlanLinks, eventVolunteerPlanPictures } from "@/db/schema/volunteer-plan";
import { forgetCachedDeadlines } from "@/modules/deadlines/memo";
import { forgetCachedAddressCap } from "@/modules/registrations/address-cap-memo";
import { forgetCachedCalendarRsvpTo } from "@/modules/notifications/domain/calendar-rsvp";
import { migratedPglite } from "./pglite-snapshot";

const schema = {
  auditLogs,
  events,
  eventTranslations,
  participants,
  emailActionTokens,
  emailOutbox,
  staffUsers,
  legalDocuments,
  legalDocumentTranslations,
  registrations,
  declarationAcceptances,
  groupRunDeclarations,
  jobRuns,
  rateLimitBuckets,
  platformSettings,
};
export type TestDatabase = PgliteDatabase<typeof schema>;

/**
 * A disposable PostgreSQL for integration tests.
 *
 * PGlite is real PostgreSQL compiled to WebAssembly, running in this process. That matters:
 * AGENTS.md §20.3 requires integration tests against real PostgreSQL, and an emulation such
 * as `pg-mem` silently accepts SQL that real PostgreSQL rejects — `SELECT ... FOR UPDATE`
 * becomes a no-op there, which would make a capacity test pass while the production
 * behaviour is broken. Here, constraints, enums, transactions and MVCC are the genuine
 * article, and the same migrations that run against Neon run here.
 *
 * THE LIMIT, AND IT IS A HARD ONE. PGlite is single-connection, so it cannot express two
 * transactions racing each other. Every concurrency requirement — BR-REQ-034-02 (twenty
 * simultaneous confirmations against one free place), BR-REQ-034-03, parallel waiting-list
 * promotion — MUST run against a real PostgreSQL server, not this. Writing those against
 * PGlite would produce a green suite and an overbooked event.
 *
 * When that work starts, add Docker or Testcontainers alongside this helper rather than
 * replacing it: these tests are fast and need no daemon, which is worth keeping.
 */
export async function createTestDatabase(): Promise<{
  db: TestDatabase;
  close: () => Promise<void>;
}> {
  // Every migration already applied, loaded from the run's snapshot (`pglite-snapshot.ts`) rather than run again here.
  const client = await migratedPglite();
  const db = drizzle(client, { schema });

  // A fresh database has no deadlines row: nothing memoized from another database may answer for it.
  forgetCachedDeadlines();
  forgetCachedAddressCap();
  forgetCachedCalendarRsvpTo();

  return {
    db,
    close: async () => {
      await client.close();
    },
  };
}

/** Truncate every table so one test cannot see another's rows. Children before parents. */
export async function resetTables(db: TestDatabase): Promise<void> {
  // The club's deadlines are memoized per process (§377); a test that set them must not leave
  // its numbers to the next test's empty database. The same for the limit per address (§389).
  forgetCachedDeadlines();
  forgetCachedAddressCap();
  forgetCachedCalendarRsvpTo();
  await db.delete(auditLogs);
  await db.delete(declarationAcceptances);
  // The team's undertaking accepted (§1006), and at every sign-in since §1026: its version is RESTRICT, so before the legal
  // documents; both cascade from their staff row.
  await db.delete(staffTeamAgreementAcceptances);
  await db.delete(staffTeamAgreementSignInAcceptances);
  // A group run's self-declarations (§393) reference the event and the legal version: before both.
  await db.delete(groupRunDeclarations);
  // Another person waiting for the address's confirmation (§446): it points at a token and a registration.
  await db.delete(pendingFamilyEntries);
  await db.delete(emailActionTokens);
  // The invitations by email (§647): they reference the event, the address and the staff; their links went above.
  await db.delete(eventInvitations);
  await db.delete(emailOutbox);
  // «Echipa»'s cards (§459) reference a photo: before the assets. The page's boxes (§691) reference only staff rows.
  await db.delete(teamMembers);
  await db.delete(teamPageBoxes);
  // «Întrebări frecvente»'s questions (§525) reference only staff rows.
  await db.delete(faqQuestions);
  // «PR Kit»'s private logo (§1097) references only staff rows.
  await db.delete(prKitLogoFiles);
  // The members' discount codes (§552) reference only staff rows.
  await db.delete(memberDiscountCodes);
  // A membership request (§1165) points at a level alone.
  await db.delete(membershipRequests);
  // The member tiers (§811): staff rows point at them with SET NULL, so they go with the codes, before the staff.
  await db.delete(memberTiers);
  // The members' races (§1162): they reference an event and a staff row, both cascading or let go; named like the rest.
  await db.delete(memberRaces);
  // …the page made of them (§1176),
  await db.delete(memberProfiles);
  // …and the workouts they put in themselves (§1171), a staff row's own.
  await db.delete(memberWorkouts);
  // …and the accounts of theirs they linked (§1172).
  await db.delete(memberConnections);
  // The training plans (§1162): the plan outlives its coach's account (SET NULL), so nothing goes with the staff by itself.
  await db.delete(trainingLogs);
  await db.delete(trainingEnrolments);
  await db.delete(trainingWorkouts);
  await db.delete(trainingPlans);
  // The members' shop (§683): orders name a variant and a product; products reference a photo — all before the assets.
  await db.delete(shopOrders);
  await db.delete(shopProductVariants);
  await db.delete(shopProducts);
  // «Poze și hărți» of the volunteers' plan (§978): its pictures reference an event and an asset, its links an event —
  // both cascade, and are named here before the assets and the events like the other children.
  await db.delete(eventVolunteerPlanPictures);
  await db.delete(eventVolunteerPlanLinks);
  // The gallery: items, then albums (which the cover references), then the assets.
  await db.delete(galleryItems);
  await db.delete(galleryAlbumTranslations);
  await db.delete(galleryAlbums);
  await db.delete(mediaAssets);
  // An event's results (§808) cascade from it and point at its registrations: before both.
  await db.delete(eventResults);
  // The answers «Vin!» (§811) cascade from their event, their links from them; the remembered browsers reference nothing.
  await db.delete(eventRsvps);
  // The refusals of the «Vii?» question (§823) reference nothing: an address and a series' key.
  await db.delete(rsvpAskRefusals);
  await db.delete(personSessions);
  // An event's own to-dos (§749) cascade from it; deleted first like the translations.
  await db.delete(eventTodos);
  // «Lucruri de adus» (§979) cascade from their event; deleted first like the to-dos.
  await db.delete(eventRaceDayItems);
  // An event's volunteers (§754) cascade from it, and their role is `RESTRICT`: the people first, then the roles.
  // Their internal notes and their signed agreements (§998, and an upload left half-sent) cascade from them; named first like the other children.
  await db.delete(eventVolunteerNotes);
  await db.delete(eventVolunteerDocumentUploads);
  await db.delete(eventVolunteerDocuments);
  await db.delete(eventVolunteers);
  await db.delete(eventVolunteerRoles);
  // Their categories (§774) cascade from the event too, and the roles reference them: after the roles.
  await db.delete(eventVolunteerCategories);
  // The route's checkpoints (§757) cascade from the event too.
  await db.delete(eventCheckpoints);
  await db.delete(eventTranslations);
  // `registrations` references `events`, and `events.declaration_document_id` references
  // `legal_documents`, so registrations must go before events, and events before legal
  // documents — the reverse of the order either child appears in the schema files.
  // The internal notes (§777) cascade from their registration; named first like the other children, so the list says what owns what.
  await db.delete(registrationNotes);
  // The asks of «Cere reconfirmarea» cascade from their registration and their event; named first likewise.
  await db.delete(registrationReconfirmations);
  // The internal waiting list (§854) cascades from its event; emptied here like the event's other children.
  await db.delete(eventReserveEntries);
  // The elite list (§895) cascades from its event too; emptied here likewise.
  await db.delete(eventEliteEntries);
  await db.delete(registrations);
  // The "tell me when registration opens" addresses (§146) cascade from their event; deleted
  // first for the same reason as the translations above.
  await db.delete(registrationInterests);
  // The newsletter (§445): its sends reference events and staff (both ON DELETE SET NULL), its links
  // cascade from the subscriber — all three emptied before the rows they name.
  await db.delete(newsletterSends);
  await db.delete(newsletterTokens);
  await db.delete(newsletterSubscribers);
  await db.delete(events);
  await db.delete(legalDocumentTranslations);
  await db.delete(legalDocuments);
  // The retired version numbers (`DECISIONS.md` §151). No foreign key to `legal_documents` —
  // the whole point is that it survives the row — so it has to be truncated explicitly, or a
  // test that deletes version 3 leaves the next test's first draft starting at version 4.
  await db.delete(legalDocumentNumbering);
  // Standing pages (BR-REQ-050-03). Translations cascade from their page, but deleting them
  // first keeps this list saying what owns what, like the events pair above.
  await db.delete(pageTranslations);
  await db.delete(pages);
  await db.delete(participants);
  await db.delete(jobRuns);
  // The unreachable windows (§657): ids, instants and counts, referencing nothing.
  await db.delete(unreachableWindows);
  await db.delete(rateLimitBuckets);
  await db.delete(platformSettings);
  // Last: events, translations and legal documents reference staff users, and although the
  // foreign keys are ON DELETE SET NULL, deleting the parents first keeps the order honest
  // about what owns what.
  await db.delete(staffUsers);
}
