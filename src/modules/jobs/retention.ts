import { and, eq, inArray, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { auditLogs } from "@/db/schema/audit-logs";
import { declarationAcceptances } from "@/db/schema/declaration-acceptances";
import { emailActionTokens } from "@/db/schema/email-action-tokens";
import { eventInvitations } from "@/db/schema/event-invitations";
import { eventEliteEntries } from "@/db/schema/event-elite-entries";
import { eventRaffleEntries } from "@/db/schema/event-raffle-entries";
import { eventResults } from "@/db/schema/event-results";
import { eventRsvpAsks, eventRsvps, rsvpAskRefusals, rsvpRefuseTokens } from "@/db/schema/event-rsvps";
import { eventVolunteerInvitations } from "@/db/schema/event-volunteer-invitations";
import { eventVolunteers } from "@/db/schema/event-volunteers";
import { eventTranslations, events } from "@/db/schema/events";
import { participants } from "@/db/schema/participants";
import { registrations } from "@/db/schema/registrations";
import { emailOutbox } from "@/db/schema/email-outbox";
import { groupRunDeclarations } from "@/db/schema/group-run-declarations";
import { jobRuns } from "@/db/schema/job-runs";
import { newsletterSubscribers, newsletterTokens } from "@/db/schema/newsletter";
import { personSessions } from "@/db/schema/person-sessions";
import { rateLimitBuckets } from "@/db/schema/rate-limit";
import type { Database } from "@/db/types";
import { scrubCorrectedAnswerValues, scrubRegistrationsFromAudit } from "@/modules/audit/repository";
import { seriesKey } from "@/modules/events/domain/series";
import { routing } from "@/i18n/routing";
import { SOCIAL_ANSWERS } from "@/modules/registrations/answers";
import { currentDeadlines } from "@/modules/deadlines/deadlines";
import { GROUP_RUN_DECLARATION_ID_DOCUMENT_DAYS } from "@/modules/group-run-declarations/domain";
import { revalidatePublicContent } from "@/modules/public-cache/cache";
import { DELETED_RELAY_PAYLOAD, RELAY_MESSAGE_TYPES } from "@/modules/notifications/domain/relay";
import { RETENTION_PERIODS } from "./domain/retention-periods";

/**
 * Deleting the rows nobody will ever read again, and the personal data nobody may keep.
 *
 * Every window this sweep enforces, in the order it runs them (§322):
 *
 *     identity document, health note,  7 days after the event's start (cleared, the rows stay)
 *     emergency contact                  (the contact since §421)
 *     a group run's identity document  7 days after the event's start (cleared; the declaration
 *                                      stays while the signer comes to the runs, until they
 *                                      ask for its deletion; §393, §503)
 *     a minor's Strava and Instagram   never kept (cleared on every run; §323, §324)
 *     job runs                         30 days
 *     throttle buckets                 1 day
 *     action tokens                    30 days after use, invalidation or expiry
 *     sent messages                    90 days after sending
 *     messages about nobody            90 days after queueing, any status
 *     unconfirmed registrations        30 days after the address lapsed unconfirmed
 *     registrations and declarations   3 years after the event's start, then the participant
 *     a race's results                 3 years after the race, with its registrations (§808)
 *     an answer «Vin!»                 30 days after the event's end; 7 days unconfirmed; at once if cancelled (§811)
 *     a remembered browser             1 year from its last answer (§811)
 *     audit log                        3 years
 *
 * **`privacy-notice.ts` §7 states these; change both together.** The notice is what the club
 * promised a runner, and this file is what makes the promise true — a window changed here and
 * not there is a notice that says something false.
 *
 * What it deliberately does **not** do is decide policy: every window is the club's, written in
 * its notice, and erasing one person sooner is BR-REQ-037-06 — deliberate, per row, audited.
 *
 * ## Each step on its own (§322)
 *
 * A step is a transaction of its own and a `try` of its own. One that throws — a lock timeout,
 * a constraint nobody expected — is recorded in `failures` by its name and the sweep goes on to
 * the next, because a failure in the three-year delete must never be the reason an identity
 * document outlives its seven days. And the seven-day clearing runs **first**, for the same
 * reason: it is the window whose breach is a breach of special-category data.
 */

/**
 * The windows, as data, and each one is an argument rather than a round number.
 *
 * They are generous on purpose: the cost of keeping a row a week longer is a few kilobytes,
 * and the cost of deleting one somebody still needed is a support question nobody can answer.
 */
export const RETENTION = {
  /**
   * `/api/health` reads the newest run per job and nothing else, and `/devs` shows the same.
   * Thirty days is far more history than either uses, and enough to see a pattern by hand after
   * a bad week.
   */
  jobRunsDays: 30,
  /**
   * A throttle bucket is meaningless once its window has passed — `consumeRateLimit` keys on the
   * window start, so an old row can never be read again. One day rather than one hour so that a
   * clock skew or a long window added later cannot delete a bucket still in use.
   */
  rateLimitBucketsDays: 1,
  /**
   * A token that is spent or expired can never be accepted again (§13.2), so the row only holds
   * a hash and a link. Thirty days — from the use, the invalidation or the expiry, whichever
   * came first — leaves the trail intact long enough to answer "did this link work?" about a
   * recent race, and no longer: a link used in March with a December expiry used to wait until
   * December (§322).
   */
  spentTokensDays: 30,
  /**
   * A delivered message's row holds the recipient's address. Ninety days covers a season's
   * worth of "did they ever get it?", after which keeping the address is storage rather than
   * evidence. Rows that failed permanently are kept with their registration: those are the ones
   * somebody investigates.
   */
  sentOutboxDays: 90,
  /**
   * A message about nobody — no registration and no participant behind it: the "registration
   * is open" note to an address left on an event's page, a staff invitation — has no row that
   * will ever take it away with it, so it goes ninety days after it was queued, whatever its
   * status (§322). The same ninety days as a sent message, because it is the same question.
   */
  orphanOutboxDays: 90,
  /**
   * An address never confirmed, a place never held: nothing to prove (§322).
   *
   * A registration whose email link lapsed (`EMAIL_CONFIRMATION_LAPSED`) was never the
   * participant's: nobody proved the address was theirs, no declaration was signed and no place
   * was ever occupied. Thirty days is long enough to answer "I registered and never got the
   * email", and keeping it three years would be keeping a stranger's typing.
   */
  unconfirmedRegistrationDays: 30,
  /**
   * An invitation that ended unaccepted — withdrawn, or past its deadline (§647): the name and the
   * address the club typed to send one email, kept as long as an address never confirmed is (the
   * window above, counted from the end), so "I never got the invitation" can still be answered, and
   * then deleted with its link. An accepted invitation goes with its registration (`on delete cascade`).
   */
  endedInvitationDays: 30,
  /**
   * A registration and the declaration signed for it are kept three years from the event's
   * start — the general limitation period of Codul civil art. 2517, within which a claim
   * about the event could still be made and the declaration is the evidence — and then go,
   * with the participant row when it was their last registration (`DECISIONS.md` §95). The
   * privacy notice says exactly this, and this is what makes it true.
   *
   * Moved to `domain/retention-periods.ts` so a pure module — `notifications/templates.ts`
   * included — can read it without pulling in `drizzle` and every schema this file touches.
   */
  registrationsYearsAfterEvent: RETENTION_PERIODS.registrationsYearsAfterEvent,
  /**
   * The identity document's series and number, and the health note, go seven days after the
   * event's start — the kits are handed out by then, and the privacy notice says so (§95).
   * The declaration keeps the name, the signature, the version and the hash; the participant
   * keeps the PDF that was emailed with the number in it.
   */
  identityAndHealthDaysAfterEvent: RETENTION_PERIODS.identityAndHealthDaysAfterEvent,
  /**
   * A group run's optional self-declaration (§393) is **kept while the signer takes part in the
   * club's runs and deleted at their request** (§503, reversing §393's seven days): it is the
   * club's evidence that the runner was told the runs' risks and took them on, and that purpose
   * — the runs the signer keeps coming to — is what bounds it (art. 5(1)(e) GDPR). No
   * window deletes it; the Administrator's erase does, on the signer's request (BR-REQ-037-06's
   * rule: deliberate, per row, audited). Its outbox rows follow the ordinary windows below. What
   * does go at seven days is an identity document typed under a text approved before §418 took
   * `{{idDocument}}` off — the same seven days as the race's above. The number lives in
   * `group-run-declarations/domain.ts`, where the signing page reads it too.
   */
  groupRunIdDocumentDaysAfterEvent: GROUP_RUN_DECLARATION_ID_DOCUMENT_DAYS,
  /** A volunteer's offer goes thirty days after the event's start (§754); the privacy notice says exactly this. */
  volunteerDaysAfterEvent: RETENTION_PERIODS.volunteerDaysAfterEvent,
  /** A raffle sign-up goes thirty days after the event's start (§984); the privacy notice says exactly this. */
  raffleDaysAfterEvent: RETENTION_PERIODS.raffleDaysAfterEvent,
  /** An answer «Vin!» goes thirty days after the event's end (§811); the privacy notice says exactly this. */
  rsvpDaysAfterEvent: RETENTION_PERIODS.rsvpDaysAfterEvent,
  /** …and seven days after it was typed when its address never used the emailed link. */
  rsvpUnconfirmedDays: RETENTION_PERIODS.rsvpUnconfirmedDays,
  /** A refusal of the «Vii?» question for a series (§823) goes a year after the series' last date; the privacy notice says exactly this. */
  rsvpAskRefusalDaysAfterSeries: RETENTION_PERIODS.rsvpAskRefusalDaysAfterSeries,
  /** The log of staff actions: three years, as the notice says. */
  auditLogYears: 3,
} as const;

export type PruneCounts = {
  jobRuns: number;
  rateLimitBuckets: number;
  actionTokens: number;
  outboxMessages: number;
  /** Messages about nobody, gone after `orphanOutboxDays` (§322). */
  orphanOutboxMessages: number;
  /** Registrations whose address lapsed unconfirmed, gone after `unconfirmedRegistrationDays` (§322). */
  unconfirmedRegistrations: number;
  registrations: number;
  participants: number;
  identityDocuments: number;
  healthNotes: number;
  /** Registrations whose emergency contact was cleared, seven days after the event (§421). */
  emergencyContacts: number;
  /** A minor's Strava and Instagram, kept from before the rule that stores none (§323, §324). */
  minorSocials: number;
  /** Group-run self-declarations whose identity document was cleared, seven days after the run (§503). */
  groupRunIdDocuments: number;
  auditLogs: number;
  /** Newsletter addresses never confirmed, and the newsletter's links nobody can use any more (§445). */
  newsletter: number;
  /** Invitations that ended unaccepted, gone after `endedInvitationDays` (§647). */
  invitations: number;
  /** Volunteer offers, gone thirty days after the event started (§754). */
  volunteers: number;
  /** The club's invitations to volunteer, gone with the offers, thirty days after the event started (§820). */
  volunteerInvitations: number;
  /** Raffle sign-ups, gone thirty days after the event started (§984). */
  raffleEntries: number;
  /** A race's results rows deleted with its registrations, three years after the race (§808). */
  results: number;
  /** A race's elite list, its names gone with its registrations, three years after the race (§895). */
  eliteEntries: number;
  /** Answers «Vin!» gone: thirty days after the event, seven unconfirmed, a cancelled event's at once (§811). */
  rsvps: number;
  /** The «Vii?» marks of events thirty days over (§818): a row of an event and a count, nothing personal. */
  rsvpAsks: number;
  /** Refusals of the «Vii?» question for a series gone a year (§823): an address and a series' key. */
  rsvpAskRefusals: number;
  /** «Nu mă mai întreba» links spent or past their life (§823): an address, a series' key and the hash of a secret. */
  rsvpRefuseTokens: number;
  /** Remembered browsers past their year (§811). */
  personSessions: number;
};

/**
 * The steps, by name — what a failure is reported as, and the only thing about it that leaves
 * this module: never the error's text, which can carry the SQL and the values in it.
 */
export const PRUNE_STEPS = [
  "identity-and-health",
  "group-run-identity-documents",
  "minor-socials",
  "job-runs",
  "rate-limit-buckets",
  "action-tokens",
  "sent-outbox",
  "orphan-outbox",
  "unconfirmed-registrations",
  "registrations-after-event",
  "audit-log",
  "newsletter",
  "invitations",
  "volunteers",
  "event-raffle-entries",
  "event-results",
  "event-elite-entries",
  "rsvps",
  "rsvp-ask-refusals",
  "person-sessions",
] as const;
export type PruneStep = (typeof PRUNE_STEPS)[number];

export type PruneFailure = { step: PruneStep; error: unknown };

/** The counts, and the steps that threw (§322): an empty list is a sweep that did all of it. */
export type PruneResult = PruneCounts & { failures: PruneFailure[] };

const daysBefore = (now: Date, days: number) => new Date(now.getTime() - days * 24 * 60 * 60_000);

function yearsBefore(now: Date, years: number): Date {
  const cutoff = new Date(now.getTime());
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  return cutoff;
}

/**
 * Every participant left with no registration at all goes too (`DECISIONS.md` §88): the address
 * and the name are kept "with the last registration" and not a day longer.
 */
/**
 * «No declaration of this registration is held» (§556): the condition every sweep that deletes a
 * registration adds, so a declaration an Administrator marked «Păstrează: reclamație / litigiu în
 * curs» — and the registration it belongs to — outlives its period until the hold is cleared. The
 * privacy notice's retention sentence («Dacă există o reclamație, un litigiu sau o procedură în curs,
 * documentul poate fi păstrat până la soluționarea definitivă a acesteia») is what this implements.
 */
function notHeld<T extends Record<string, unknown>>(db: Database<T>) {
  return notExists(
    db
      .select({ id: declarationAcceptances.id })
      .from(declarationAcceptances)
      .where(and(eq(declarationAcceptances.registrationId, registrations.id), eq(declarationAcceptances.retentionHold, true))),
  );
}

async function deleteOrphanParticipants<T extends Record<string, unknown>>(db: Database<T>): Promise<number> {
  const deleted = await db
    .delete(participants)
    .where(
      and(
        notExists(db.select({ id: registrations.id }).from(registrations).where(eq(registrations.participantId, participants.id))),
        // Nor an address the club invited (§647): the invitation's link is scoped to it until the invitation goes.
        notExists(db.select({ id: eventInvitations.id }).from(eventInvitations).where(eq(eventInvitations.participantId, participants.id))),
        /*
          Nor an address whose notice of a move is still to leave: «Schimbă adresa» moves a registration away and tells
          the old address so (`REGISTRATION_ADDRESS_REMOVED`), and the cascade would take that notice with the participant
          before it is sent. Gone with the next sweep once it has left. Only that notice: any other message of an address
          with nothing left at the club goes with it, as before.
        */
        notExists(
          db
            .select({ id: emailOutbox.id })
            .from(emailOutbox)
            .where(
              and(
                eq(emailOutbox.participantId, participants.id),
                eq(emailOutbox.messageType, "REGISTRATION_ADDRESS_REMOVED"),
                inArray(emailOutbox.status, ["PENDING", "PROCESSING"]),
              ),
            ),
        ),
      ),
    )
    .returning({ id: participants.id });
  return deleted.length;
}

/**
 * One statement group per window, each with its own cutoff, its own transaction and its own
 * `try`, and all of them safe to run again: a sweep that deletes nothing is the ordinary case,
 * since it runs every few minutes and these windows are measured in days.
 */
export async function pruneExpiredRows<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
): Promise<PruneResult> {
  const counts: PruneCounts = {
    jobRuns: 0,
    rateLimitBuckets: 0,
    actionTokens: 0,
    outboxMessages: 0,
    orphanOutboxMessages: 0,
    unconfirmedRegistrations: 0,
    registrations: 0,
    participants: 0,
    identityDocuments: 0,
    healthNotes: 0,
    emergencyContacts: 0,
    minorSocials: 0,
    groupRunIdDocuments: 0,
    auditLogs: 0,
    newsletter: 0,
    invitations: 0,
    volunteers: 0,
    volunteerInvitations: 0,
    raffleEntries: 0,
    results: 0,
    eliteEntries: 0,
    rsvps: 0,
    rsvpAsks: 0,
    rsvpAskRefusals: 0,
    rsvpRefuseTokens: 0,
    personSessions: 0,
  };
  const failures: PruneFailure[] = [];

  /** A step in its own transaction — a savepoint when `db` already is one — and its own `try`. */
  const step = async (name: PruneStep, work: (tx: Database<T>) => Promise<void>): Promise<void> => {
    try {
      await db.transaction(async (tx) => work(tx as unknown as Database<T>));
    } catch (error) {
      failures.push({ step: name, error });
    }
  };

  // First (§322): seven days after the event, the identity documents out of the declaration and
  // the health note out of the registration. The rows stay; the fields go. A minor's declaration
  // carries two documents, the parent's and the child's (§330), and both go together — the typed
  // names stay, as the signatures, for the three years the declaration is kept. The window whose
  // breach is special-category data runs before anything that could throw ahead of it.
  await step("identity-and-health", async (tx) => {
    const shortCutoff = daysBefore(now, RETENTION.identityAndHealthDaysAfterEvent);
    const recent = tx
      .select({ id: registrations.id })
      .from(registrations)
      .innerJoin(events, eq(events.id, registrations.eventId))
      .where(lt(events.startsAt, shortCutoff));
    const clearedDocuments = await tx
      .update(declarationAcceptances)
      .set({ idDocument: null, minorIdDocument: null })
      .where(
        and(
          or(isNotNull(declarationAcceptances.idDocument), isNotNull(declarationAcceptances.minorIdDocument)),
          inArray(declarationAcceptances.registrationId, recent),
        ),
      )
      .returning({ id: declarationAcceptances.id });
    const clearedHealth = await tx
      .update(registrations)
      .set({ healthNotes: null, healthConsentVersion: null, healthConsentAt: null, updatedAt: now })
      .where(and(isNotNull(registrations.healthNotes), inArray(registrations.id, recent)))
      .returning({ id: registrations.id });
    /*
      The emergency contact (§421): a third person's name and number, asked for race day and for
      nothing after it. Cleared with the documents and the note — a separate statement, so the
      count says how many rows lost a contact rather than a note — and kept no longer than seven
      days because nobody is rung about a race that is over.
    */
    const clearedContacts = await tx
      .update(registrations)
      .set({ emergencyContactName: null, emergencyContactPhone: null, updatedAt: now })
      .where(
        and(
          or(isNotNull(registrations.emergencyContactName), isNotNull(registrations.emergencyContactPhone)),
          inArray(registrations.id, recent),
        ),
      )
      .returning({ id: registrations.id });
    /*
      A corrected emergency contact (§645, «Modifică datele»): its old and new values leave the trail
      with the contact itself — the row keeps which field was corrected, by whom and when.
    */
    await scrubCorrectedAnswerValues(tx, recent, ["emergencyContactName", "emergencyContactPhone"]);
    counts.identityDocuments = clearedDocuments.length;
    counts.healthNotes = clearedHealth.length;
    counts.emergencyContacts = clearedContacts.length;
  });

  /*
    A group run's optional self-declaration is kept while the signer comes to the runs and until
    they ask for its deletion (§503):
    no step here takes the row. Only an identity document typed under a text that still named
    `{{idDocument}}` (before §418) is cleared, seven days after the run, as the race's is — second,
    beside it, for the same reason: an identity number is the data whose window matters most.
  */
  await step("group-run-identity-documents", async (tx) => {
    const ran = tx
      .select({ id: events.id })
      .from(events)
      .where(lt(events.startsAt, daysBefore(now, RETENTION.groupRunIdDocumentDaysAfterEvent)));
    const cleared = await tx
      .update(groupRunDeclarations)
      .set({ idDocument: null })
      .where(and(isNotNull(groupRunDeclarations.idDocument), inArray(groupRunDeclarations.eventId, ran)))
      .returning({ id: groupRunDeclarations.id });
    counts.groupRunIdDocuments = cleared.length;
  });

  /*
    No Strava or Instagram for a minor (§323): new submissions store none, decided on the day of
    registering — somebody under eighteen on the day the row's answers were written (`answers_written_at`, §654). Rows written before
    that rule kept what they were given, and the privacy notice says the club keeps none, so the
    sweep makes it true for them (§324) and keeps it true for any row written some other way.
    The same calendar rule as `isMinorOn`: the eighteenth birthday at midnight UTC.
  */
  await step("minor-socials", async (tx) => {
    const cleared = await tx
      .update(registrations)
      // The public list's tick goes with the socials (§500): with nothing left to show, a true
      // `list_socials` would only be a stale flag the list's `case` has to outvote.
      .set({ stravaUrl: null, instagramHandle: null, listSocials: false, updatedAt: now })
      .where(
        and(
          or(isNotNull(registrations.stravaUrl), isNotNull(registrations.instagramHandle), eq(registrations.listSocials, true)),
          isNotNull(registrations.birthDate),
          // The day the answers were written (§654): a restart's, not the creation's.
          sql`${registrations.answersWrittenAt} < ((${registrations.birthDate} + interval '18 years') AT TIME ZONE 'UTC')`,
        ),
      )
      .returning({ id: registrations.id });
    // A corrected Strava link or username goes from the trail with the socials (§645).
    await scrubCorrectedAnswerValues(
      tx,
      cleared.map((row) => row.id),
      SOCIAL_ANSWERS,
    );
    counts.minorSocials = cleared.length;
  });
  // After the step commits, as for the sweeps below: the public start list may have printed
  // these socials beside a name (§500), and its pages are filed under "places".
  if (counts.minorSocials > 0) revalidatePublicContent("places");

  await step("job-runs", async (tx) => {
    const deleted = await tx
      .delete(jobRuns)
      .where(lt(jobRuns.startedAt, daysBefore(now, RETENTION.jobRunsDays)))
      .returning({ id: jobRuns.id });
    counts.jobRuns = deleted.length;
  });

  await step("rate-limit-buckets", async (tx) => {
    const deleted = await tx
      .delete(rateLimitBuckets)
      .where(lt(rateLimitBuckets.windowStartsAt, daysBefore(now, RETENTION.rateLimitBucketsDays)))
      .returning({ key: rateLimitBuckets.key });
    counts.rateLimitBuckets = deleted.length;
  });

  /**
   * Thirty days after it stopped working, whichever way it stopped (§322): used, invalidated or
   * expired. Never merely old — a token issued yesterday with a fourteen-day life, never used,
   * is still the link in somebody's inbox, and none of the three conditions is true of it.
   */
  await step("action-tokens", async (tx) => {
    const tokenCutoff = daysBefore(now, RETENTION.spentTokensDays);
    const deleted = await tx
      .delete(emailActionTokens)
      .where(
        or(
          and(isNotNull(emailActionTokens.usedAt), lt(emailActionTokens.usedAt, tokenCutoff)),
          and(isNotNull(emailActionTokens.invalidatedAt), lt(emailActionTokens.invalidatedAt, tokenCutoff)),
          lt(emailActionTokens.expiresAt, tokenCutoff),
        ),
      )
      .returning({ id: emailActionTokens.id });
    counts.actionTokens = deleted.length;
  });

  // SENT only. A BOUNCED or COMPLAINED row is the one an organizer goes looking for.
  await step("sent-outbox", async (tx) => {
    const deleted = await tx
      .delete(emailOutbox)
      .where(
        and(
          eq(emailOutbox.status, "SENT"),
          isNotNull(emailOutbox.sentAt),
          lt(emailOutbox.sentAt, daysBefore(now, RETENTION.sentOutboxDays)),
        ),
      )
      .returning({ id: emailOutbox.id });
    counts.outboxMessages = deleted.length;
  });

  // About nobody (§322): no registration and no participant will ever take these rows with it.
  await step("orphan-outbox", async (tx) => {
    const deleted = await tx
      .delete(emailOutbox)
      .where(
        and(
          isNull(emailOutbox.registrationId),
          isNull(emailOutbox.participantId),
          lt(emailOutbox.createdAt, daysBefore(now, RETENTION.orphanOutboxDays)),
        ),
      )
      .returning({ id: emailOutbox.id });
    counts.orphanOutboxMessages = deleted.length;
    /*
      A visitor's message still holding its words after three days (§778): the relay gives a message up at twenty-four hours,
      so this is only the net under a worker that never ran — the notice (`{{relayQueue}}`) says the words are kept until the message
      leaves: seconds, and three days at the very most. The words go, the row is FAILED as the record.
    */
    await tx
      .update(emailOutbox)
      .set({
        status: "FAILED",
        lockedAt: null,
        nextAttemptAt: null,
        lastError: "the words were deleted by the retention sweep: no road carried the message in three days",
        payloadJson: DELETED_RELAY_PAYLOAD,
        bodyDeletedAt: now,
      })
      .where(
        and(
          inArray(emailOutbox.messageType, [...RELAY_MESSAGE_TYPES]),
          inArray(emailOutbox.status, ["PENDING", "PROCESSING"]),
          isNull(emailOutbox.bodyDeletedAt),
          lt(emailOutbox.createdAt, daysBefore(now, 3)),
        ),
      );
  });

  /**
   * An address never confirmed, a place never held (§322). `status = EXPIRED` beside the reason,
   * because a lapsed row can be restarted on the same row (§145) and a restart does not clear the
   * reason it once expired for: the status is what says it is still over.
   */
  await step("unconfirmed-registrations", async (tx) => {
    const lapsed = tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(
          eq(registrations.status, "EXPIRED"),
          eq(registrations.expiryReason, "EMAIL_CONFIRMATION_LAPSED"),
          lt(registrations.expiredAt, daysBefore(now, RETENTION.unconfirmedRegistrationDays)),
          notHeld(tx),
        ),
      );
    // The trail loses what the manual erase takes from it (§324) — a rename's two names, a typed
    // reason, the participant id — before the rows it describes go, in the same transaction.
    await scrubRegistrationsFromAudit(tx, lapsed);
    await tx.delete(declarationAcceptances).where(inArray(declarationAcceptances.registrationId, lapsed));
    const deleted = await tx.delete(registrations).where(inArray(registrations.id, lapsed)).returning({ id: registrations.id });
    counts.unconfirmedRegistrations = deleted.length;
    if (deleted.length > 0) counts.participants += await deleteOrphanParticipants(tx);
  });
  // The public cache (§333, public pages from cache) is told after the step commits, as for the
  // three-year delete below. A lapsed row held no place and never reached the start list, so no
  // page changes in fact; the rule is simply that a sweep deleting registrations says so, and
  // every such sweep is one more thing a count on a public page is made of.
  if (counts.unconfirmedRegistrations > 0) revalidatePublicContent("places");

  /**
   * Registrations of events that started more than the retention period ago, with their
   * declarations; then every participant left with no registration at all. Test rows go the
   * same way. Erase by hand (`admin-service.ts`) does the same for one person, sooner.
   */
  await step("registrations-after-event", async (tx) => {
    const eventCutoff = yearsBefore(now, RETENTION.registrationsYearsAfterEvent);
    // A registration whose declaration an Administrator holds for a complaint or a dispute (§556) is
    // skipped — the row and its declaration — until the hold is cleared, and then goes on the next run.
    const stale = tx
      .select({ id: registrations.id })
      .from(registrations)
      .innerJoin(events, eq(events.id, registrations.eventId))
      .where(and(lt(events.startsAt, eventCutoff), notHeld(tx)));
    // An audit row written after the event (a check-in, a rename on race day) is younger than
    // the registration's window and would outlive it with the name in it: scrubbed as an erase
    // scrubs (§324), before the delete.
    await scrubRegistrationsFromAudit(tx, stale);
    await tx.delete(declarationAcceptances).where(inArray(declarationAcceptances.registrationId, stale));
    const deleted = await tx.delete(registrations).where(inArray(registrations.id, stale)).returning({ id: registrations.id });
    counts.registrations = deleted.length;
    if (deleted.length > 0) counts.participants += await deleteOrphanParticipants(tx);
  });
  // An old race's page still shows its start list, from the public cache (§333): the names that
  // retention has just removed must leave it too. After the step's commit.
  if (counts.registrations > 0) revalidatePublicContent("places");

  await step("audit-log", async (tx) => {
    const deleted = await tx
      .delete(auditLogs)
      .where(lt(auditLogs.createdAt, yearsBefore(now, RETENTION.auditLogYears)))
      .returning({ id: auditLogs.id });
    counts.auditLogs = deleted.length;
  });

  /**
   * The newsletter (§445): an address never confirmed is gone once its confirmation link can no
   * longer work — the club's email-link window («Termene», `confirmationHours`, §377), counted
   * from the last time the form was sent with it, and no live link left (one minted under a longer
   * window before the club shortened it still runs its course). Somebody else may have typed it;
   * nothing was ever sent to it but the one confirmation message. The links themselves go thirty
   * days after they stopped working, the rule of the action tokens above. A confirmed subscriber
   * stays until they unsubscribe, which deletes them at once.
   */
  await step("newsletter", async (tx) => {
    const { confirmationHours } = await currentDeadlines(tx);
    const unconfirmed = await tx
      .delete(newsletterSubscribers)
      .where(
        and(
          isNull(newsletterSubscribers.confirmedAt),
          lt(newsletterSubscribers.updatedAt, new Date(now.getTime() - confirmationHours * 60 * 60_000)),
          notExists(
            tx
              .select({ id: newsletterTokens.id })
              .from(newsletterTokens)
              .where(
                and(
                  eq(newsletterTokens.subscriberId, newsletterSubscribers.id),
                  eq(newsletterTokens.purpose, "CONFIRM"),
                  isNull(newsletterTokens.usedAt),
                  isNull(newsletterTokens.invalidatedAt),
                  sql`${newsletterTokens.expiresAt} > ${now.toISOString()}::timestamptz`,
                ),
              ),
          ),
        ),
      )
      .returning({ id: newsletterSubscribers.id });
    const tokenCutoff = daysBefore(now, RETENTION.spentTokensDays);
    const links = await tx
      .delete(newsletterTokens)
      .where(
        or(
          and(isNotNull(newsletterTokens.usedAt), lt(newsletterTokens.usedAt, tokenCutoff)),
          and(isNotNull(newsletterTokens.invalidatedAt), lt(newsletterTokens.invalidatedAt, tokenCutoff)),
          lt(newsletterTokens.expiresAt, tokenCutoff),
        ),
      )
      .returning({ id: newsletterTokens.id });
    counts.newsletter = unconfirmed.length + links.length;
  });

  /*
    An invitation that ended unaccepted (§647): withdrawn, or past its deadline — stamped by the sweep
    or not (a cancelled event's open invitations are never swept, §331) — deleted thirty days after it
    ended, with its link (`on delete cascade`), and then the address's participant row when nothing
    else holds it. An accepted invitation is never taken here: it goes with its registration.
  */
  await step("invitations", async (tx) => {
    const deleted = await tx
      .delete(eventInvitations)
      .where(
        and(
          isNull(eventInvitations.acceptedAt),
          sql`coalesce(${eventInvitations.withdrawnAt}, ${eventInvitations.expiredAt}, ${eventInvitations.expiresAt}) < ${daysBefore(now, RETENTION.endedInvitationDays).toISOString()}::timestamptz`,
        ),
      )
      .returning({ id: eventInvitations.id });
    counts.invitations = deleted.length;
    if (deleted.length > 0) counts.participants += await deleteOrphanParticipants(tx);
  });

  /*
    A volunteer's offer (§754): a name, an address and a telephone number given to organize the help at one
    event, with no claim behind it. Deleted thirty days after the event's start — whatever its state,
    «Anulat» included — and the privacy notice's section 7 says so; an offer entered after the start, thirty
    days after its entry. The row's own age is asked too, so one wrong year typed in the editor (2025 for
    2026) never takes a whole list at the next run, offers made yesterday among them. The roles stay with the
    event: they hold no name. Since §821 an event's page may name the volunteers who ticked (the public list), so the cache is told after the commit.
    A volunteer's signed agreement (§998, `event_volunteer_documents`) and an upload of it left half-sent go with the row, in this
    same statement, by their `ON DELETE CASCADE`: the file never outlives the person's data.
  */
  await step("volunteers", async (tx) => {
    const cutoff = daysBefore(now, RETENTION.volunteerDaysAfterEvent);
    const over = tx.select({ id: events.id }).from(events).where(lt(events.startsAt, cutoff));
    const deleted = await tx
      .delete(eventVolunteers)
      .where(and(inArray(eventVolunteers.eventId, over), lt(eventVolunteers.createdAt, cutoff)))
      .returning({ id: eventVolunteers.id });
    counts.volunteers = deleted.length;
    /*
      The club's invitations to volunteer (§820) go in the same step and by the same clock: an address the club typed, and its line to
      the person, kept thirty days after the event's start whatever became of the invitation — used, withdrawn or never opened. (An event
      always has a start, even while its date is still to be announced: the placeholder the organizer typed is the clock, as for the
      offers.) Counted on their own line: the notice's one sentence says they go with the offers, and the log says how many of each.
      Nothing public showed one.
    */
    const invitations = await tx
      .delete(eventVolunteerInvitations)
      .where(and(inArray(eventVolunteerInvitations.eventId, over), lt(eventVolunteerInvitations.sentAt, cutoff)))
      .returning({ id: eventVolunteerInvitations.id });
    counts.volunteerInvitations = invitations.length;
  });
  // The event page's card «Voluntarii» (§821) is filed under "places": the names this step has just removed must leave it too. After the step's commit.
  if (counts.volunteers > 0) revalidatePublicContent("places");

  /*
    The raffle's sign-ups (§984): who signed up for an event's raffle, the name typed on the form, the rules' acceptance with its trace
    or its recorder — kept to hold the draw and as proof of the acceptance. Deleted thirty days after the event's start, as the volunteers'
    offers are, and the privacy notice's sections 5 and 7 say so; the row's own age is asked too, so one wrong year typed in the editor
    never takes a sign-up of yesterday. A row the step above left without its volunteer went with it already (`ON DELETE CASCADE`), as
    one of a registration erased or swept goes with it. Nothing public shows a sign-up, so no cache needs telling.
  */
  await step("event-raffle-entries", async (tx) => {
    const cutoff = daysBefore(now, RETENTION.raffleDaysAfterEvent);
    const over = tx.select({ id: events.id }).from(events).where(lt(events.startsAt, cutoff));
    const deleted = await tx
      .delete(eventRaffleEntries)
      .where(and(inArray(eventRaffleEntries.eventId, over), lt(eventRaffleEntries.createdAt, cutoff)))
      .returning({ id: eventRaffleEntries.id });
    counts.raffleEntries = deleted.length;
  });

  /*
    A race's results (§808): a result row holds a race number, a time, the positions and the category — the sex and the age band of a
    person — and, for a runner typed by hand, a name, a sex and a birth date the club wrote, and the moment and the staff member of the
    agreement to the name (`name_agreed_at`, §810). The privacy notice says the results stay as
    long as the race's registrations (sections 4 and 7), so they go with them: three years after the race the rows go, every one the
    registrations step above left without a registration — the typed runners', the erased and the deleted ones'. The rows go whole, so the
    typed name and its agreement go together (the two columns are never cleared on their own). A registration an
    Administrator holds (§556) is still there, and its row stays with it until the hold is cleared; the next run takes it. Nothing is
    kept of an old race's ranking, so no other runner's place can move, and the page that showed it by race number stops at this same
    moment by the clock (`resultsShownAt`, §1153) — under an older notice it closed with the public list long before (§421) —, so no
    cache needs telling.
  */
  await step("event-results", async (tx) => {
    const over = tx.select({ id: events.id }).from(events).where(lt(events.startsAt, yearsBefore(now, RETENTION.registrationsYearsAfterEvent)));
    const deleted = await tx
      .delete(eventResults)
      .where(and(inArray(eventResults.eventId, over), isNull(eventResults.registrationId)))
      .returning({ id: eventResults.id });
    counts.results = deleted.length;
  });

  /*
    A race's elite list (§895): a name the club typed to print on a bib, and the number it gave it — not a registration,
    yet a real person's name. It goes by the race's registrations' clock: three years after the race, with the results
    above. The race's own row stays, so this is the only thing that takes the names before an event is deleted. No page
    shows them, so no cache needs telling.
  */
  await step("event-elite-entries", async (tx) => {
    const over = tx.select({ id: events.id }).from(events).where(lt(events.startsAt, yearsBefore(now, RETENTION.registrationsYearsAfterEvent)));
    const deleted = await tx.delete(eventEliteEntries).where(inArray(eventEliteEntries.eventId, over)).returning({ id: eventEliteEntries.id });
    counts.eliteEntries = deleted.length;
  });

  /*
    The answer «Vin!» (§811): an address and, if the person ticked it, a name — kept to count and show who comes, and for nothing else.
    Three windows, one statement (`event_rsvp_tokens` go with their answer, `on delete cascade`): thirty days after the event's end (its
    start when it has none), seven days after the typing for an answer whose address never used the emailed link, and at once — at the next
    run — for an event that was cancelled. **A row the «Vii?» question made** (§823, `asked_at`) **leaves after the seven days only once its
    event has started**: the club may send the question a week ahead, so a still-unanswered row would otherwise be swept hours before the
    event, taking the person's «Nu vin» with it. The privacy notice's section 7 says exactly this. The row's own age is NOT asked for the
    first window, unlike the volunteers': an answer can only be given before the start, so it is never newer than the event. Nothing
    public shows a cancelled or finished event's count (the gate is closed), so no cache needs telling.
  */
  await step("rsvps", async (tx) => {
    const finished = tx
      .select({ id: events.id })
      .from(events)
      .where(or(eq(events.eventStatus, "CANCELLED"), sql`coalesce(${events.endsAt}, ${events.startsAt}) < ${daysBefore(now, RETENTION.rsvpDaysAfterEvent).toISOString()}::timestamptz`));
    const started = tx.select({ id: events.id }).from(events).where(lt(events.startsAt, now));
    const deleted = await tx
      .delete(eventRsvps)
      .where(
        or(
          inArray(eventRsvps.eventId, finished),
          and(
            isNull(eventRsvps.confirmedAt),
            lt(eventRsvps.createdAt, daysBefore(now, RETENTION.rsvpUnconfirmedDays)),
            or(isNull(eventRsvps.askedAt), inArray(eventRsvps.eventId, started)),
          ),
        ),
      )
      .returning({ id: eventRsvps.id });
    counts.rsvps = deleted.length;
    /*
      The day-before question's mark (§818) goes with the event's other rows, thirty days after its end — NOT at a cancellation: a
      cancelled event put back on the same day must not be asked a second time, and the row holds nothing personal (an event id and a
      count). The unanswered rows it made are the seven-day window above; the messages are the outbox's.
    */
    const over = tx
      .select({ id: events.id })
      .from(events)
      .where(sql`coalesce(${events.endsAt}, ${events.startsAt}) < ${daysBefore(now, RETENTION.rsvpDaysAfterEvent).toISOString()}::timestamptz`);
    const askDeleted = await tx.delete(eventRsvpAsks).where(inArray(eventRsvpAsks.eventId, over)).returning({ id: eventRsvpAsks.id });
    counts.rsvpAsks = askDeleted.length;
  });

  /*
    The refusal's own rows (§823), a step of their own so that a failure here never rolls back the answers' thirty-day deletion above.
    First the links: «Nu mă mai întreba» (`rsvp_refuse_tokens`) is dead once spent or past its life (sixty days after the event's start), and
    holds an address until then. Then the refusals themselves.
  */
  await step("rsvp-ask-refusals", async (tx) => {
    const tokens = await tx
      .delete(rsvpRefuseTokens)
      .where(or(isNotNull(rsvpRefuseTokens.usedAt), lt(rsvpRefuseTokens.expiresAt, now)))
      .returning({ id: rsvpRefuseTokens.id });
    counts.rsvpRefuseTokens = tokens.length;
    /*
      A refusal of the question for a series (§823) lives while its series does and a year after the series' last date
      (`rsvpAskRefusalDaysAfterSeries`). A series is not a row — the listing groups events by type and default-language title
      (`seriesKey`) — so the latest start of each key is read here, with that same function, from the few hundred events there are, and only
      when a refusal exists at all. A refusal whose series has no date ahead or within the year is gone; its key may be an event alone
      (`event:<id>`, an event with no default-language title), which lives as long as that event does.
    */
    const refusals = await tx.select({ id: rsvpAskRefusals.id, seriesKey: rsvpAskRefusals.seriesKey }).from(rsvpAskRefusals);
    if (refusals.length > 0) {
      const dated = await tx
        .select({ id: events.id, type: events.type, title: eventTranslations.title, startsAt: events.startsAt })
        .from(events)
        .leftJoin(eventTranslations, and(eq(eventTranslations.eventId, events.id), eq(eventTranslations.locale, routing.defaultLocale)));
      const latest = new Map<string, number>();
      for (const row of dated) {
        const key = row.title !== null ? seriesKey({ type: row.type, title: row.title }) : `event:${row.id}`;
        latest.set(key, Math.max(latest.get(key) ?? 0, row.startsAt.getTime()));
      }
      const cutoff = daysBefore(now, RETENTION.rsvpAskRefusalDaysAfterSeries).getTime();
      const gone = refusals.filter((refusal) => (latest.get(refusal.seriesKey) ?? 0) < cutoff).map((refusal) => refusal.id);
      if (gone.length > 0) {
        const removed = await tx.delete(rsvpAskRefusals).where(inArray(rsvpAskRefusals.id, gone)).returning({ id: rsvpAskRefusals.id });
        counts.rsvpAskRefusals = removed.length;
      }
    }
  });

  /* A remembered browser (§811) is good for a year from its last answer; past it the row is a hash nobody can present any more. */
  await step("person-sessions", async (tx) => {
    const deleted = await tx.delete(personSessions).where(lt(personSessions.expiresAt, now)).returning({ id: personSessions.id });
    counts.personSessions = deleted.length;
  });

  return { ...counts, failures };
}

/** Total rows removed, for the one line the job logs. The counts only — never the failures. */
export function totalPruned(counts: PruneCounts): number {
  return (
    counts.jobRuns +
    counts.rateLimitBuckets +
    counts.actionTokens +
    counts.outboxMessages +
    counts.orphanOutboxMessages +
    counts.unconfirmedRegistrations +
    counts.registrations +
    counts.participants +
    counts.identityDocuments +
    counts.healthNotes +
    counts.emergencyContacts +
    counts.minorSocials +
    counts.groupRunIdDocuments +
    counts.auditLogs +
    counts.newsletter +
    counts.invitations +
    counts.volunteers +
    counts.volunteerInvitations +
    counts.results +
    counts.eliteEntries +
    counts.rsvps +
    counts.rsvpAsks +
    counts.rsvpAskRefusals +
    counts.rsvpRefuseTokens +
    counts.personSessions
  );
}

/**
 * What `job_runs.last_error` says about a sweep that failed (§322): the step names and nothing
 * else — `retention:registrations-after-event,audit-log`. `jobs/health.ts` reads the prefix.
 */
export const RETENTION_ERROR_PREFIX = "retention:";

/**
 * What a log line may say about a failed step's error: the SQLSTATE when the driver gave one
 * (`57014`, a statement timeout), the error's class otherwise. Never the message, which is where
 * PostgreSQL puts the values of the row it refused.
 */
export function failureKind(error: unknown): string {
  const code = (error as { code?: unknown; cause?: { code?: unknown } } | null)?.code ?? (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
  return error instanceof Error ? error.name : "error";
}

export function retentionErrorSummary(failures: readonly PruneFailure[]): string | null {
  return failures.length === 0 ? null : `${RETENTION_ERROR_PREFIX}${failures.map((failure) => failure.step).join(",")}`;
}
