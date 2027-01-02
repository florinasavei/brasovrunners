import { and, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { declarationAcceptances } from "@/db/schema/declaration-acceptances";
import { events } from "@/db/schema/events";
import { eventRaffleEntries } from "@/db/schema/event-raffle-entries";
import { eventVolunteers } from "@/db/schema/event-volunteers";
import { groupRunDeclarations } from "@/db/schema/group-run-declarations";
import {
  legalDocumentNumbering,
  legalDocumentTranslations,
  legalDocuments,
  type LegalDocumentKey,
} from "@/db/schema/legal-documents";
import { registrations } from "@/db/schema/registrations";
import { staffTeamAgreementAcceptances, staffTeamAgreementSignInAcceptances } from "@/db/schema/staff-team-agreement-acceptances";
import { staffUsers } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { routing, type Locale } from "@/i18n/routing";
import type { LegalDocumentTranslationInput } from "./domain/content-hash";
import { GROUP_RUN_DECLARATION_KEYS, type GroupRunDeclarationKey, raceDeclarationKeysFor, RACE_DECLARATION_KEYS } from "./domain/keys";
import {
  asksForMinorSignature,
  describesEventInvitations,
  describesFeedbackForms,
  describesFeedbackFormsNamed,
  describesFeedbackSafetyGmail,
  describesRelayQueue,
  describesRaffle,
  describesStravaLink,
  describesStravaSports,
  describesStravaWriting,
  describesGarminLink,
  describesRunnerProfile,
  describesWantedRaces,
  describesProfileWorkouts,
  describesMemberPicture,
  describesMembersShop,
  describesMemberRaces,
  describesMemberWorkouts,
  describesOwnWorkoutsSeen,
  describesMembershipRequests,
  describesTrainingPlans,
  describesVolunteerAgreement,
  describesVolunteerMinors,
  describesVolunteerProfile,
  namesVolunteerGuardian,
  namesVolunteerRoleChoices,
  describesVolunteers,
  describesVolunteersList,
  describesListNumbers,
  describesGmailFallback,
  describesListSocials,
  describesListStates,
  describesNewsletter,
  describesPromotionalMaterials,
  describesPromotionalMaterialsShared,
  describesAdRsvp,
  describesSiteStatistics,
  describesSiteVisits,
  describesVisitPlaces,
  describesResults,
  describesResultsByNumber,
  describesResultsNameAsk,
  describesRsvp,
  describesRsvpAsk,
  describesRsvpAskAnswerers,
  describesRsvpMember,
  describesTeamPage,
  describesMembersSignIn,
  MINIMUM_AGE_MERGE_FIELD,
  mergeFieldsIn,
  namesGroupRunMinor,
} from "./domain/merge-fields";
import { describesRefusal } from "./domain/refusal-clause";

/**
 * Reading and writing `legal_documents`/`legal_document_translations` (AGENTS.md §12.5).
 *
 * There is no update function here, on purpose. A version referenced by an acceptance is
 * immutable (§12.5), and nothing in this module ever changes a row once inserted — the only
 * writers are `service.ts`'s seed path and, eventually, whoever authors the migration that
 * records the club's real approved wording. There is no path from a request handler to a write
 * here at all, which is what makes "no CMS screen edits legal text" true structurally rather
 * than by review.
 */

export type CurrentLegalDocument = {
  id: string;
  key: LegalDocumentKey;
  version: number;
  effectiveAt: Date;
  contentSha256: string;
  locale: Locale;
  title: string;
  body: unknown;
};

/**
 * The version of `key` that is current for `locale` at `now` — the highest `version` that is
 * approved, not withdrawn, and whose `effective_at` has passed (§12.5: "resolved by
 * `effective_at`").
 *
 * Used both by the public legal routes and by registration (BR-REQ-053-01: registration
 * refuses when this returns nothing).
 *
 * `withdrawn_at IS NULL` is what makes withdrawal mean anything: a withdrawn version keeps its
 * row, its number and its words, and stops being offered anywhere. It can never be the version
 * this returns *today* — the one in force is refused withdrawal — but it can be one the club
 * approved ahead of its effective date and thought better of, which without this filter would
 * quietly become the public text on the day it was dated for.
 */
export async function findCurrentApprovedDocument<T extends Record<string, unknown>>(
  db: Database<T>,
  key: LegalDocumentKey,
  locale: Locale,
  now: Date,
): Promise<CurrentLegalDocument | undefined> {
  const [row] = await db
    .select({
      id: legalDocuments.id,
      key: legalDocuments.key,
      version: legalDocuments.version,
      effectiveAt: legalDocuments.effectiveAt,
      contentSha256: legalDocuments.contentSha256,
      title: legalDocumentTranslations.title,
      body: legalDocumentTranslations.bodyJson,
    })
    .from(legalDocuments)
    .innerJoin(
      legalDocumentTranslations,
      and(
        eq(legalDocumentTranslations.legalDocumentId, legalDocuments.id),
        eq(legalDocumentTranslations.locale, locale),
      ),
    )
    .where(
      and(
        eq(legalDocuments.key, key),
        eq(legalDocuments.isApproved, true),
        isNull(legalDocuments.withdrawnAt),
        lte(legalDocuments.effectiveAt, now),
      ),
    )
    .orderBy(desc(legalDocuments.version))
    .limit(1);

  return row ? { ...row, locale } : undefined;
}

/**
 * The declaration a race's participant signs (§515): the text in force of the event's kind — trail
 * or road, by the version the organizer picked, else by the course (`raceDeclarationKeysFor`) — and
 * the trail text while a road race has no road text approved. Every place that shows, signs, prints
 * or asks about a race's declaration reads it here, so the page, the signature, the paper and the
 * desk cannot name two different texts. Undefined while nothing is in force, as
 * `findCurrentApprovedDocument` is, and for an event id that does not exist the trail text's
 * answer — the one text every race may fall back to.
 */
export async function findEventDeclaration<T extends Record<string, unknown>>(
  db: Database<T>,
  eventId: string,
  locale: Locale,
  now: Date,
): Promise<CurrentLegalDocument | undefined> {
  const [event] = await db
    .select({ surface: events.surface, chosenKey: legalDocuments.key })
    .from(events)
    .leftJoin(legalDocuments, eq(legalDocuments.id, events.declarationDocumentId))
    .where(eq(events.id, eventId))
    .limit(1);
  for (const key of raceDeclarationKeysFor({ surface: event?.surface ?? null, chosenKey: event?.chosenKey ?? null })) {
    const document = await findCurrentApprovedDocument(db, key, locale, now);
    if (document) return document;
  }
  return undefined;
}

/**
 * Whether the declaration in effect in `locale` asks a minor to sign beside the parent, with the
 * minor's own document (§330, `asksForMinorSignature`) — false while no declaration is approved,
 * since then nothing is signed at all.
 *
 * For the screens that say what a minor's paper must carry before the press (the desk, the
 * registration's page, the event's printable form): they ask the text in the registration's
 * language, the one `signDeclaration` and the paper confirmation bind to, so the sentence and what
 * the press records agree. With the event, its own declaration (§515, `findEventDeclaration`);
 * without one — a list whose rows span events — the trail text, which every race falls back to and
 * which, from the platform's templates, asks exactly what the road text asks.
 */
export async function declarationAsksMinorToSign<T extends Record<string, unknown>>(
  db: Database<T>,
  locale: Locale,
  now: Date,
  eventId?: string,
): Promise<boolean> {
  const document = eventId
    ? await findEventDeclaration(db, eventId, locale, now)
    : await findCurrentApprovedDocument(db, "EVENT_DECLARATION", locale, now);
  return document ? asksForMinorSignature(document.body) : false;
}

/**
 * Whether the club has an approved group-run declaration in force for each surface (§393) — what
 * the editor's "Declarație opțională pe propria răspundere" asks before it lets itself be ticked —
 * and, since §448, the version it names as the text in force, or null for none. Asked in Romanian:
 * both languages are required before a version can be approved (§46).
 */
export async function groupRunDeclarationsInForce<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
): Promise<Record<"ASPHALT" | "TRAIL", { version: number } | null>> {
  const [asphalt, trail] = await Promise.all([
    findCurrentApprovedDocument(db, "GROUP_RUN_DECLARATION_ASPHALT", "ro", now),
    findCurrentApprovedDocument(db, "GROUP_RUN_DECLARATION_TRAIL", "ro", now),
  ]);
  return { ASPHALT: asphalt ? { version: asphalt.version } : null, TRAIL: trail ? { version: trail.version } : null };
}

/**
 * Whether both race declarations (§515) have a version in force, in every language, written from
 * the platform's shared body — the one that states the event's minimum age through `{{minimumAge}}`
 * and has no under-14 flow. What `/admin/tasks` asks for its «Declarațiile de concurs» row; false
 * while either kind has none, which for the road text means its races sign the trail one.
 */
export async function raceDeclarationsCurrent<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const texts = await Promise.all(
    RACE_DECLARATION_KEYS.flatMap((key) => routing.locales.map((locale) => findCurrentApprovedDocument(db, key, locale, now))),
  );
  return texts.every((document) => document !== undefined && mergeFieldsIn(document.body).has(MINIMUM_AGE_MERGE_FIELD));
}

/**
 * Whether the group-run declarations in force say what they cover (§523): every approved group-run
 * text in force, in every language, names `{{series}}` — the platform's series sentence and one-off
 * sentence, written for one signature per series. Null while no group-run text is in force (the
 * editor asks for approving one, §393); false while one in force is older. What `/admin/tasks` asks
 * for its «Declarațiile alergărilor de grup: o semnătură pe serie» row.
 */
export async function groupRunDeclarationsSeriesCurrent<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean | null> {
  const texts = await Promise.all(
    GROUP_RUN_DECLARATION_KEYS.flatMap((key) => routing.locales.map((locale) => findCurrentApprovedDocument(db, key, locale, now))),
  );
  const inForce = texts.filter((document) => document !== undefined);
  if (inForce.length === 0) return null;
  return inForce.every((document) => mergeFieldsIn(document.body).has("series"));
}

/**
 * Whether the group-run declaration of one kind that is in force names the minor's paragraph (§769,
 * `namesGroupRunMinor`) in every language: the gate of the signing page's «Semnez pentru un minor» and of the
 * service's acceptance of it, as the race's second signature waits on `asksForMinorSignature` (§330), and the
 * privacy-notice markers on `describesListNumbers` (§613). Every language, because the page is signed in the
 * language it is read in and a tick offered in one language only would hand half its visitors a text without
 * the minor's paragraph. The run's own minimum age is the caller's second question (`groupRunTakesMinors`).
 */
export async function groupRunMinorPathOffered<T extends Record<string, unknown>>(db: Database<T>, key: GroupRunDeclarationKey, now: Date): Promise<boolean> {
  const versions = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, key, locale, now)));
  return versions.every((version) => version !== undefined && namesGroupRunMinor(version.body));
}

/**
 * Whether every group-run declaration in force names the minor's paragraph (§769), in every language: what
 * `/admin/tasks`' row `groupRunMinorText` reads. Null while none is in force (the editor asks for approving
 * one, §393); false while one in force is older and so offers no tick. Nothing waits on it beyond the tick.
 */
export async function groupRunDeclarationsNameMinor<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean | null> {
  const texts = await Promise.all(
    GROUP_RUN_DECLARATION_KEYS.flatMap((key) => routing.locales.map((locale) => findCurrentApprovedDocument(db, key, locale, now))),
  );
  const inForce = texts.filter((document) => document !== undefined);
  if (inForce.length === 0) return null;
  return inForce.every((document) => namesGroupRunMinor(document.body));
}

/** `declarationAsksMinorToSign` for each language, for a list whose rows are in either (§330). */
export async function declarationAsksMinorToSignByLocale<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
  eventId?: string,
): Promise<Record<Locale, boolean>> {
  const [ro, en] = await Promise.all([declarationAsksMinorToSign(db, "ro", now, eventId), declarationAsksMinorToSign(db, "en", now, eventId)]);
  return { ro, en };
}

/**
 * `declarationAsksMinorToSignByLocale` for each event of a list whose rows span events (the
 * registrations list, §515): each race signs its own kind of declaration, trail or road
 * (`findEventDeclaration`), and the two approved texts may ask differently — so each row reads its
 * own event's answer, never the trail text's on behalf of every race. One read per distinct event.
 */
export async function declarationAsksMinorToSignByEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
  eventIds: readonly string[],
): Promise<Record<string, Record<Locale, boolean>>> {
  const distinct = [...new Set(eventIds)];
  const answers = await Promise.all(distinct.map((eventId) => declarationAsksMinorToSignByLocale(db, now, eventId)));
  return Object.fromEntries(distinct.map((eventId, index) => [eventId, answers[index]]));
}

/**
 * Whether the privacy notice in force describes the public list's states (§396,
 * `describesListStates`) — in **every** language, because the list is one list: a runner who
 * registered in English was told what the English notice says, and a state shown beside their
 * name must be one that notice describes. False while no notice is approved, as it must be.
 *
 * For the backoffice (`/admin/legal`, `/admin/tasks`); a public page asks the same question
 * through the public cache (`public-cache/reads.ts#cachedListStatesDisclosed`).
 */
export async function noticeDescribesListStates<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesListStates(notice.body));
}

/**
 * Whether the privacy notice in force describes the socials beside a name on the public list
 * (§500, `describesListSocials`) — in every language, like `noticeDescribesListStates`. For
 * `/admin/tasks`; a public page asks through the public cache (`cachedListSocialsDisclosed`).
 */
export async function noticeDescribesListSocials<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesListSocials(notice.body));
}

/**
 * Whether the privacy notice in force describes the race number beside a confirmed name on the
 * public list (§613, `describesListNumbers`) — in every language, like `noticeDescribesListStates`.
 * For `/admin/tasks`; a public page asks through the public cache (`cachedListNumbersDisclosed`).
 */
export async function noticeDescribesListNumbers<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesListNumbers(notice.body));
}

/**
 * Whether the privacy notice in force describes the club's invitations by email (§647,
 * `describesEventInvitations`) — in every language, like `noticeDescribesListNumbers`. For `/admin/tasks`.
 */
export async function noticeDescribesEventInvitations<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesEventInvitations(notice.body));
}

/**
 * Whether the privacy notice in force describes «Spune-ne ceva» (§676, `describesFeedbackForms`) — in
 * every language, like `noticeDescribesNewsletter`: one door serves both, and a person in either was
 * told only what their language's notice says. For `/admin/tasks` and the email that links the form;
 * a public page asks through the public cache (`cachedFeedbackFormsDescribed`).
 */
export async function noticeDescribesFeedbackForms<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesFeedbackForms(notice.body));
}

/**
 * Whether the privacy notice in force describes «Spune-ne ceva»'s named mode (§678,
 * `describesFeedbackFormsNamed`) — in every language, like `noticeDescribesFeedbackForms`. For the
 * action, which reads every post as anonymous until it does, and `/admin/tasks`; the page asks
 * through the public cache (`cachedFeedbackFormsNamedDescribed`).
 */
export async function noticeDescribesFeedbackFormsNamed<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesFeedbackFormsNamed(notice.body));
}

/**
 * Whether the privacy notice in force says Girl Zone's messages may leave by the club's Gmail (§772,
 * `describesFeedbackSafetyGmail`) — in every language, like `noticeDescribesFeedbackFormsNamed`. For the
 * save that chooses the road, the action that sends by it and `/admin/tasks`; the page asks through the
 * public cache (`cachedFeedbackSafetyGmailDescribed`).
 */
export async function noticeDescribesFeedbackSafetyGmail<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesFeedbackSafetyGmail(notice.body));
}

/**
 * Whether the privacy notice in force says a visitor's message waits in a queue until it leaves (§778,
 * `describesRelayQueue`) — in every language. Only `/admin/tasks`' row `relayQueueNotice` reads it: the queue itself is not gated.
 */
export async function noticeDescribesRelayQueue<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRelayQueue(notice.body));
}

/**
 * Whether the privacy notice in force describes the members' shop (§683, `describesMembersShop`) — in
 * every language, like `noticeDescribesFeedbackForms`: one shop serves both, and a member in either was
 * told only what their language's notice says. For the members' zone (drawn per request, behind the
 * account, never cached), the order action and `/admin/tasks`.
 */
export async function noticeDescribesMembersShop<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesMembersShop(notice.body));
}

/**
 * Whether the privacy notice in force describes the training plans (§1162, `describesTrainingPlans`) — in every language, like
 * `noticeDescribesMembersShop`. For the members' zone's tab and for joining a plan, asked again at the press.
 */
export async function noticeDescribesTrainingPlans<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesTrainingPlans(notice.body));
}

/** The same for the members' races (§1162, `describesMemberRaces`): the zone's tab, and every save, asked again at the press. */
export async function noticeDescribesMemberRaces<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesMemberRaces(notice.body));
}

/** The same for the workouts a member puts in for themselves (§1171, `describesMemberWorkouts`): the week that takes them, and every save. */
export async function noticeDescribesMemberWorkouts<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesMemberWorkouts(notice.body));
}

/** The same for a coach's sight of them (§1195, `describesOwnWorkoutsSeen`): the tick that gives it, and the coach's pages that read them. */
export async function noticeDescribesOwnWorkoutsSeen<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesOwnWorkoutsSeen(notice.body));
}

/** The same for a member's own Strava account (§1172, `describesStravaLink`): the card that offers the link, the press and Strava's answer. */
export async function noticeDescribesStravaLink<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesStravaLink(notice.body));
}

/** The same for every sport of that account (§1195, `describesStravaSports`): until then its card shows runs alone. */
export async function noticeDescribesStravaSports<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesStravaSports(notice.body));
}

/** The same for what a member puts under a run of theirs there (§1199, `describesStravaWriting`): the permission asked of Strava, the press and its action. */
export async function noticeDescribesStravaWriting<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesStravaWriting(notice.body));
}

/** The same for a member's own watch (§1175, `describesGarminLink`): the card that offers the link, the press and the maker's answer. */
export async function noticeDescribesGarminLink<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesGarminLink(notice.body));
}

/** The same for a member's own page (§1176, `describesRunnerProfile`): a race's result, its picture, a run's link to Strava and the page itself. */
export async function noticeDescribesRunnerProfile<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRunnerProfile(notice.body));
}

/** The same for the races its runner still means to run, on that page (§1183, `describesWantedRaces`). */
export async function noticeDescribesWantedRaces<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesWantedRaces(notice.body));
}

/** The same for their own workouts on that page (§1196, `describesProfileWorkouts`): the tick that puts them there, and the page that draws them. */
export async function noticeDescribesProfileWorkouts<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesProfileWorkouts(notice.body));
}

/** The same for a member's own picture (§1196, `describesMemberPicture`): the card that takes it, and every place that draws it. */
export async function noticeDescribesMemberPicture<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesMemberPicture(notice.body));
}

/** The same for a membership request (§1165, `describesMembershipRequests`): the sign-in, the page and every press, and the member's own level in the zone. */
export async function noticeDescribesMembershipRequests<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesMembershipRequests(notice.body));
}

/**
 * Whether the privacy notice in force describes the event volunteers (§754, `describesVolunteers`) — in
 * every language, like `noticeDescribesMembersShop`: one form serves both pages, and a person in either
 * was told only what their language's notice says. For the public sign-up (asked again at every post),
 * and `/admin/tasks`; the event page reads the cached twin (`cachedVolunteersDescribed`).
 */
export async function noticeDescribesVolunteers<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteers(notice.body));
}

/**
 * Whether the privacy notice in force describes a race's published results (§808, `describesResults`) — in every
 * language, like `noticeDescribesVolunteers`: one list serves both pages, and a reader in either was told only what
 * their language's notice says. For `setResultsPublished`, which asks again at every press, and `/admin/tasks`; the
 * event page reads the cached twin (`cachedResultsDescribed`).
 */
export async function noticeDescribesResults<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesResults(notice.body));
}

/**
 * Whether the privacy notice in force says that a race's ranking stays on its page by race number once the names have left (§1153,
 * `describesResultsByNumber`) — in every language. For «Clasament» in the backoffice; the public pages read the cached twin
 * (`cachedResultsByNumberDescribed`).
 */
export async function noticeDescribesResultsByNumber<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesResultsByNumber(notice.body));
}

/**
 * Whether the privacy notice in force describes every Google Ads conversion the site sends — a registration (§1111), a group run's
 * declaration (§1117) and «Vin și eu!» (§1159, `describesAdRsvp`) — in every language, like `noticeDescribesResults`. For
 * `/admin/tasks`, whose Google Ads row is done only then; the public pages read the cached twins (`cachedAdMeasurementDescribed`,
 * `cachedAdGroupRunDeclarationDescribed`, `cachedAdRsvpDescribed`).
 */
export async function noticeDescribesAdRsvp<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesAdRsvp(notice.body));
}

/**
 * Whether the privacy notice in force describes the counting of the site's visits (§1126, `describesSiteVisits`) — in every
 * language, like `noticeDescribesResults`. For `/admin/tasks` and «Vizitatori»; the public pages read the cached twin
 * (`cachedSiteVisitsDescribed`).
 */
export async function noticeDescribesSiteVisits<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesSiteVisits(notice.body));
}

/**
 * Whether the privacy notice in force says that some of the visits' totals are shown to anyone (§1134, `describesSiteStatistics`) — in
 * every language. For «Statistici»'s backoffice screen; the page and the footer read the cached twin (`cachedSiteStatisticsDescribed`).
 */
export async function noticeDescribesSiteStatistics<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesSiteStatistics(notice.body));
}

/**
 * Whether the privacy notice in force says that a visit's town is looked up (§1138, `describesVisitPlaces`) — in every language. For the card
 * on «Vizitatori»; the public pages read the cached twin (`cachedVisitPlacesDescribed`).
 */
export async function noticeDescribesVisitPlaces<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVisitPlaces(notice.body));
}

/**
 * Whether the privacy notice in force describes «Vreau să apar cu numele în clasament» (§879, `describesResultsNameAsk`) — in every
 * language, AND the results themselves (`describesResults`), because the tick names the runner in them. False while either is silent.
 * For the server, which asks again at every yes (`registrations/results-consent.ts`); the manage page reads the cached twin
 * (`cachedResultsNameAskDescribed`). A notice approved before the marker existed is silent, and asks nobody: the club approves it.
 */
export async function noticeDescribesResultsNameAsk<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesResults(notice.body) && describesResultsNameAsk(notice.body));
}

/**
 * Whether the privacy notice in force describes the answer «Vin!» (§811, `describesRsvp`) — in every language, like
 * `noticeDescribesResults`: one event page serves both languages, and a person in either was told only what their language's
 * notice says. For the service, which asks again at every answer, and `/admin/tasks`; the event page reads the cached twin
 * (`cachedRsvpDescribed`).
 */
export async function noticeDescribesRsvp<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRsvp(notice.body));
}

/**
 * Whether the privacy notice in force describes the volunteers' public list (§821, `describesVolunteersList`) — in every language, AND the
 * event volunteers themselves (`describesVolunteers`), because the list is a part of that paragraph and the tick it asks lives on that form.
 * False while either is silent. For the sign-up (whether it keeps the tick, asked again at every post), the organizers' record of the tick,
 * the editor's card and `/admin/tasks`; the event page reads the cached twin (`cachedVolunteersListDescribed`).
 */
export async function noticeDescribesVolunteersList<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteers(notice.body) && describesVolunteersList(notice.body));
}

/**
 * Whether the privacy notice in force describes the day-before question «Vii mâine?» (§818, `describesRsvpAsk`) — in every language,
 * AND «Vin!» itself (`describesRsvp`), because the question writes a «Vin!» row from the subscriber's address. False while either is
 * silent. For the queue, the send, the topic's box on the manage page and `/admin/tasks`; the pop-up reads the cached twin
 * (`cachedRsvpAskDescribed`). A notice approved before the marker existed does not name the topic (`{{newsletterTopics}}` leaves
 * the automatic topics out), and asks nobody: the club approves the marker.
 */
export async function noticeDescribesRsvpAsk<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRsvp(notice.body) && describesRsvpAsk(notice.body));
}

/**
 * Whether the privacy notice in force describes the member mark on «Cine vine» (§831, `describesRsvpMember`) — in every language, AND «Vin!» itself
 * (`describesRsvp`), because the mark is a part of that answer. False while either is silent. For the service, which asks again at every answer and
 * every tick, and `/admin/tasks`' row `rsvpMemberNotice`; the event page reads the cached twin (`cachedRsvpMemberDescribed`). A notice approved before
 * the marker existed is silent: the tick is not offered, nothing is marked, and the club approves the marker.
 */
export async function noticeDescribesRsvpMember<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRsvp(notice.body) && describesRsvpMember(notice.body));
}

/**
 * Whether the privacy notice in force describes the day-before question's SECOND audience (§823, `describesRsvpAskAnswerers`) — in every
 * language, AND the question and «Vin!» themselves (`describesRsvpAsk`, `describesRsvp`): the question writes a «Vin!» row from the address
 * of an earlier answer. False while any is silent. For the queue and the send (the club's choice of the audience is only half of it) and
 * `/admin/tasks`' row `rsvpAskAnswerersNotice`. A notice approved before the marker existed is silent, and asks no answerer: the club
 * approves the marker.
 */
export async function noticeDescribesRsvpAskAnswerers<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRsvp(notice.body) && describesRsvpAsk(notice.body) && describesRsvpAskAnswerers(notice.body));
}

/**
 * Whether the privacy notice in force describes what a volunteer says about themselves (§765,
 * `describesVolunteerProfile`) — in every language, like `noticeDescribesVolunteers`. For the public sign-up (which
 * form it takes, asked again at every post), the editor's card and `/admin/tasks`; the event page reads the cached
 * twin (`cachedVolunteerProfileDescribed`).
 */
export async function noticeDescribesVolunteerProfile<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteerProfile(notice.body));
}

/**
 * Whether the privacy notice in force describes the volunteer agreement's acceptance (§758,
 * `describesVolunteerAgreement`) — in every language, like `noticeDescribesVolunteers`. For the public sign-up,
 * «Trimite linkul contractului», «Semnat pe hârtie», the editor's card and `/admin/tasks`; the event page reads
 * the cached twin (`cachedVolunteerAgreementDescribed`).
 */
export async function noticeDescribesVolunteerAgreement<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteerAgreement(notice.body));
}

/**
 * Whether a volunteer agreement is in force in every language (§758): the gate of the event page's
 * «Vreau să fiu voluntar», of the organizers' «Trimite linkul contractului» and of a paper acceptance, and
 * what `/admin/tasks`' row `volunteerAgreement` reads. Every language, like the notice's markers above: a
 * person accepts in the language of the page, and a form open in one language only would refuse half its
 * visitors. A public page asks through the public cache (`cachedVolunteerAgreementInForce`).
 */
export async function volunteerAgreementInForce<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const versions = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "VOLUNTEER_AGREEMENT", locale, now)));
  return versions.every((version) => version !== undefined);
}

/**
 * Whether «Regulamentul tombolei» is in force in every language (§984): half of the raffle's sign-up gate (`raffleSignUpGate`) and
 * what `/admin/tasks`' row `raffleRules` reads. Every language, as the volunteer agreement: a person accepts in the language of the
 * page, and a sign-up open in one language only would refuse half its visitors. A public page asks the cached twin
 * (`cachedRaffleRulesInForce`).
 */
export async function raffleRulesInForce<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const versions = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "RAFFLE_RULES", locale, now)));
  return versions.every((version) => version !== undefined);
}

/**
 * Whether the privacy notice in force describes the raffle's sign-up (§984, `describesRaffle`) — in every language. The other half of
 * the sign-up's gate, asked again by every door at every press; the event page and the form's page read the cached twin
 * (`cachedRaffleDescribed`).
 */
export async function noticeDescribesRaffle<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRaffle(notice.body));
}

/**
 * Whether the privacy notice in force describes volunteers under eighteen and their guardian (§768,
 * `describesVolunteerMinors`) — in every language, like `noticeDescribesVolunteers`. Half of `volunteerMinorsOpen`.
 */
export async function noticeDescribesVolunteerMinors<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteerMinors(notice.body));
}

/**
 * Whether the volunteer agreement in force carries the minors' clause (§768, `namesVolunteerGuardian`) in every
 * language — the other half of `volunteerMinorsOpen`, and what `/admin/tasks`' row `volunteerMinorsTexts` reads.
 */
export async function volunteerAgreementNamesGuardian<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const versions = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "VOLUNTEER_AGREEMENT", locale, now)));
  return versions.every((version) => version !== undefined && namesVolunteerGuardian(version.body));
}

/**
 * Whether the club may take a volunteer under eighteen yet (§768): the privacy notice in force names
 * `{{volunteerMinors}}` **and** the volunteer agreement in force names `{{volunteerGuardian}}`, each in every language —
 * §562's and §613's pattern, with the second text because the guardian accepts it. For the public sign-up, the
 * organizers' entry, the guardian verbs and `/admin/tasks`; the public form reads the cached twin
 * (`cachedVolunteerMinorsOpen`).
 */
export async function volunteerMinorsOpen<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  return (await noticeDescribesVolunteerMinors(db, now)) && (await volunteerAgreementNamesGuardian(db, now));
}

/**
 * Whether the volunteer agreement in force names the roles a person offered for (§761, `namesVolunteerRoleChoices`)
 * in every language: what `/admin/tasks`' row `volunteerRoleChoicesAgreement` reads. Nothing waits on it — a text
 * that does not is filled with the roles' names alone (`agreementRoleWords`).
 */
export async function volunteerAgreementNamesRoleChoices<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const versions = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "VOLUNTEER_AGREEMENT", locale, now)));
  return versions.every((version) => version !== undefined && namesVolunteerRoleChoices(version.body));
}

/**
 * Whether the privacy notice in force describes the offers and benefits (§562,
 * `describesPromotionalMaterials`) — in every language, like `noticeDescribesListSocials`. For
 * `/admin/tasks`, `/admin/legal` and the switch on a person's own page; a public page asks through
 * the public cache (`cachedPromotionalMaterialsOffered`).
 */
export async function noticeDescribesPromotionalMaterials<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesPromotionalMaterials(notice.body));
}

/**
 * Whether the privacy notice in force describes the sponsor list (§570,
 * `describesPromotionalMaterialsShared`) — in every language, like the offers themselves. The gate
 * for «Descarcă lista pentru sponsori», on the page and in the route; `/admin/tasks` reads it for
 * the `sponsorNotice` row.
 */
export async function noticeDescribesPromotionalMaterialsShared<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesPromotionalMaterialsShared(notice.body));
}

/**
 * Whether the privacy notice in force says a message may leave through the club's Gmail while
 * Mailgun is stopped (§622, `describesGmailFallback`) — in every language, like the offers. The
 * precondition of «Gmail preia când Mailgun se oprește»: the outbox's claim and sender, `/api/health`,
 * the emails page and «Sarcini» (`gmailFallbackNotice`) read it, never a public page, so it has no
 * cached twin. False while no notice is approved.
 */
export async function noticeDescribesGmailFallback<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesGmailFallback(notice.body));
}

/**
 * Whether the terms in force carry the club's right to refuse or cancel a registration on objective
 * grounds (§636, §618, `describesRefusal`) — in every language, like the notice's fields: a runner
 * who registers in English accepts the English terms, and the box names only what they say. For
 * `/admin/tasks` (`refusalTerms`), `/admin/legal` and the editor's preview; a public page asks
 * through the public cache (`cachedRefusalDisclosed`). False while no terms are approved.
 */
export async function termsDescribeRefusal<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const terms = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "TERMS", locale, now)));
  return terms.every((document) => document !== undefined && describesRefusal(document.body));
}

/**
 * Whether the terms in force describe a race's published results (§808, `describesResults` read on the terms: they name
 * `{{results}}`) — in every language, like the notice's fields: a runner accepted the terms in their own language, and the older
 * ones promised «Rezultate cu nume nu publicăm încă; când o vom face, te vom întreba separat». The second gate of
 * `setResultsPublished` beside the notice's, with `/admin/tasks`' row `resultsTerms`; the event page reads the cached twin. False
 * while no terms are approved.
 */
export async function termsDescribeResults<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const terms = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "TERMS", locale, now)));
  return terms.every((document) => document !== undefined && describesResults(document.body));
}

/**
 * The approved, not withdrawn privacy notices, each with its effective date and whether it
 * describes the sponsor list in **every** language (§570) — the facts the sponsor list's row gate
 * reads (`registrations/domain/sponsor-share.ts`).
 *
 * A set, not a lower bound: §421 warned that a single "first version that names it" is only right
 * while no later version drops the marker. Here that would hand a partner the address of someone
 * who consented under a text that promised the opposite, so the exact set is used.
 */
export async function findSponsorShareVersions<T extends Record<string, unknown>>(db: Database<T>): Promise<{ version: number; effectiveAt: Date; shares: boolean }[]> {
  const rows = await db
    .select({
      version: legalDocuments.version,
      effectiveAt: legalDocuments.effectiveAt,
      locale: legalDocumentTranslations.locale,
      body: legalDocumentTranslations.bodyJson,
    })
    .from(legalDocuments)
    .innerJoin(legalDocumentTranslations, eq(legalDocumentTranslations.legalDocumentId, legalDocuments.id))
    .where(and(eq(legalDocuments.key, "PRIVACY_NOTICE"), eq(legalDocuments.isApproved, true), isNull(legalDocuments.withdrawnAt)));
  const byVersion = new Map<number, { effectiveAt: Date; bodies: Map<string, unknown> }>();
  for (const row of rows) {
    const entry = byVersion.get(row.version) ?? { effectiveAt: row.effectiveAt, bodies: new Map<string, unknown>() };
    entry.bodies.set(row.locale, row.body);
    byVersion.set(row.version, entry);
  }
  return [...byVersion.entries()]
    .sort(([a], [b]) => a - b)
    .map(([version, entry]) => ({
      version,
      effectiveAt: entry.effectiveAt,
      shares: routing.locales.every((locale) => entry.bodies.has(locale) && describesPromotionalMaterialsShared(entry.bodies.get(locale))),
    }));
}

/**
 * Whether the privacy notice in force describes the newsletter (§445, `describesNewsletter`) — in
 * **every** language, because one pop-up serves both and a subscriber in either was told only what
 * their language's notice says. False while no notice is approved. The backoffice's and the
 * service's read; the contact page asks through the public cache (`cachedNewsletterOffered`).
 */
export async function noticeDescribesNewsletter<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesNewsletter(notice.body));
}

/**
 * Whether the privacy notice in force describes «Echipa» (§459) — in every language, like
 * `noticeDescribesListStates`. For `/admin/tasks` and the team page's backoffice screen.
 */
export async function noticeDescribesTeamPage<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesTeamPage(notice.body));
}

/**
 * Whether the privacy notice in force says who holds the members' sign-in accounts (§1160) — in every language, like
 * `noticeDescribesTeamPage`. The gate for the members' Entra sign-in (`membersSignInByEntra`).
 */
export async function noticeDescribesMembersSignIn<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesMembersSignIn(notice.body));
}

/**
 * The lowest version of an approved, not withdrawn privacy notice that describes the public list's
 * states in **every** language (`describesListStates`), or null when none does (§421, narrowing
 * §396).
 *
 * The line between two kinds of consent. A runner who ticked «Vreau să apar» under a notice that
 * described the list as confirmed names only agreed to that, and nothing wider; a runner whose
 * registration recorded this version or a later one (`registrations.privacy_notice_version`) was
 * told about the states. So the pending and waiting groups list only the second kind — the
 * confirmed list is what every notice described, and is unchanged. Approved ahead of its date
 * counts too: nobody can have registered under a later number before it took effect.
 *
 * **Assumes the marker, once approved, is never dropped from a later version** (§421, finding
 * (10) of the fix round on `feat/registration-consent-and-terms`). The gate this feeds
 * (`registrations/repository.ts`) is `privacy_notice_version >= this lowest version`, which is
 * only correct if every version from here on also describes the states. A club that approved v5
 * with the marker, v6 without it and v7 with it again would have v6's registrants gated in —
 * shown as pending or waiting though the notice they read never named the states. Nothing in
 * `/admin/legal` stops that today; it is a documented assumption, not an enforced one. If it ever
 * needs to be exact, return the *set* of approved versions that describe it and filter the gate
 * with `inArray(privacyNoticeVersion, set)` instead of a single lower bound.
 */
export async function findFirstStatesNoticeVersion<T extends Record<string, unknown>>(db: Database<T>): Promise<number | null> {
  return findFirstNoticeVersionDescribing(db, describesListStates);
}

/**
 * The first approved, not withdrawn privacy notice whose body — in **every** language — names a merge field (`describes`), or null.
 * One reading for the list's states (§421) and a race's results (§808), so the two lines cannot be drawn two ways; the same
 * assumption holds for both (see `findFirstStatesNoticeVersion`): once a version names the field, no later one drops it.
 */
async function findFirstNoticeVersionDescribing<T extends Record<string, unknown>>(db: Database<T>, describes: (body: unknown) => boolean): Promise<number | null> {
  const rows = await db
    .select({ version: legalDocuments.version, locale: legalDocumentTranslations.locale, body: legalDocumentTranslations.bodyJson })
    .from(legalDocuments)
    .innerJoin(legalDocumentTranslations, eq(legalDocumentTranslations.legalDocumentId, legalDocuments.id))
    .where(and(eq(legalDocuments.key, "PRIVACY_NOTICE"), eq(legalDocuments.isApproved, true), isNull(legalDocuments.withdrawnAt)))
    .orderBy(legalDocuments.version);
  const byVersion = new Map<number, Map<string, unknown>>();
  for (const row of rows) {
    const bodies = byVersion.get(row.version) ?? new Map<string, unknown>();
    bodies.set(row.locale, row.body);
    byVersion.set(row.version, bodies);
  }
  for (const [version, bodies] of [...byVersion.entries()].sort(([a], [b]) => a - b)) {
    if (routing.locales.every((locale) => bodies.has(locale) && describes(bodies.get(locale)))) return version;
  }
  return null;
}

/**
 * The lowest version of an approved, not withdrawn privacy notice that describes a race's published results in **every** language
 * (`describesResults`), or null when none does — `findFirstStatesNoticeVersion`'s twin for the results (§808, the §421 rule).
 *
 * The line between two kinds of consent. A runner who ticked «Vreau să apar pe lista de participanți & rezultate» under a notice
 * that said «Rezultate cu nume nu publicăm încă» (and under terms that promised to ask separately first) agreed to a list, not to a
 * ranking by name; a runner whose registration recorded this version or a later one (`registrations.privacy_notice_version`) was
 * told what the results show. So a published result names only the second kind, and everyone else is «Participant #numărul» — the
 * default that discloses less. Naming the earlier registrants is the owner's separate decision (asking them first), not this line.
 */
export async function findFirstResultsNoticeVersion<T extends Record<string, unknown>>(db: Database<T>): Promise<number | null> {
  return findFirstNoticeVersionDescribing(db, describesResults);
}

/**
 * The lowest version of an approved, not withdrawn privacy notice that describes «Vreau să apar cu numele în clasament» in **every**
 * language (`describesResultsNameAsk`, with `describesResults` beside it), or null when none does — `findFirstResultsNoticeVersion`'s
 * twin (§879, the §421 rule). The yes records the notice in force when it was given (`registrations.results_consent_version`); it
 * names the runner only if that is this version or a later one — a yes recorded under a notice that did not name the tick agreed to
 * nothing that described it.
 */
export async function findFirstResultsNameAskNoticeVersion<T extends Record<string, unknown>>(db: Database<T>): Promise<number | null> {
  return findFirstNoticeVersionDescribing(db, (body) => describesResults(body) && describesResultsNameAsk(body));
}

/**
 * The lowest version of an approved, not withdrawn privacy notice that describes the answer «Vin!» in **every** language
 * (`describesRsvp`), or null when none does — `findFirstResultsNoticeVersion`'s twin (§811, the §421 rule). An answer records
 * the notice it was given under (`event_rsvps.privacy_notice_version`); a name is shown only for one given under this version
 * or a later one — a tick under an older notice agreed to nothing that described «Vin!».
 */
export async function findFirstRsvpNoticeVersion<T extends Record<string, unknown>>(db: Database<T>): Promise<number | null> {
  return findFirstNoticeVersionDescribing(db, describesRsvp);
}

/**
 * The lowest version of an approved, not withdrawn privacy notice that describes the day-before question «Vii?» in **every** language
 * (`describesRsvpAsk`, and `describesRsvp` beside it, because the question writes a «Vin!» row), or null when none does —
 * `findFirstRsvpNoticeVersion`'s twin (§818, the §421 rule). A newsletter subscription records the notice it was given under
 * (`newsletter_subscribers.privacy_notice_version`); the question is sent only to a subscriber whose consent — to the topic, or to
 * «Toate noutățile» — was given under this version or a later one. A subscriber to everything under an older notice agreed to club-written
 * messages and the new-event alert, not to an automatic question that writes a row from their address: they are asked only after they
 * choose again (the manage page records the version in force when the topic, or everything, is ticked).
 */
export async function findFirstRsvpAskNoticeVersion<T extends Record<string, unknown>>(db: Database<T>): Promise<number | null> {
  return findFirstNoticeVersionDescribing(db, (body) => describesRsvp(body) && describesRsvpAsk(body));
}

/**
 * The lowest version of an approved, not withdrawn privacy notice that describes the question's second audience in **every** language
 * (`describesRsvpAskAnswerers`, with `describesRsvpAsk` and `describesRsvp` beside it), or null when none does —
 * `findFirstRsvpAskNoticeVersion`'s twin (§823, the §421 rule). An answer «Vin!» records the notice it was given under
 * (`event_rsvps.privacy_notice_version`); its address is asked again, at a later date of the series, only if it was given under this version
 * or a later one — an answer given under an older notice agreed to be counted, never to be asked again.
 */
export async function findFirstRsvpAskAnswerersNoticeVersion<T extends Record<string, unknown>>(db: Database<T>): Promise<number | null> {
  return findFirstNoticeVersionDescribing(db, (body) => describesRsvp(body) && describesRsvpAsk(body) && describesRsvpAskAnswerers(body));
}

/**
 * The lowest version of an approved, not withdrawn privacy notice that describes the member mark on «Cine vine» in **every** language
 * (`describesRsvpMember`, with `describesRsvp` beside it), or null when none does — `findFirstRsvpNoticeVersion`'s twin (§831, the §421 rule). An
 * answer «Vin!» records the notice it was last given under (`event_rsvps.privacy_notice_version`: when it was made, and again when the tick is
 * changed); it is marked, and counted among the members, only if that is this version or a later one — an answer given under an older notice
 * agreed to a name, never to a mark.
 */
export async function findFirstRsvpMemberNoticeVersion<T extends Record<string, unknown>>(db: Database<T>): Promise<number | null> {
  return findFirstNoticeVersionDescribing(db, (body) => describesRsvp(body) && describesRsvpMember(body));
}

/**
 * The lowest version of an approved, not withdrawn privacy notice that describes the volunteers' public list in **every** language
 * (`describesVolunteers` and `describesVolunteersList`), or null when none does — `findFirstRsvpNoticeVersion`'s twin (§821, the §421
 * rule). A volunteer's tick records the notice it was given under (`event_volunteers.privacy_notice_version`); the name is shown only for
 * one given under this version or a later one — a tick under an older notice agreed to nothing that described the list.
 */
export async function findFirstVolunteersListNoticeVersion<T extends Record<string, unknown>>(db: Database<T>): Promise<number | null> {
  return findFirstNoticeVersionDescribing(db, (body) => describesVolunteers(body) && describesVolunteersList(body));
}

/**
 * Every instant at which `findCurrentApprovedDocument(key, …)` can change its answer without a
 * write: the effective dates of the approved, not withdrawn versions of `key` (`DECISIONS.md`
 * §333). The same three conditions as that query, so the two cannot disagree about which dates
 * matter; the public cache keys the text in force by the stretch `now` is in
 * (`public-cache/clock.ts`), which is how a version approved today for next month takes effect
 * on the day without anybody saving anything.
 */
export async function listEffectiveDates<T extends Record<string, unknown>>(
  db: Database<T>,
  key: LegalDocumentKey,
): Promise<Date[]> {
  const rows = await db
    .select({ effectiveAt: legalDocuments.effectiveAt })
    .from(legalDocuments)
    .where(and(eq(legalDocuments.key, key), eq(legalDocuments.isApproved, true), isNull(legalDocuments.withdrawnAt)));
  return rows.map((row) => row.effectiveAt);
}

/**
 * Which row of `key` is in force at `now`, as an id — the question withdrawal has to answer.
 *
 * The same predicate as `findCurrentApprovedDocument` with the translation join taken out, and
 * that difference is the whole reason it exists rather than being answered by calling that one.
 * The joined version asks "what does the public page render in this language", and a version
 * with no `ro` translation answers *nothing* there — which, asked as "may this be withdrawn",
 * would say yes about the very row the site is serving in the other language. The unjoined
 * question has one answer per key and errs towards refusing.
 */
export async function findCurrentApprovedVersionId<T extends Record<string, unknown>>(
  db: Database<T>,
  key: LegalDocumentKey,
  now: Date,
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: legalDocuments.id })
    .from(legalDocuments)
    .where(
      and(
        eq(legalDocuments.key, key),
        eq(legalDocuments.isApproved, true),
        isNull(legalDocuments.withdrawnAt),
        lte(legalDocuments.effectiveAt, now),
      ),
    )
    .orderBy(desc(legalDocuments.version))
    .limit(1);

  return row?.id;
}

/**
 * The highest version of a key, whatever its approval state — what "the next version" counts
 * from. A version number is never reused (`docs/RUNBOOKS.md` § Legal document version), so this
 * is the only safe way to ask for one.
 *
 * A withdrawn version still counts, and that is the point of withdrawing rather than deleting.
 * `registrations.privacy_notice_version` is a plain integer with no foreign key; if version 4
 * were removed and the next draft became 4 again, every registration that recorded "notice 4"
 * would become a consent to words written after it was given. The number stays taken.
 *
 * A version deleted from the list (§567) keeps its row, so it counts here as well: the next draft
 * continues the sequence and never reuses a deleted number.
 */
export async function findLatestVersion<T extends Record<string, unknown>>(
  db: Database<T>,
  key: LegalDocumentKey,
): Promise<{ id: string; version: number; contentSha256: string } | undefined> {
  const [row] = await db
    .select({
      id: legalDocuments.id,
      version: legalDocuments.version,
      contentSha256: legalDocuments.contentSha256,
    })
    .from(legalDocuments)
    .where(eq(legalDocuments.key, key))
    .orderBy(desc(legalDocuments.version))
    .limit(1);
  return row;
}

/**
 * The number the next draft of `key` gets — the one answer to "which version is this"
 * (`DECISIONS.md` §151).
 *
 * `max(version) + 1` over the surviving rows is no longer enough, because a row can now stop
 * existing: an approved version nothing relied on can be deleted outright, and if its number
 * came back the words it was published under would be reissued to different text. Every
 * registration carries `privacy_notice_version` as a plain integer with no foreign key, so
 * nothing in the database would notice and nothing in the application could tell afterwards.
 *
 * So the answer is the higher of two things: the largest version still present, and the largest
 * one ever destroyed (`legal_document_numbering`). Deleting the top version therefore skips its
 * number permanently; deleting a middle one changes nothing, because the surviving maximum is
 * already above the floor.
 *
 * Read in one place and used in one place — `createDraftVersion`. A second caller computing
 * `max + 1` for itself is exactly how the floor would be forgotten.
 */
export async function nextVersionNumber<T extends Record<string, unknown>>(
  db: Database<T>,
  key: LegalDocumentKey,
): Promise<number> {
  const latest = await findLatestVersion(db, key);
  const [floor] = await db
    .select({ highest: legalDocumentNumbering.highestRetiredVersion })
    .from(legalDocumentNumbering)
    .where(eq(legalDocumentNumbering.key, key))
    .limit(1);

  return Math.max(latest?.version ?? 0, floor?.highest ?? 0) + 1;
}

/**
 * Take a version number out of circulation for good, as part of the transaction that destroys
 * the row carrying it.
 *
 * `GREATEST` rather than an assignment, so the floor can only ever rise: two deletions
 * committing in either order leave the same number behind, and a stale write cannot lower a
 * floor a later deletion already raised. The row is created on first use — a document nothing
 * has ever been deleted from has no row here at all, which is also what makes this table
 * readable as "these keys have lost a version".
 */
export async function retireVersionNumber<T extends Record<string, unknown>>(
  db: Database<T>,
  key: LegalDocumentKey,
  version: number,
  now: Date,
): Promise<void> {
  await db
    .insert(legalDocumentNumbering)
    .values({ key, highestRetiredVersion: version, updatedAt: now })
    .onConflictDoUpdate({
      target: legalDocumentNumbering.key,
      set: {
        highestRetiredVersion: sql`greatest(${legalDocumentNumbering.highestRetiredVersion}, excluded.highest_retired_version)`,
        updatedAt: now,
      },
    });
}

/**
 * Every approved version of a key, newest first, with its title in one locale — what the event
 * editor offers when an organizer picks the declaration a participant will sign.
 *
 * A *selection*, never an edit: §11.1 keeps legal text out of the CMS entirely, and nothing
 * here or in the editor can change a word of one of these rows.
 *
 * Withdrawn versions are gone from the list, and no event loses its selected value by it: an
 * event pointing at a version is one of the three counts that refuse withdrawal, so a withdrawn
 * version is by construction one nothing here had chosen.
 *
 * Except one deleted from the list (§567), which is withdrawn too and may be an event's choice: the
 * event keeps pointing at it, the editor posts the saved id as it was (`RaceDeclarationSelect`), and
 * what a participant signs is read by the event's kind of course, never by that id
 * (`findEventDeclaration`) — so nothing a runner sees changes, and the editor asks for a new choice.
 */
export async function listApprovedVersions<T extends Record<string, unknown>>(
  db: Database<T>,
  key: LegalDocumentKey,
  locale: Locale,
): Promise<Array<{ id: string; version: number; title: string; effectiveAt: Date }>> {
  return db
    .select({
      id: legalDocuments.id,
      version: legalDocuments.version,
      title: legalDocumentTranslations.title,
      effectiveAt: legalDocuments.effectiveAt,
    })
    .from(legalDocuments)
    .innerJoin(
      legalDocumentTranslations,
      and(
        eq(legalDocumentTranslations.legalDocumentId, legalDocuments.id),
        eq(legalDocumentTranslations.locale, locale),
      ),
    )
    .where(
      and(
        eq(legalDocuments.key, key),
        eq(legalDocuments.isApproved, true),
        isNull(legalDocuments.withdrawnAt),
      ),
    )
    .orderBy(desc(legalDocuments.version));
}

/**
 * The approved versions of both race declarations (§515), for the editor's «Declarația pe care o
 * semnează participantul»: the trail ones first, then the road ones, each newest first — each with
 * its key, so the choice says which kind of course it is for.
 */
export async function listApprovedRaceDeclarations<T extends Record<string, unknown>>(
  db: Database<T>,
  locale: Locale,
): Promise<Array<{ id: string; key: (typeof RACE_DECLARATION_KEYS)[number]; version: number; title: string; effectiveAt: Date }>> {
  const lists = await Promise.all(
    RACE_DECLARATION_KEYS.map(async (key) => (await listApprovedVersions(db, key, locale)).map((row) => ({ ...row, key }))),
  );
  return lists.flat();
}

/**
 * Every version of every key, for the backoffice — approved or not, with both locales'
 * titles and a count of the registrations that already reference it.
 *
 * The reference count is the whole reason this exists rather than `listApprovedVersions`.
 * §12.5 makes a referenced version immutable, and a screen that shows the text without
 * showing whether anybody has signed against it invites exactly the edit that rule forbids.
 * Reading it here means the answer is a fact on the page, not a warning in a document.
 */
export type LegalDocumentVersionRow = {
  id: string;
  key: LegalDocumentKey;
  version: number;
  isApproved: boolean;
  effectiveAt: Date;
  approvedByStaffUserId: string | null;
  /**
   * The fingerprint of both translations (`computeContentHash`) — what «Regenerează din șabloane»
   * compares a template's text with, so a press never makes a draft of words already in force or
   * already waiting as a draft (§532).
   */
  contentSha256: string;
  /**
   * When the club took this version out of circulation, or `null` — the one reader that keeps
   * withdrawn rows rather than filtering them out.
   *
   * Everything else in this module excludes them, which is what withdrawal *is*. This screen is
   * the exception on purpose: the row still exists, it still holds its number, and the club has
   * to be able to see that — a version that vanished from every list including the one that
   * administers it would look deleted, which is precisely the impression this mechanism exists
   * to avoid giving.
   */
  withdrawnAt: Date | null;
  withdrawnByStaffUserId: string | null;
  /**
   * «Șterge» on a version somebody relied on (§567): when, by whom (the staff member's display name,
   * null once the account is gone) and why. Such a row is never among the list's versions — it is
   * in «Versiuni șterse» — and, withdrawn as well, never resolved, offered or counted as in force.
   */
  deletedAt: Date | null;
  deletedByName: string | null;
  deletedReason: string | null;
  locales: string[];
  acceptanceCount: number;
  eventCount: number;
  /**
   * Registrations that recorded this version's *number* as the privacy notice they
   * acknowledged — or, for a terms version, as the terms they accepted (`terms_version`, §421) —
   * the reliance the database cannot see.
   *
   * `registrations.privacy_notice_version` is a plain `integer` with no foreign key, as are
   * `results_consent_version` and `health_consent_version`. So a privacy notice hundreds of
   * people acknowledged looks, to `acceptanceCount` and `eventCount`, exactly like one nobody
   * has ever touched — and PostgreSQL would raise nothing at all if it were deleted. Only
   * `EVENT_DECLARATION` versions get a `declaration_acceptances` row; this is the equivalent
   * count for the other key, and it is the reason withdrawing a notice people registered under
   * is refused.
   */
  privacyAcknowledgementCount: number;
};

export async function listVersionsForBackoffice<T extends Record<string, unknown>>(
  db: Database<T>,
): Promise<LegalDocumentVersionRow[]> {
  const rows = await db
    .select({
      id: legalDocuments.id,
      key: legalDocuments.key,
      version: legalDocuments.version,
      isApproved: legalDocuments.isApproved,
      effectiveAt: legalDocuments.effectiveAt,
      approvedByStaffUserId: legalDocuments.approvedByStaffUserId,
      contentSha256: legalDocuments.contentSha256,
      withdrawnAt: legalDocuments.withdrawnAt,
      withdrawnByStaffUserId: legalDocuments.withdrawnByStaffUserId,
      deletedAt: legalDocuments.deletedAt,
      deletedByName: sql<string | null>`(select ${staffUsers.displayName} from ${staffUsers} where ${staffUsers.id} = ${legalDocuments.deletedByStaffUserId})`,
      deletedReason: legalDocuments.deletedReason,
      locales: sql<string[]>`coalesce(array_agg(distinct ${legalDocumentTranslations.locale}::text) filter (where ${legalDocumentTranslations.locale} is not null), '{}')`,
      // Every signature against this version: a race's acceptances, a group run's optional
      // self-declarations (§393), a volunteer's accepted agreement (§758) and a guardian's (§768: the version
      // in force when the parent pressed, which may not be the volunteer's own) — each is somebody
      // relying on these exact words, and the guardian's column is a RESTRICT foreign key too. A raffle sign-up's acceptance of
      // «Regulamentul tombolei» (§984) is one more: its column is RESTRICT as well, so the version is never deleted under it. And a
      // colleague's acceptance of the team's undertaking — once per account under §1006, at every sign-in since §1026 — RESTRICT too.
      acceptanceCount: sql<number>`(
        (select count(*)::int from ${declarationAcceptances} where ${declarationAcceptances.legalDocumentId} = ${legalDocuments.id})
        + (select count(*)::int from ${groupRunDeclarations} where ${groupRunDeclarations.legalDocumentId} = ${legalDocuments.id})
        + (select count(*)::int from ${eventVolunteers} where ${eventVolunteers.agreementDocumentId} = ${legalDocuments.id})
        + (select count(*)::int from ${eventVolunteers} where ${eventVolunteers.guardianDocumentId} = ${legalDocuments.id})
        + (select count(*)::int from ${eventRaffleEntries} where ${eventRaffleEntries.rulesDocumentId} = ${legalDocuments.id})
        + (select count(*)::int from ${staffTeamAgreementAcceptances} where ${staffTeamAgreementAcceptances.legalDocumentId} = ${legalDocuments.id})
        + (select count(*)::int from ${staffTeamAgreementSignInAcceptances} where ${staffTeamAgreementSignInAcceptances.legalDocumentId} = ${legalDocuments.id})
      )`,
      eventCount: sql<number>`(select count(*)::int from ${events} where ${events.declarationDocumentId} = ${legalDocuments.id})`,
      // Matched on the version *number*, per key, because that is the only shape this reference
      // has: there is no id to join on. The terms since §421: a registration records the terms
      // version its tick named (`terms_version`), so a terms version somebody accepted is relied
      // on exactly as a notice somebody acknowledged — refused withdrawal and deletion alike. Rows
      // from before the column record none; the in-force window (§316) still answers for them.
      privacyAcknowledgementCount: sql<number>`(
        select count(*)::int from ${registrations}
        where (
          ${legalDocuments.key} = 'PRIVACY_NOTICE'
          and (
            ${registrations.privacyNoticeVersion} = ${legalDocuments.version}
            or ${registrations.resultsConsentVersion} = ${legalDocuments.version}
            or ${registrations.healthConsentVersion} = ${legalDocuments.version}
          )
        ) or (
          ${legalDocuments.key} = 'TERMS'
          and ${registrations.termsVersion} = ${legalDocuments.version}
        )
      )`,
    })
    .from(legalDocuments)
    .leftJoin(
      legalDocumentTranslations,
      eq(legalDocumentTranslations.legalDocumentId, legalDocuments.id),
    )
    .groupBy(legalDocuments.id)
    .orderBy(legalDocuments.key, desc(legalDocuments.version));

  return rows;
}

/**
 * How many registrations of this environment agreed to "the terms" while a version was in force —
 * the evidence a terms version has instead of a count (`DECISIONS.md` §316).
 *
 * A registration records `privacy_notice_version` and never a terms version, so nothing points at
 * a TERMS row. But agreeing leaves an instant behind, and whatever was in force at that instant is
 * what was agreed to; so "did anybody accept version 2" is "did any registration agree inside
 * version 2's window", and that needs no new column. There are two such instants, and a
 * registration counts once if either falls inside:
 *
 * - **The form, submitted.** The terms box is ticked when the form is posted.
 * - **The declaration, signed.** Its text says "Sunt de acord cu termenii, condițiile și
 *   regulamentul evenimentului" — "I agree with the event's terms, conditions and rules" — and
 *   each signing is a `declaration_acceptances` row with its own `accepted_at`, usually days after
 *   the form (the participation window, §104). A registration submitted under version 1 whose
 *   declaration was signed under version 2 agreed to "the terms" under version 2 as well. Whether
 *   that sentence means the platform's terms or only the event's own rules is not something the
 *   code can settle, so it is read the wide way: counting it can refuse a version nobody meant,
 *   and not counting it could pass one somebody signed under. Paper signatures recorded at the
 *   desk count the same way; they carry the same sentence.
 *
 * **Every submission this table can still see, and a little more.** A registration's first
 * submission is `created_at` (and `submitted_at`, set with it); each re-submission of a cancelled
 * or expired row rewrites `privacy_acknowledged_at` to its own instant. A restart in between two
 * others is overwritten and leaves no trace — so a row whose earliest and latest submissions
 * *straddle* the window counts too, because one of its lost restarts may have fallen inside it.
 * That can refuse a version nobody in fact accepted; it cannot pass one somebody did. Signatures
 * need no such allowance: every one keeps its row.
 *
 * **Every kind and every source.** A `TEST` registration on QA ticked the same box as a real one,
 * and a staff-entered registration was entered under the terms in force; neither is a count the
 * club is given as a figure about its participants (§30), so counting them costs nothing and
 * leaving them out would be the one way to be wrong. An erased registration is gone, its
 * declaration acceptance with it (§44), and is not counted, exactly as it is not counted for the
 * privacy notice.
 */
export async function countRegistrationsAgreeingWithin<T extends Record<string, unknown>>(
  db: Database<T>,
  window: { from: Date; until: Date | null },
): Promise<number> {
  const from = sql`${window.from.toISOString()}::timestamptz`;
  const until = window.until ? sql`${window.until.toISOString()}::timestamptz` : null;

  const earliest = sql`least(${registrations.createdAt}, ${registrations.submittedAt}, ${registrations.privacyAcknowledgedAt})`;
  const latest = sql`greatest(${registrations.createdAt}, ${registrations.submittedAt}, ${registrations.privacyAcknowledgedAt})`;
  const submittedWithin = sql`(${latest} >= ${from}${until ? sql` and ${earliest} < ${until}` : sql``})`;

  // Correlated on the registration, so a row with several signatures — a re-signed declaration —
  // is still one registration. `declaration_acceptances_registration_accepted_at_idx` answers it.
  const signedWithin = sql`exists (
    select 1 from ${declarationAcceptances}
    where ${declarationAcceptances.registrationId} = ${registrations.id}
      and ${declarationAcceptances.acceptedAt} >= ${from}${until ? sql` and ${declarationAcceptances.acceptedAt} < ${until}` : sql``}
  )`;

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(registrations)
    .where(sql`${submittedWithin} or ${signedWithin}`);

  return row?.count ?? 0;
}

/**
 * One version's text in every locale it has, for reading in the backoffice.
 *
 * Approved or not: an unapproved draft is exactly what somebody needs to look at before
 * approving it, and refusing to render one would make the approval a decision taken blind.
 */
export async function findVersionWithTranslations<T extends Record<string, unknown>>(
  db: Database<T>,
  id: string,
): Promise<
  | {
      id: string;
      key: LegalDocumentKey;
      version: number;
      isApproved: boolean;
      effectiveAt: Date;
      withdrawnAt: Date | null;
      deletedAt: Date | null;
      deletedReason: string | null;
      contentSha256: string;
      translations: Array<{ locale: string; title: string; body: unknown }>;
    }
  | undefined
> {
  const [document] = await db
    .select({
      id: legalDocuments.id,
      key: legalDocuments.key,
      version: legalDocuments.version,
      isApproved: legalDocuments.isApproved,
      effectiveAt: legalDocuments.effectiveAt,
      // Read but never filtered on: this is the page somebody lands on from the withdrawn fold,
      // and a version that renders as though nothing happened to it would be a lie of omission.
      withdrawnAt: legalDocuments.withdrawnAt,
      // The same for a version deleted from the list (§567): its text is still what somebody
      // signed, so it is still read here — by «Versiuni șterse»'s link and by the PDF route.
      deletedAt: legalDocuments.deletedAt,
      deletedReason: legalDocuments.deletedReason,
      contentSha256: legalDocuments.contentSha256,
    })
    .from(legalDocuments)
    .where(eq(legalDocuments.id, id))
    .limit(1);

  if (!document) return undefined;

  const translations = await db
    .select({
      locale: legalDocumentTranslations.locale,
      title: legalDocumentTranslations.title,
      body: legalDocumentTranslations.bodyJson,
    })
    .from(legalDocumentTranslations)
    .where(eq(legalDocumentTranslations.legalDocumentId, id))
    .orderBy(legalDocumentTranslations.locale);

  return { ...document, translations };
}
export async function insertLegalDocumentVersion<T extends Record<string, unknown>>(
  db: Database<T>,
  input: {
    key: LegalDocumentKey;
    version: number;
    effectiveAt: Date;
    isApproved: boolean;
    contentSha256: string;
    translations: readonly LegalDocumentTranslationInput[];
    createdByStaffUserId?: string | null;
    approvedByStaffUserId?: string | null;
    now: Date;
  },
): Promise<string> {
  return db.transaction(async (tx) => {
    const [document] = await tx
      .insert(legalDocuments)
      .values({
        key: input.key,
        version: input.version,
        effectiveAt: input.effectiveAt,
        isApproved: input.isApproved,
        contentSha256: input.contentSha256,
        createdByStaffUserId: input.createdByStaffUserId ?? null,
        approvedByStaffUserId: input.approvedByStaffUserId ?? null,
        createdAt: input.now,
      })
      .returning({ id: legalDocuments.id });

    await tx.insert(legalDocumentTranslations).values(
      input.translations.map((translation) => ({
        legalDocumentId: document.id,
        locale: translation.locale,
        title: translation.title,
        bodyJson: translation.body,
        createdAt: input.now,
      })),
    );

    return document.id;
  });
}
