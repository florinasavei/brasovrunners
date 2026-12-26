import { and, eq, inArray } from "drizzle-orm";
import type { EmailActionTokenPurpose } from "@/db/schema/email-action-tokens";
import type { EmailMessageType } from "@/db/schema/email-outbox";
import { eventRsvps } from "@/db/schema/event-rsvps";
import { participants } from "@/db/schema/participants";
import { type Registration, registrations } from "@/db/schema/registrations";
import { CLUB_TIME_ZONE, formatDay, formatTime } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import { releaseDeadlineOfHold } from "@/modules/registrations/domain/unsigned-release";
import { declarationPdfAudienceAfterMove } from "@/modules/registrations/domain/address-change";
import { eventDay, howItWentOpen, howItWentUrl } from "@/modules/feedback/links";
import type { Locale } from "@/i18n/routing";
import { issueActionToken } from "@/modules/action-tokens/repository";
import { readEventChanges, readEventNoticeWords } from "@/modules/events/domain/event-changes";
import { hasRouteSection, partitionEventLinks } from "@/modules/events/domain/route-section";
import { routeGpxFileName, routeGpxHeaders } from "@/modules/events/domain/route-gpx";
import { offeredRouteGpx } from "@/modules/content/events/route-gpx";
import { getStorage, isStorageConfigured } from "@/modules/media/storage";
import { localizedSchedule, programmeLines, readScheduleItems } from "@/modules/events/domain/schedule";
import { type EventNotificationRow, eventNotificationDetailsIn, findEventNotificationRows, findEventStartsAt } from "@/modules/events/repository";
import { placeToBeAnnouncedWords } from "@/modules/events/calendar-labels";
import { nightShape } from "@/modules/events/domain/night";
import { clubNightEvent } from "@/modules/events/night-event";
import { newCheckinCode } from "@/modules/registrations/checkin-code";
import { LIST_CONSENT_TOKEN_HOURS } from "@/modules/registrations/list-consent";
import { env } from "@/shared/config/env";
import type { EmailAttachment, OutgoingEmail } from "@/infrastructure/email/adapter";
import { declarationWords } from "@/modules/registrations/declaration-labels";
import { findSignedDeclaration, renderSignedDeclarationPdf } from "@/modules/registrations/signed-declaration";
import { renderGroupRunDeclarationPdf } from "@/modules/group-run-declarations/pdf";
import {
  findRunSeries,
  findSignedGroupRunDeclaration,
  groupRunDeclarationIdOf,
  nextDateOfRun,
  setGroupRunDeclarationViewToken,
} from "@/modules/group-run-declarations/repository";
import { seriesRhythmPhrase } from "@/modules/group-run-declarations/series";
import { generateTokenSecret, hashTokenSecret } from "@/modules/action-tokens/domain/token-secret";
import { bulkCopyRecipients, declarationPdfAudience, isClubCopy, isParticipantMessage } from "./domain/club-notices";
import { type CalendarPart, calendarPartFor } from "./domain/calendar-part";
import { renderCalendarPart } from "./calendar-part";
import { calendarRsvpToForSending } from "./calendar-rsvp";
import { CANNOT_COME_MESSAGES, cannotComeApplies, cannotComeUrlOf, reconfirmApplies, reconfirmUrlOf } from "./domain/cannot-come";
import { CONFIRMATION_RETRY_LEAST_LEFT_MS, isConfirmationRetry } from "./domain/automatic-sends";
import { type HoldLapsedNext, holdLapsedNext } from "./domain/hold-lapsed";
import { registrationState } from "@/modules/events/domain/registration-window";
import { offeredGroupRunDeclarationKey } from "@/modules/legal-documents/domain/keys";
import { declarationAsksMinorToSign, findCurrentApprovedDocument } from "@/modules/legal-documents/repository";
import { missingAnswers } from "@/modules/registrations/missing-answers";
import {
  organizerQrApplies,
  organizerSignLinkApplies,
  readOrganizerAskReconfirm,
  readOrganizerIncludeProgramme,
  readOrganizerIncludeRouteGpx,
  readOrganizerMessagePayload,
  readOrganizerSendQr,
  readOrganizerSignLink,
} from "./domain/organizer-message";
import { registrationStatusWords } from "./domain/registration-status-words";
import { readEmailCopyForSending } from "./email-copy";
import { DEFAULT_TOKEN_HOURS } from "./domain/token-lifetime";
import { formatDeadlineInSentence } from "./domain/deadline-in-sentence";
import { currentDeadlines } from "@/modules/deadlines/deadlines";
import { emailLinkExpiresAt, reminderHoursFor } from "@/modules/deadlines/domain/deadlines";
import {
  awaitingSignatureOnAddress,
  extendHeldFamilyEntry,
  findFamilyEntryById,
  linkFamilyEntryToken,
  personOfEntry,
  registeredOnAddress,
  registeredOnAddressWithStates,
} from "@/modules/registrations/family-entries";
import { familyReservationHoldsAt, reservedUntilPhrase } from "@/modules/registrations/domain/family-reservation";
import { eventInvitations } from "@/db/schema/event-invitations";
import { eventVolunteerInvitations } from "@/db/schema/event-volunteer-invitations";
import { eventVolunteers } from "@/db/schema/event-volunteers";
import { renderVolunteerAgreementPdf, VOLUNTEER_AGREEMENT_PDF_NAME } from "@/modules/volunteers/agreement-pdf";
import { canonicalOrNull, mintVolunteerAgreementLink, tasksWords, volunteerRoles } from "@/modules/volunteers/agreement";
import { mintRsvpLinks } from "@/modules/rsvp/rsvp";
import { invitationStandingOf } from "@/modules/volunteers/domain/access";
import { isVolunteerMinor, roleLabel, roleTakesPeople, rolesWithCategoryWords, volunteerContactsOf, volunteerEventAhead } from "@/modules/volunteers/domain/volunteer";
import { mintVolunteerInvitationLink } from "@/modules/volunteers/invitation-link";
import { volunteerPointAtSend } from "@/modules/volunteers/point-mail";
import { readPublicVolunteerRoles } from "@/modules/volunteers/volunteers";
import { mintVolunteerGuardianLink } from "@/modules/volunteers/guardian";
import { shopOrders } from "@/db/schema/shop";
import { readShopSettings } from "@/modules/content/shop/settings";
import { isUuid } from "@/shared/ids";
import { events } from "@/db/schema/events";
import { countEligibleWaitlisted, countOccupied, offersWaitlistAutomatically, readWaitlistPosition } from "@/modules/registrations/repository";
import { computeOccupied, hasDirectAvailability } from "@/modules/registrations/domain/capacity";
import { announcedCapacity } from "@/modules/registrations/domain/kept-places";
import { newcomerJoinsLine, publicEntryQueues, waitlistHasRoom } from "@/modules/registrations/domain/waitlist";
import type { FamilySitting, PendingFamilyEntry } from "@/db/schema/family-entries";
import {
  extendHeldVerificationLink,
  extendSittingLinks,
  findSittingById,
  linkSittingToken,
  sittingEarlierEmailSent,
  sittingPendingRegistrations,
  sittingPeople,
  sittingStillOpen,
} from "@/modules/registrations/family-sitting";
import { compareFamilyOrder, SITTING_HELD, withFamilyRank } from "@/modules/registrations/domain/family-sitting";
import { formatRaceNumber, raceNumberOf } from "@/modules/registrations/domain/race-number";
import { isTerminalStatus } from "@/modules/registrations/domain/state-machine";
import { readAddressCap } from "@/modules/registrations/address-cap";
import { SIGNABLE_STATUSES } from "@/modules/registrations/domain/family-signing";
import { confirmationDueMoment, participationWindowOpen } from "@/modules/registrations/domain/hold-deadlines";
import { readWeatherMode, weatherShown } from "@/modules/weather/domain/mode";
import { forecastForEvent } from "@/modules/weather/source";
import { renderNewsletterRow } from "@/modules/newsletter/render";
import { renderInvitationRow } from "./invitation-render";
import { buildOutgoingEmail, type TemplateData } from "./templates";
import { readNotRevivedRefs, readUnreachableWindowFacts } from "./outage-grace-words";
import { emailEventFacts } from "./event-facts-row";
import { type EmailRenderer, OutboxMessageWithdrawn, type OutboxRow } from "./outbox";
import type { DeadlineRebase } from "./deadline-rebase";
import { audienceOf } from "./domain/email-audience";
import { signInStepsOf, zitadelInviteButton, zitadelInviteSubject } from "@/modules/staff-identity/domain/zitadel-invite";

/**
 * Turns one outbox row into the message to send (AGENTS.md §16.1, §16.3; BR-REQ-080-01).
 *
 * Fills the seam `notifications/outbox.ts` left for exactly this: looks up the participant,
 * registration and event the row points at, and — for a message type that carries an action
 * link — mints a fresh token right here, at send time, via the real `issueActionToken` (which
 * also invalidates whatever it is superseding, scoped exactly as every other caller of it is).
 * See `outbox.ts`'s `EmailRenderer` doc for why token issuance belongs here and not at enqueue
 * time: §14.5 forbids a secret anywhere durable and backed up, `email_outbox` included.
 */

const TOKEN_PURPOSE_BY_MESSAGE_TYPE: Partial<Record<EmailMessageType, EmailActionTokenPurpose>> = {
  VERIFY_REGISTRATION_EMAIL: "VERIFY_REGISTRATION_EMAIL",
  COMPLETE_DECLARATION: "COMPLETE_DECLARATION",
  WAITLIST_SPOT_OFFER: "WAITLIST_OFFER",
  REGISTRATION_CONFIRMED: "MANAGE_REGISTRATION",
  REGISTRATION_MANAGE_LINK: "MANAGE_REGISTRATION",
  // The participant's copy of the signed declaration (§95): the PDF attached, and the same
  // manage link the confirmation carries, so the PDF is also one click away when a mail client
  // strips attachments.
  DECLARATION_SIGNED: "MANAGE_REGISTRATION",
  // "Can't come? cancel here" (§81): the same manage link the confirmation carries.
  EVENT_REMINDER: "MANAGE_REGISTRATION",
  // The number given by hand (§105): the confirmation's facts and link, with the new number.
  BIB_ASSIGNED: "MANAGE_REGISTRATION",
  // Scoped to the participant, never to a registration (§12.8): the "my registrations" link.
  PROFILE_MANAGE_LINK: "MANAGE_PROFILE",
  // The wish recorded at the desk (§1017): its one button is the public list's own switch, the way back in one tap — the same
  // `LIST_CONSENT` page the confirmation's second token opens, minted here at the send and superseding the older one (§12.8).
  LIST_CONSENT_RECORDED: "LIST_CONSENT",
  // Another person on the same address, confirmed from the inbox (§389, §446) — only while the
  // address has room and the posted form is still kept; at the club's limit the message carries no
  // link, and nothing is minted for it.
  REGISTER_ANOTHER_PERSON: "REGISTER_ANOTHER_PERSON",
};

/**
 * Where each purpose's link opens: a page of its own, the secret in its path. Another person on one
 * address (§389, §446) opens `/registrations/family/[token]`, built below once the kept form is
 * found — it is minted only then.
 */
const ROUTE_BY_PURPOSE: Record<
  // An invitation's link (§647) is minted by its own renderer (`invitation-render.ts`), never by this table.
  Exclude<EmailActionTokenPurpose, "REGISTER_ANOTHER_PERSON" | "ACCEPT_INVITATION">,
  | "/registrations/confirm/[token]"
  | "/registrations/declare/[token]"
  | "/registrations/manage/[token]"
  | "/registrations/mine/[token]"
  | "/registrations/list/[token]"
> = {
  VERIFY_REGISTRATION_EMAIL: "/registrations/confirm/[token]",
  COMPLETE_DECLARATION: "/registrations/declare/[token]",
  WAITLIST_OFFER: "/registrations/declare/[token]",
  MANAGE_REGISTRATION: "/registrations/manage/[token]",
  // "My registrations" (BR-REQ-036-04, `DECISIONS.md` §77); the M4 profile will share the purpose.
  MANAGE_PROFILE: "/registrations/mine/[token]",
  // The public list's own switch (BR-REQ-039-01): never a message's main action, always the
  // confirmation's second token — see below.
  LIST_CONSENT: "/registrations/list/[token]",
};


type RendererDb = Parameters<EmailRenderer>[1];

/** Every language's row of what a message needs about one event (`findEventNotificationRows`). */
export type EventRowsReader = (db: RendererDb, eventId: string) => Promise<readonly EventNotificationRow[]>;

/**
 * The renderer for one batch of the outbox (§373, email follow-up): `renderOutboxMessage`, with
 * each event's texts read once for the whole batch rather than once per message.
 *
 * Both halves of a message need the event's words — the registration's language first, the other
 * language after the rule (§96) — and one query already brings every language's row
 * (`findEventNotificationRows`). A batch of twenty reminders for one race is then one read, not
 * twenty, and not the forty a second read per half would have been. Everything else stays per
 * message: the registration, the participant and the token are the row's own.
 *
 * One renderer per `processOutboxBatch` call, never a module-level memo: the event's words are
 * read at send time (§331 — nothing an event held before a save reaches a runner), and a batch
 * lasts seconds, so the reads a batch shares are as fresh as the batch. A read that fails is not
 * remembered — the next row of the batch asks again — because a failed render is final
 * (`AGENTS.md` §16.1, `processOutboxBatch`).
 *
 * `readEventRows` is the seam a test counts reads through; the send path passes nothing.
 *
 * `replyTo` is the Reply-To the sender sets (§442, «Adresa de contact afișată»), so the line
 * "or reply to this email" is there exactly when a reply reaches somebody. Absent, `EMAIL_REPLY_TO`.
 */
export function createOutboxRenderer(options: { readEventRows?: EventRowsReader; replyTo?: string } = {}): EmailRenderer {
  const replyTo = options.replyTo ?? env.EMAIL_REPLY_TO ?? undefined;
  const read: EventRowsReader = options.readEventRows ?? ((db, eventId) => findEventNotificationRows(db, eventId));
  const byEvent = new Map<string, Promise<readonly EventNotificationRow[]>>();
  const eventRows = (db: RendererDb, eventId: string) => {
    let rows = byEvent.get(eventId);
    if (!rows) {
      rows = read(db, eventId);
      rows.catch(() => byEvent.delete(eventId));
      byEvent.set(eventId, rows);
    }
    return rows;
  };
  /*
    «Atașează traseul (GPX)» (§987): the route's file read from the store once per batch by its key, as the event's rows
    are above — a send's twenty rows in one batch read it once, not twenty times. Only a file the store gave is kept for
    the batch: a read that gave nothing is asked again by the next row, as a failed read of the rows is.
  */
  const gpxFiles = new Map<string, Promise<Buffer | null>>();
  const routeGpxBytes = (key: string) => {
    let file = gpxFiles.get(key);
    if (!file) {
      file = readRouteGpxBytes(key);
      void file.then((bytes) => {
        if (!bytes) gpxFiles.delete(key);
      });
      gpxFiles.set(key, file);
    }
    return file;
  };
  return (row, db, now, rebase) => renderRow(row, db, now, eventRows, replyTo, rebase ?? null, routeGpxBytes);
}

/**
 * The route's GPX as the store gives it now (§987), or null when it gives none — a key that is not there, a store having
 * a bad minute. Never throws: the file rides beside the organizers' words, and a participant's email leaves without it
 * rather than not at all (`renderRow` says so in the log, and the line under the words then gives the link alone).
 */
async function readRouteGpxBytes(key: string): Promise<Buffer | null> {
  try {
    const bytes = await getStorage().get(key);
    return bytes && bytes.byteLength > 0 ? bytes : null;
  } catch (error) {
    // Why the store said no — a wrong key, its credentials, a timeout — for whoever reads the log in race week; never the file or its address.
    console.warn("[email-outbox] the store refused the route's GPX", { reason: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

/** One message on its own — a renderer whose batch is this one row (tests, one-off callers). */
export const renderOutboxMessage: EmailRenderer = (row, db, now, rebase) => createOutboxRenderer()(row, db, now, rebase);

async function renderRow(
  row: OutboxRow,
  db: RendererDb,
  now: Date,
  eventRows: (db: RendererDb, eventId: string) => Promise<readonly EventNotificationRow[]>,
  replyTo: string | undefined,
  rebase: DeadlineRebase | null = null,
  /** The route's GPX from the store by its key (§987), read once per batch (`createOutboxRenderer`). */
  routeGpxBytes: (key: string) => Promise<Buffer | null> = readRouteGpxBytes,
): Promise<OutgoingEmail> {
  const locale = row.locale as Locale;

  // A group run's self-declaration (§393) is about no registration: its own, shorter path.
  if (row.messageType === "GROUP_RUN_DECLARATION_SIGNED" || row.messageType === "GROUP_RUN_DECLARATION_ARCHIVE") {
    return renderGroupRunDeclarationRow(row, db, now, eventRows, replyTo);
  }
  // The newsletter (§445) is about a subscriber, never a registration: its own path too — and so is «Vii mâine la …?» (§818), asked of a subscriber.
  if (row.messageType === "NEWSLETTER_CONFIRM" || row.messageType === "NEWSLETTER" || row.messageType === "NEW_EVENT_ALERT" || row.messageType === "RSVP_ASK") {
    return renderNewsletterRow(row, db, now, eventRows, replyTo);
  }
  // An invitation (§647) is about an invitation, before any registration: its own path, its own link.
  if (row.messageType === "EVENT_INVITATION") {
    return renderInvitationRow(row, db, now, eventRows, replyTo);
  }

  /*
    The club's copy of a participant's message (§320; `enqueueClubCopies` in `outbox.ts`).

    The same words the participant read, for a club mailbox — and nothing the participant alone
    may hold: no token is minted, so there is no action button, no manage link, no "take me off
    the list" link and no PDF-by-link; no check-in code or QR, which is what the desk hands a
    race number against; and no attachment, neither the signed declaration nor the calendar
    file. The subject and the first line say it is the club's copy and that the personal links
    were taken out. Its row carries no `participantId`, which on its own already keeps the token
    branches below shut; the flag closes them again explicitly, so a hand-made row that named a
    participant would still mint nothing.
  */
  const clubCopy = isClubCopy(row.payloadJson);
  /*
    A bulk send's one club copy (§419, `enqueueBulkClubCopies`): no registration and no participant
    behind it, the event's id and the number of recipients in its payload. It greets the club and
    names nobody.
  */
  const bulkRecipients = row.registrationId ? null : bulkCopyRecipients(row.payloadJson);

  const [stored] = row.registrationId
    ? await db.select().from(registrations).where(eq(registrations.id, row.registrationId)).limit(1)
    : [];
  /*
    The deadline this send moves (§513, `deadline-rebase.ts`): counted from the send, so the words
    («până la …»), the offer's length and the link's own life all say the deadline the runner has
    once the message has left — `processOutboxBatch` writes the same value after the provider takes
    it. Only on the registration the plan was made for; everything else reads the row as stored.
  */
  const registration =
    stored && rebase && rebase.kind !== "familyLink" && rebase.registrationId === stored.id
      ? rebase.kind === "emailLink"
        ? { ...stored, emailLinkExpiresAt: rebase.to }
        : { ...stored, holdExpiresAt: rebase.to }
      : stored;

  /*
    «Schimbă adresa»: the registration was moved to another address since this row was queued. A participant's message
    for it, to the address it no longer belongs to, has nothing to say there — and a link minted now would be a link of
    the old address. Withdrawn rather than sent, whether it waits or is a retry already claimed: the move deleted the
    rows never tried, this catches the rest. The old address's own notice of the move is the one exception. Only the
    participant's own mail (`audienceOf`): the club's archive copy and its notice carry the participant's id too, and
    stay the club's; a club copy names no participant and is left to its own rules.
  */
  if (
    row.participantId &&
    stored &&
    stored.participantId !== row.participantId &&
    audienceOf(row.messageType) === "participant" &&
    row.messageType !== "REGISTRATION_ADDRESS_REMOVED"
  ) {
    throw new OutboxMessageWithdrawn("the registration was moved to another address since this message was queued");
  }
  // Moved back since: the address the notice says lost the registration holds it again — nothing true is left to tell it.
  if (row.messageType === "REGISTRATION_ADDRESS_REMOVED" && row.participantId && stored && stored.participantId === row.participantId) {
    throw new OutboxMessageWithdrawn("the registration was moved back to this address since the notice was queued");
  }

  /*
    A declaration request held while a family signed in the wizard (§519, `enqueueAllocationEmail`):
    by now the person signed there, or their place moved on — then there is nothing to ask, and the
    message (and its club copy) is withdrawn rather than sent. Only a person still unsigned hears it,
    their own link to sign from, as «Semnez mai târziu» promised (§471).
  */
  if (
    row.messageType === "COMPLETE_DECLARATION" &&
    (row.payloadJson as { familyHeld?: unknown } | null)?.familyHeld === true &&
    (!registration || !SIGNABLE_STATUSES.includes(registration.status))
  ) {
    throw new OutboxMessageWithdrawn("the family's declaration was signed in the wizard");
  }

  /*
    A verification email for an address the club has since vouched for (§637 «Dă-i un loc acum», §67's
    paper at the desk): the registration has moved on and its link would confirm nothing, so a late
    «confirm your address, valid 48 hours» is withdrawn rather than sent (the review of 2026-10-02,
    finding 2). The press deletes such a row never tried; this catches one being retried. A row still
    waiting for its address is untouched.
  */
  if (
    row.messageType === "VERIFY_REGISTRATION_EMAIL" &&
    registration &&
    registration.status !== "PENDING_EMAIL_CONFIRMATION" &&
    registration.emailConfirmedByStaffUserId !== null
  ) {
    throw new OutboxMessageWithdrawn("the club vouched for the address: there is nothing left to confirm");
  }

  /*
    The wish recorded at the desk (§1017, `desk-list-wish.ts`): it tells the person their name is now asked to show, with the way
    back. By the send, the name may be off the list again — the person's own link, another press at the desk — or the registration
    over or erased: then there is nothing to take back, and «ai cerut să apari cu numele» would be untrue, so the message (and the
    club's copy beside it) is withdrawn rather than sent.
  */
  if (row.messageType === "LIST_CONSENT_RECORDED" && (!registration || registration.listOptOut || isTerminalStatus(registration.status))) {
    throw new OutboxMessageWithdrawn("the name is off the public list again, or the registration is over: nothing to take back");
  }

  /*
    A family's one confirmation (§519, `queueFamilyConfirmed`): everybody the family's one button
    confirmed who is confirmed now, read at send time, in the order the forms were sent — each with
    their QR code, desk code and race number. Nobody confirmed any more (cancelled, erased): nothing
    to say, and the message is withdrawn rather than sent.
  */
  const familyConfirmedSittingId =
    row.messageType === "REGISTRATION_CONFIRMED" ? (row.payloadJson as { familySittingId?: unknown } | null)?.familySittingId : undefined;
  // «Retrimite familiei» (§588): the address's confirmed people, named by the press rather than by a sitting.
  const familyResentIds =
    row.messageType === "REGISTRATION_CONFIRMED" ? (row.payloadJson as { familyRegistrationIds?: unknown } | null)?.familyRegistrationIds : undefined;
  let familyConfirmed: Registration[] | null = null;
  /** Who the family's confirmation greets: the person of the sitting's first form, whom its link was scoped to. */
  let familyGreeting: string | undefined;
  if (typeof familyConfirmedSittingId !== "string" && Array.isArray(familyResentIds) && registration) {
    const ids = familyResentIds.filter((id): id is string => typeof id === "string");
    // Still confirmed at send time and still this address's (§39): anybody else is left out, never named.
    const confirmedRows = ids.length
      ? (
          await db
            .select()
            .from(registrations)
            .where(and(inArray(registrations.id, ids), eq(registrations.status, "CONFIRMED"), eq(registrations.participantId, registration.participantId)))
        ).sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime())
      : [];
    if (confirmedRows.length > 1) {
      familyConfirmed = confirmedRows;
      familyGreeting = confirmedRows[0]?.registeredName;
    }
  }
  if (typeof familyConfirmedSittingId === "string") {
    const sitting = await findSittingById(db, familyConfirmedSittingId);
    const confirmedRows =
      sitting && sitting.registrationIds.length > 0
        ? await db
            .select()
            .from(registrations)
            .where(and(inArray(registrations.id, [...sitting.registrationIds]), eq(registrations.status, "CONFIRMED")))
        : [];
    if (!sitting || confirmedRows.length === 0) throw new OutboxMessageWithdrawn("nobody of the family is confirmed any more");
    familyConfirmed = withFamilyRank(confirmedRows, sitting.registrationIds).sort(compareFamilyOrder);
    const [first] = await db.select({ registeredName: registrations.registeredName }).from(registrations).where(eq(registrations.id, sitting.registrationId)).limit(1);
    familyGreeting = first?.registeredName ?? familyConfirmed[0]?.registeredName;
  }

  // A club copy's greeting still names the runner, read through the registration it is about.
  const participantId = row.participantId ?? (clubCopy ? registration?.participantId : undefined);
  const [participant] = participantId
    ? await db.select().from(participants).where(eq(participants.id, participantId)).limit(1)
    : [];

  // The event comes from the registration — or, for the one message about an event and
  // nobody's registration (§146), from the payload's id, so a renamed event renders right.
  // A bulk send's club copy names its event the same way (§419).
  // A volunteer's two messages (§754) name their event the same way: the payload's id, no registration behind them.
  const payloadEventId =
    row.messageType === "REGISTRATION_OPENED" ||
    row.messageType === "RSVP_CONFIRM" ||
    row.messageType === "VOLUNTEER_RECEIVED" ||
    row.messageType === "VOLUNTEER_CLUB_NOTICE" ||
    row.messageType === "VOLUNTEER_AGREEMENT_REQUEST" ||
    row.messageType === "VOLUNTEER_AGREEMENT_ACCEPTED" ||
    row.messageType === "VOLUNTEER_ROLE_ASSIGNED" ||
    row.messageType === "VOLUNTEER_GUARDIAN_REQUEST" ||
    row.messageType === "VOLUNTEER_INVITATION" ||
    // «Punctul tău» (§956): about a volunteer's point of the event's route, nobody's registration.
    row.messageType === "VOLUNTEER_POINT" ||
    // The Administrators' places alert (§906): about an event's places, nobody's registration.
    row.messageType === "PLACES_ALERT" ||
    // …and the deadline release's summary (§914), the same.
    row.messageType === "UNSIGNED_RELEASED" ||
    bulkRecipients !== null
      ? (row.payloadJson as { eventId?: unknown } | null)?.eventId
      : undefined;
  const eventId = registration?.eventId ?? (typeof payloadEventId === "string" ? payloadEventId : undefined);
  // Every language's texts of the event, from the batch's one read of it (`createOutboxRenderer`).
  const eventTexts = eventId ? await eventRows(db, eventId) : [];
  const eventDetails = eventId ? eventNotificationDetailsIn(eventTexts, locale) : undefined;
  // A race number as the event writes it (§735): «007» in the email when the bib says «007».
  const writtenNumber = (number: number | null) => (number === null ? undefined : formatRaceNumber(number, eventDetails?.raceNumberFormat));
  /*
    The other language's own row, for the second half (§373, email follow-up). None when the event
    has no text in that language — then the row this message reads may itself be the other
    language's (the fallback above), and both halves read it, as every message did before.
  */
  const otherDetails = eventTexts.find((candidate) => candidate.locale === otherLocale(locale) && candidate.locale !== eventDetails?.locale);
  // The place is not announced yet (§328): the query has withheld the place and the map, and the
  // facts line — and a `{eventLocationName}` in the club's own copy — says so in the page's words,
  // each half of the bilingual message in its own language.
  const placeLater = eventDetails?.locationToBeAnnounced === true;

  const data: TemplateData = {
    /*
      The runner this message is about: the registration's own name when there is one (§389). One
      address may carry a family, and the participant's `default_name` is only whoever filled the
      form first — the confirmation of a second child must greet that child, and the club's archive
      copy must name who signed. Without a registration (the "my registrations" link), the address's
      name. The one bulk club copy of an organizer's message reads it too — blank, as before — and
      `organizerMessageParts` (`templates.ts`) is what turns that blank into a neutral word wherever
      the organizer's own body used `{participantName}` (§419, review finding).
    */
    // A family's one confirmation greets the person of the sitting's first form, not the first to sign (§519).
    participantName: (familyConfirmed ? familyGreeting : registration?.registeredName) ?? participant?.defaultName ?? "",
    eventTitle: eventDetails?.title,
    // The place in the runner's language (§362), nullable on an event row from before the column
    // (`DECISIONS.md` §36); the template already renders nothing for an absent field.
    eventLocationName: placeLater ? placeToBeAnnouncedWords(locale) : (eventDetails?.locationName ?? undefined),
    // And in the other language, for the second half of the bilingual message: its own name for
    // the place, never the first half's words — or the sentence while it is to be announced (§328).
    eventLocationNameOther: placeLater
      ? placeToBeAnnouncedWords(otherLocale(locale))
      : (eventDetails?.locationNames[otherLocale(locale)] ?? undefined),
    eventStartsAtFormatted: formatEventStart(eventDetails, locale),
    // The other language's half of the bilingual message reads its own date (§96).
    eventStartsAtFormattedOther: formatEventStart(eventDetails, locale === "ro" ? "en" : "ro"),
    eventMapUrl: eventDetails?.mapUrl ?? undefined,
    eventStravaEventUrl: eventDetails?.stravaEventUrl ?? undefined,
    eventChecklist: eventDetails?.checklist ?? undefined,
    // In words, never the raw enum (§373, email follow-up review): the same table the sample and
    // the legend read (`registrationStatusWords`), so a runner never reads "CONFIRMED".
    currentStatus: registration ? registrationStatusWords(registration.status, locale) : undefined,
    // The other language's own words, for the bilingual message's second half — never the first
    // half's language repeated under the other language's sentence (§373, email follow-up).
    currentStatusOther: registration ? registrationStatusWords(registration.status, otherLocale(locale)) : undefined,
    // The footer line is there whenever somebody can answer (§81) — the Reply-To in force (§442).
    replyTo,
    // The event's own page, for the deep link every message carries (§96).
    eventUrl: eventDetails?.slug
      ? `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug: eventDetails.slug } } })}`
      : undefined,
    /*
      The listing and the contact page, on every participant message (§239; the owner: "I
      need more links in that email").

      Unconditional, unlike the ones above: they do not depend on an event, on a token or on
      anything the organizer wrote, so there is no state in which the reader cannot use them.
      Both go through `getPathname` in the message's own language, so a Romanian message
      links to /evenimente and an English one to /events (`AGENTS.md` §8: the host comes from
      `APP_BASE_URL` and appears nowhere in `src/`).
    */
    eventsUrl: `${env.APP_BASE_URL}${getPathname({ locale, href: "/events" })}`,
    contactUrl: `${env.APP_BASE_URL}${getPathname({ locale, href: "/contact" })}`,
  };
  /*
    The deadlines the words state (§377), as numbers — the club's "Termene" in force now, this
    event's own reminder lead, its window's opening and the link's lifetime — so a message never
    promises "48 de ore" when the club chose otherwise. From the instance's minute-long memo: a
    batch of twenty rows reads the setting once, not twenty times.
  */
  const settings = await currentDeadlines(db);
  data.timings = {
    confirmationHours: settings.confirmationHours,
    holdMinutes: settings.holdMinutes,
    offerHours: settings.offerHours,
    reminderHours: reminderHoursFor({ reminderHoursBefore: eventDetails?.reminderHoursBefore ?? null }, settings),
    ...(eventDetails ? { confirmationOpensDays: eventDetails.confirmationOpensDaysBefore } : {}),
    linkDays: DEFAULT_TOKEN_HOURS / 24,
  };
  /*
    The second half in its own language's words (§373, email follow-up; the owner: "multi-lingual,
    always"). The title, "what to bring" and the place's name are the translation's, so the English
    half of a Romanian registrant's message read the Romanian checklist until now. The other
    language's own values, and nothing else: a checklist written in one language only is said in
    that language's half and left out of the other (`null`), never repeated in the wrong language.
    A place to be announced is the sentence above, in each half's own words (§328); a place with no
    name in the other language keeps the row's.
  */
  if (otherDetails) {
    data.eventTitleOther = otherDetails.title;
    data.eventChecklistOther = otherDetails.checklist ?? null;
    if (!placeLater && otherDetails.locationName) data.eventLocationNameOther = otherDetails.locationName;
  }
  // The subject's "[Copie club]" and the line that says the personal links were taken out.
  if (clubCopy) data.clubCopy = true;
  // «Schimbă adresa»: whether the move queued the state's own message to the new address too, as the move said it would.
  if (row.messageType === "REGISTRATION_ADDRESS_ADDED") data.addressNextStep = (row.payloadJson as { nextStep?: unknown } | null)?.nextStep === true;
  // A bulk send's one copy: how many it went to, and nobody's name (§419).
  if (bulkRecipients !== null) data.clubCopyRecipients = bulkRecipients;
  /*
    A minor's registration (§108): the address is the parent's or guardian's, so the message greets
    them and says whose registration it is about (§419; GDPR art. 12(1), 14; Codul civil art.
    41–43). "A minor" is `guardian_name` set, the truthiness every other part of the platform reads.
    The declaration request also says who signs: both, when the declaration in force in the
    registration's language asks the minor to sign as well (§330), else the parent alone.
  */
  if (registration?.guardianName) {
    data.guardianName = registration.guardianName;
    if (row.messageType === "COMPLETE_DECLARATION" || row.messageType === "WAITLIST_SPOT_OFFER") {
      data.minorSigns = await declarationAsksMinorToSign(db, registration.locale as Locale, now, registration.eventId);
    }
  }
  /*
    A family on one address (§471): the declaration request names the address's other declarations
    still to sign at the event, first name and initial, because the one link signs them all, one
    after the other. Read at send time, like every fact of the message. The inbox's alone: a club
    copy carries no link to sign with.
  */
  if (row.messageType === "COMPLETE_DECLARATION" && registration && !clubCopy) {
    const others = await awaitingSignatureOnAddress(db, registration.eventId, registration.participantId, registration.id);
    if (others.length > 0) data.familyToSign = others;
  }
  /*
    «Completează-ți datele» (§905): a registration that lacks answers the form requires — a staff entry, a line of the
    internal list moved onto the official one — is asked them on the page this link opens, before the signature. The
    request to sign and the offer say so, read at send time. The event's T-shirt tick matters only to a row that never
    answered the size, so it is read only for one. The inbox's alone: a club copy carries no link.
  */
  if ((row.messageType === "COMPLETE_DECLARATION" || row.messageType === "WAITLIST_SPOT_OFFER") && registration && !clubCopy) {
    const [event] = registration.tshirtSize === null ? await db.select({ kitShirt: events.kitShirt }).from(events).where(eq(events.id, registration.eventId)).limit(1) : [];
    if (missingAnswers({ kitShirt: event?.kitShirt ?? false }, registration).length > 0) data.answersToComplete = true;
  }
  /*
    The verification link proves the inbox, not one person (§588): the message names the address's
    other people at the event with their state, and says the one link confirms everybody waiting.
    This address's own rows only (§39), read at send time.
  */
  if (row.messageType === "VERIFY_REGISTRATION_EMAIL" && registration && !clubCopy) {
    const others = await registeredOnAddressWithStates(db, registration.eventId, registration.participantId, [registration.id]);
    if (others.length > 0) data.familyOnAddress = others;
  }
  /*
    Where the person stands in the line (§629), read now, at render time, with the registration the
    row already names — the template has no database of its own, and the line moves between the
    queueing and the sending (a resend, a delayed outbox), so a number written into the payload at
    queue time would be older than the email. The same reader as the registration's own page
    (`readWaitlistPosition`); null once the person is no longer waiting, and then the message says nothing of it.
  */
  if (row.messageType === "WAITLIST_JOINED" && registration) {
    const standing = await readWaitlistPosition(db, registration.id);
    // With the count kept private (§634) the sentence says what the page says: `countPublic` travels with the rest.
    if (standing) data.waitlistStanding = { position: standing.position, length: standing.length, autoOffer: standing.autoOffer, countPublic: standing.countPublic };
    // An Administrator's resend (§641) opens with «still on the waiting list», never «we added you» (§654).
    // A resend rendered after the person left the list says nothing of a standing it no longer has.
    if (row.isManualResend && standing) data.waitlistResent = true;
    // Not full, the organizers' places (§906): the tick, or a place nobody holds beside the line — never «este complet».
    // Full with «Nu», the promise after «este complet» is the organizers' too, read off the standing's `autoOffer` above.
    if (standing && (await waitlistByHand(db, registration.eventId, now))) data.waitlistByHand = true;
  }
  /*
    What happens to an offered place after its deadline (§906), read now, as the line is: it passes to the next person
    by itself only while places go out by themselves and none is kept for the club (`offersWaitlistAutomatically`, the
    words' predicate, §914) — with «Nu», «Locurile libere le dau doar eu», or places kept for the club (a place freed
    while the site's places are taken stays the club's), the organizers give it, and the message says so.
  */
  if (row.messageType === "WAITLIST_SPOT_OFFER" && registration) {
    data.offerPassesOnItsOwn = await offersWaitlistAutomatically(db, registration.eventId);
  }
  /*
    One cancellation email per person (§547): whether the person held a place or waited in line —
    the state the registration left, written in the row's payload by `unregister` — and who the
    address still holds at the event, with their states, read at send time. Only this address's own
    rows (the participant is the address, §389), so nothing about another inbox is said (§39).
  */
  if (row.messageType === "REGISTRATION_CANCELLED" && registration) {
    const cancelPayload = row.payloadJson as { previousStatus?: unknown; refusedGround?: unknown } | null;
    data.cancelledFromWaitlist = cancelPayload?.previousStatus === "WAITLISTED";
    // The club's refusal under the terms (§618): the ground the Administrator typed under a box that
    // said it goes to the person, from the payload `cancelRegistrationByStaff` wrote.
    if (typeof cancelPayload?.refusedGround === "string" && cancelPayload.refusedGround.trim() !== "") {
      data.refusedGround = cancelPayload.refusedGround.trim();
    }
    const others = await registeredOnAddressWithStates(db, registration.eventId, registration.participantId, [registration.id]);
    if (others.length > 0) data.cancelledOthers = others;
    // The participant's own reason (§558), read from the row; the template quotes it on the club's copy only.
    if (registration.cancelReasonKind) {
      data.cancelReasonKind = registration.cancelReasonKind;
      if (registration.cancelReasonKind === "OTHER" && registration.cancelReason) data.cancelReasonText = registration.cancelReason;
    }
  }
  if (data.eventUrl && eventDetails?.hasRules) data.eventRulesUrl = `${data.eventUrl}#rules`;
  /*
    The hold's deadline on the declaration email (§104), and whether it is the window's — a
    deadline more than a day away is the week-before confirmation, not the club's hold (§377) — and
    the offer's on the freed place (§419: the message that starts the clock names when it stops;
    Codul civil art. 1191, 1193). A deadline already behind us (a resend after it) is not named:
    the declaration's place is being kept (§160), and the offer says its length instead.
  */
  if (
    (row.messageType === "COMPLETE_DECLARATION" || row.messageType === "WAITLIST_SPOT_OFFER") &&
    registration?.holdExpiresAt &&
    registration.holdExpiresAt.getTime() > now.getTime()
  ) {
    // Each half of the bilingual message in its own words (§96, §349).
    const holdZone = eventDetails?.timezone ?? CLUB_TIME_ZONE;
    /*
      A hold that ends at the start itself — a deadline of zero days (§407) — reads "până la start,
      sâm., 21 nov. 2026, 09:00" / "by the start, Sat, 21 Nov 2026, 09:00": the "until the start"
      form beside the date, decided by the one helper, in the value itself, so a text the club
      wrote with `{holdExpiresAtFormatted}` (§359) says it too. An offer capped at the start
      (`capHoldExpiry`) reads the same way.
    */
    const holdEndsAt = registration.holdExpiresAt;
    const due = eventDetails ? { at: holdEndsAt, startsAt: eventDetails.startsAt } : null;
    const dated = (inLocale: Locale) => {
      const formatted = formatDeadlineInSentence(holdEndsAt, holdZone, inLocale);
      return due ? confirmationDueMoment(inLocale, due, formatted) : formatted;
    };
    data.holdExpiresAtFormatted = dated(locale);
    data.holdExpiresAtFormattedOther = dated(otherLocale(locale));
    if (row.messageType === "COMPLETE_DECLARATION") {
      data.confirmLater = holdEndsAt.getTime() - now.getTime() > 24 * 60 * 60_000;
      // Once the participation window is open this message is itself the reminder (the send when
      // the window opens, or a resend after it), so it must not promise "or when we remind you".
      if (eventDetails) {
        data.windowOpen = participationWindowOpen(eventDetails.startsAt, eventDetails.confirmationOpensDaysBefore, now);
        /*
          «Eliberează singur locurile nesemnate la termen» (§914): a hold the release will take — due by its armed deadline
          — is told the place goes then, instead of being promised a place kept while nobody asks and a paper on race day.
          Never a special guest's: the release leaves it, so its message keeps today's words. The moment named is the
          release's deadline, each half in its own words; a hold that ends before it (a place taken inside the window)
          keeps its own instant for the waiting list, said apart.
        */
        const releaseAt = releaseDeadlineOfHold(eventDetails, { holdExpiresAt: holdEndsAt, outsideCapacity: registration.outsideCapacity });
        data.releasesAtDeadline = releaseAt !== null;
        if (releaseAt) {
          data.releaseDeadlineFormatted = formatDeadlineInSentence(releaseAt, holdZone, locale);
          data.releaseDeadlineFormattedOther = formatDeadlineInSentence(releaseAt, holdZone, otherLocale(locale));
          data.holdEndsBeforeRelease = holdEndsAt.getTime() < releaseAt.getTime();
        }
      }
    }
    /*
      An offer's stated length must agree with its stated moment (§419, following the finding
      raised in review: counsel's own citation, Codul civil art. 1191, 1193, is contradicted by a
      message that names a deadline and then a length that does not reach it). `holdExpiresAt` is
      already capped at registration close or the event start (`capHoldExpiry`), and the club's
      "Termene" may since have changed (§377 applies a change to new offers only) — so the words
      are worked out from this offer's own span, `offerCreatedAt` to `holdExpiresAt`, never from
      the setting in force now: whole hours only when the span is exactly that many, minutes
      otherwise (`minutesPhrase`, `timingWords`) — so a 20-minute offer never says "o oră" and a
      1 h 31 min one never says "2 ore" either; the stated length never claims more than the real
      span, so it is floored, never rounded — 90 minutes 40 seconds still reads "90 de minute",
      not 91. Without an `offerCreatedAt` (a row from before this column, or a test fixture) the
      club's current setting is kept, as before.
    */
    if (row.messageType === "WAITLIST_SPOT_OFFER" && registration.offerCreatedAt && data.timings) {
      // A re-based offer (§513) runs from its send: its start moved by the same wait as its end.
      const offerStartMs = registration.offerCreatedAt.getTime() + (rebase?.kind === "offer" ? rebase.waitMs : 0);
      const offerMinutes = Math.max(1, Math.floor((holdEndsAt.getTime() - offerStartMs) / 60_000));
      data.timings = { ...data.timings, offerMinutes };
    }
  }
  if (data.eventUrl && eventDetails?.hasSchedule) data.eventScheduleUrl = `${data.eventUrl}#schedule`;
  /*
    "Detalii actualizate" (§331): which facts the save changed, from the payload; the facts
    themselves are the ones above, read now. Nothing the event held before the save is in the
    row, so nothing it held before can reach the runner — a place corrected twice before this
    batch runs is sent once, as it now stands.
  */
  const updateChanges = row.messageType === "EVENT_UPDATE_NOTICE" ? readEventChanges((row.payloadJson as { changes?: unknown } | null)?.changes) : [];
  if (row.messageType === "EVENT_UPDATE_NOTICE") {
    data.updateChanges = updateChanges;
    /*
      The organizer's note in this registrant's language, and the other half's in the other
      (§354, bilingual everywhere). A row queued before carries one string: both halves read it,
      as they always did (`readEventNoticeWords`).
    */
    const note = readEventNoticeWords((row.payloadJson as { note?: unknown } | null)?.note, locale);
    if (note.text) data.organizerNote = note.text;
    if (note.other) data.organizerNoteOther = note.other;
    if (updateChanges.includes("time") && eventDetails?.raceStartsAt) {
      data.eventRaceStartsAtFormatted = formatTime(eventDetails.raceStartsAt, { locale, timeZone: eventDetails.timezone });
    }
  }
  // "{event} a fost anulat" (§331): the reason the organizer typed, and nothing to act on — each
  // half of the message in its own language (§354), or an older row's one text in both.
  if (row.messageType === "EVENT_CANCELLED") {
    const reason = readEventNoticeWords((row.payloadJson as { reason?: unknown } | null)?.reason, locale);
    if (reason.text) data.cancellationReason = reason.text;
    if (reason.other) data.cancellationReasonOther = reason.other;
  }
  /*
    "Trimite un mesaj participanților" (§364): the organizer's subject and body, this registrant's
    language first and the other language's own words in the second half (§354). A row whose
    payload cannot be read goes with the platform's subject and framing sentence alone.
  */
  // «Atașează traseul (GPX)» (§987): the route's file as the store gave it for this message, attached with the others below.
  let routeGpxAttachment: EmailAttachment | undefined;
  if (row.messageType === "ORGANIZER_MESSAGE") {
    const words = readOrganizerMessagePayload(row.payloadJson);
    const other = otherLocale(locale);
    if (words) {
      data.organizerSubject = words.subject[locale];
      data.organizerSubjectOther = words.subject[other];
      data.organizerBody = words.body[locale];
      data.organizerBodyOther = words.body[other];
    }
    // A confirmed registration's number only (`ORGANIZER_MESSAGE_PLACEHOLDERS`, §548).
    if (registration?.status === "CONFIRMED" && registration.bibNumber !== null) data.bibNumber = writtenNumber(registration.bibNumber);
    /*
      «Include programul evenimentului» (§958): the send's flag, and nothing of the programme — its rows are the
      event's, read with the facts below as this message leaves, so a row changed since the press leaves as it now
      stands, and an event left with no timed row sends the message without the block. Every recipient's row and the
      club's copy carry the flag; no other message type is asked, whatever its payload holds.
    */
    if (readOrganizerIncludeProgramme(row.payloadJson)) data.organizerProgramme = true;
    /*
      «Atașează traseul (GPX)» (§987): the send's flag, and nothing of the file — the event's GPX as it stands when this
      message leaves, read as its page offers it (`offeredRouteGpx`): a file replaced since the press leaves as the new one,
      and an event left with no GPX sends the message without the line and without the file. The bytes come from the store
      now and are kept nowhere; a club copy carries no attachment (§320), so for one the store is not even asked. A store
      that gives no file costs the attachment and never the email: the line then gives the link alone, and the log says so.
    */
    const routeGpx = readOrganizerIncludeRouteGpx(row.payloadJson) && eventDetails ? offeredRouteGpx(eventDetails.routeGpx) : null;
    if (routeGpx) {
      const fileName = routeGpxFileName(routeGpx.key);
      const bytes = clubCopy ? null : await routeGpxBytes(routeGpx.key);
      if (bytes) routeGpxAttachment = { filename: fileName, contentType: routeGpxHeaders(routeGpx.key).contentType, data: bytes };
      else if (!clubCopy) console.warn("[email-outbox] the route's GPX could not be read from the store; the organizers' message leaves with its link and no file", { id: row.id });
      // The event page's own address for the file (`EventRoute`): the store's public one, from the environment, never a host typed here.
      data.organizerRouteGpx = { url: getStorage().publicUrl(routeGpx.key), fileName, attached: bytes !== null };
    }
  }
  /*
    "Înscrierile mele" by address, not by token: neither message mints anything (§77). On the
    update notice too (§419): a runner whom the new date or place does not suit withdraws there, so
    the place goes to the waiting list instead of staying blocked.
  */
  if (row.messageType === "ORGANIZER_MESSAGE" || row.messageType === "EVENT_UPDATE_NOTICE") {
    data.myRegistrationsUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: "/registrations/mine" })}`;
  }
  // "Linkuri și fișiere" (§332): one line pointing at `#links`, only when the page has one — the
  // anchor exists only then (`EventLinks`), and a route section (§387) can take every link of the
  // route's own kinds out of it, so the page's own split (`partitionEventLinks`) decides, not a
  // raw count of the event's links. The addresses themselves stay on the page: the email names
  // where they are, never a raw Drive link in a message that is forwarded.
  if (data.eventUrl && eventDetails) {
    const routeSection = hasRouteSection(eventDetails, isStorageConfigured());
    if (partitionEventLinks(eventDetails.links, routeSection).other.length > 0) data.eventLinksUrl = `${data.eventUrl}#links`;
  }
  /*
    The event's facts block (§392): each half in its own language, from its own row — its place's
    name, its page and that page's sections — with the event's own facts (the start, the address,
    the route, the cost, the programme's rows) shared. The template draws it on the three messages
    that carry it — and, on an organizers' message whose send ticked «Include programul evenimentului»
    (§958), its «Program» row alone; the rows here are read once per event per batch already.
  */
  if (eventDetails) {
    data.eventFacts = emailEventFacts(eventDetails, data.eventUrl ?? null);
    if (otherDetails) {
      const otherUrl = otherDetails.slug
        ? `${env.APP_BASE_URL}${getPathname({ locale: otherLocale(locale), href: { pathname: "/events/[slug]", params: { slug: otherDetails.slug } } })}`
        : null;
      data.eventFactsOther = emailEventFacts(otherDetails, otherUrl);
    }
  }
  // A night event (§394, the question §382 left open): the reminder says the sunset and to bring a
  // light — only when this date, the one being reminded of, is one; the same function as the pill.
  if (row.messageType === "EVENT_REMINDER" && eventDetails) {
    const night = clubNightEvent(eventDetails);
    if (night.night) {
      data.nightEventSunset = night.sunset ?? "";
      data.nightEventIsGroupRun = eventDetails.type === "GROUP_RUN";
      // The start named before the sunset, and the end when it is the reason (§404) — the shape
      // decided by `nightShape`, the same rule as the calendar and the `.ics`; the pill's tooltip
      // names only the sunset (§415) and does not ask it.
      if (night.start) data.nightEventStart = night.start;
      const shape = nightShape(night);
      if ((shape?.suffix === "End" || shape?.suffix === "EndProgramme") && night.end) {
        data.nightEventEnd = night.end;
        data.nightEventEndSource = shape.suffix === "EndProgramme" ? "programme" : "event";
      } else if (shape?.suffix === "After") {
        // No end was ever named: the sun alone made the call and the start was already past
        // sunset (§404) — say so, instead of leaving the sunset looking like the reason alone.
        data.nightEventAfter = true;
      } else if (shape?.suffix === "Dawn" && night.sunrise) {
        // An early-morning start before that day's sunrise (§404): the line names the sunrise,
        // never «după apusul» of the evening before it.
        data.nightEventSunrise = night.sunrise;
      }
    }
  }
  // The programme's rows in the update notice when the programme is what changed (§331), each half
  // of the bilingual mail in its own words; the reminder carries them in the facts block (§392).
  if (updateChanges.includes("programme") && eventDetails) {
    const items = readScheduleItems(eventDetails.scheduleItems);
    if (items.length > 0) {
      const other = locale === "ro" ? "en" : "ro";
      data.eventProgramme = programmeLines(localizedSchedule(items, locale), eventDetails.timezone, locale);
      data.eventProgrammeOther = programmeLines(localizedSchedule(items, other), eventDetails.timezone, other);
    }
  }
  /*
    The forecast for the start on the reminder (§402), read at send time — the reminder goes out a
    day or two before, inside the seven days a forecast is shown for — through the same cached
    request the event page makes. Each half words it in its own language (`templates.ts`). Nothing
    when Open-Meteo did not answer within its three seconds: the reminder goes out without the line,
    never later for it.
  */
  /*
    Or the club's own words in its place (§666), each half from its own language's row — never the
    other's (§28): a language without a text has no weather line in its half. «Fără vreme» has none,
    and neither of the two asks Open-Meteo (`forecastForEvent` says null without a request).
  */
  if (row.messageType === "EVENT_REMINDER" && eventDetails) {
    const ownRow = eventTexts.find((candidate) => candidate.locale === locale);
    const otherRow = eventTexts.find((candidate) => candidate.locale === otherLocale(locale));
    const shown = weatherShown(eventDetails, ownRow);
    if (shown?.kind === "custom") data.eventWeatherNote = shown.text;
    if (readWeatherMode(eventDetails.weatherMode) === "custom") {
      const other = weatherShown(eventDetails, otherRow);
      data.eventWeatherNoteOther = other?.kind === "custom" ? other.text : null;
    }
    const weather = await forecastForEvent(eventDetails, now);
    if (weather) data.eventWeather = weather;
  }
  // The thank-you's optional link (§82) rides in the payload; it is the action, and not a token.
  let payloadActionUrl: string | undefined;
  if (row.messageType === "EVENT_THANKS") {
    const url = (row.payloadJson as { url?: unknown } | null)?.url;
    if (typeof url === "string" && url.startsWith("https://")) {
      data.thanksUrl = url;
      payloadActionUrl = url;
    }
  }
  /*
    «Spune-ne cum a fost» (§676): the anonymous form's «Cum a fost» for this event and its day, while
    that branch is open — switched on, a recipient, the notice in force describing the forms — read
    now, at the send, as every fact of a message is. The thank-you's button when it carries no results
    link (the link under them otherwise), and the organizer's `{feedbackLink}`, which falls back to the
    contact page so a sentence written around it never reads empty. Each half in its own language.
    Never for a members' event (§552): the form's picker and its title are public, so its link would
    open on «Altceva» and the club's email would lose the event — the contact page stands in instead.
  */
  if ((row.messageType === "EVENT_THANKS" || row.messageType === "ORGANIZER_MESSAGE") && eventDetails) {
    if (!eventDetails.membersOnly && (await howItWentOpen(db, now))) {
      const day = eventDay(eventDetails.startsAt, eventDetails.timezone ?? CLUB_TIME_ZONE);
      data.feedbackUrl = howItWentUrl(locale, eventDetails.slug ?? null, day);
      data.feedbackUrlOther = howItWentUrl(otherLocale(locale), otherDetails?.slug ?? null, day);
      if (row.messageType === "EVENT_THANKS" && !data.thanksUrl) payloadActionUrl = data.feedbackUrl;
    }
    if (row.messageType === "ORGANIZER_MESSAGE") {
      data.feedbackLink = data.feedbackUrl ?? data.contactUrl;
      data.feedbackLinkOther = data.feedbackUrlOther ?? `${env.APP_BASE_URL}${getPathname({ locale: otherLocale(locale), href: "/contact" })}`;
    }
  }
  /*
    A message re-sent because the form was filled in again (§199, §235). The flag is in the
    payload rather than derived here: only the caller knows why this row was queued, and the
    row is the record of that.
  */
  if ((row.payloadJson as { alreadyRegistered?: unknown } | null)?.alreadyRegistered === true) {
    data.alreadyRegistered = true;
  }
  /*
    The verification email re-sent by the maintenance job (§653) to whoever had not confirmed. Read
    again at the send: confirmed, cancelled or lapsed since it was queued — or the event no longer run,
    or under an hour left on the link — there is nothing left to ask, and it is withdrawn rather than
    sent (§331). Otherwise its one sentence says why it came and the deadline its first email started
    (§513: it does not move), in the event's zone, each half in its own words; and «valabil
    {confirmationHours}» says the link's whole hours left, never the club's full length. The inbox's
    alone, like every advice to the address.
  */
  if (row.messageType === "VERIFY_REGISTRATION_EMAIL" && isConfirmationRetry(row.payloadJson) && !clubCopy) {
    const lapsesAt = registration?.emailLinkExpiresAt ?? null;
    const [eventState] = registration
      ? await db.select({ startsAt: events.startsAt, eventStatus: events.eventStatus }).from(events).where(eq(events.id, registration.eventId)).limit(1)
      : [];
    if (
      !registration ||
      registration.status !== "PENDING_EMAIL_CONFIRMATION" ||
      !lapsesAt ||
      lapsesAt.getTime() - now.getTime() < CONFIRMATION_RETRY_LEAST_LEFT_MS ||
      !eventState ||
      eventState.eventStatus !== "SCHEDULED" ||
      eventState.startsAt.getTime() <= now.getTime()
    ) {
      throw new OutboxMessageWithdrawn("the re-sent verification email has nothing left to ask: confirmed, moved on, under an hour left or the event started");
    }
    const linkZone = eventDetails?.timezone ?? CLUB_TIME_ZONE;
    data.confirmationRetry = true;
    data.confirmationRetryDeadline = formatDeadlineInSentence(lapsesAt, linkZone, locale);
    data.confirmationRetryDeadlineOther = formatDeadlineInSentence(lapsesAt, linkZone, otherLocale(locale));
    if (data.timings) data.timings = { ...data.timings, confirmationHours: Math.floor((lapsesAt.getTime() - now.getTime()) / (60 * 60_000)) };
  }
  // …re-sent for a slip (§446): the name or the birth date matched a registration, not both — so the
  // message says how to register somebody else. Never on a club copy: it is advice to the address.
  if ((row.payloadJson as { anotherPersonHint?: unknown } | null)?.anotherPersonHint === true && !clubCopy) {
    data.anotherPersonHint = true;
    // …another name on a registered birth date (§493): the sentence for twins instead.
    if ((row.payloadJson as { sameBirthDateHint?: unknown } | null)?.sameBirthDateHint === true) data.sameBirthDateHint = true;
  }
  // The staff invitation (§141): everything it says is in the payload — there is no
  // participant and no token; the action is the sign-in page, which asserts who they are.
  // A member's invitation (§524) the same, its button the sign-in page in the members' words, which
  // lands in the members' zone.
  if (row.messageType === "STAFF_INVITATION" || row.messageType === "MEMBER_INVITATION") {
    const payload = (row.payloadJson ?? {}) as { displayName?: unknown; role?: unknown; inviterName?: unknown; signInSteps?: unknown };
    data.participantName = typeof payload.displayName === "string" ? payload.displayName : "";
    data.staffRole = typeof payload.role === "string" ? payload.role : undefined;
    data.inviterName = typeof payload.inviterName === "string" ? payload.inviterName : undefined;
    data.staffEmail = row.recipientEmail;
    /*
      Whose the account is, as the press left it (§1000): Zitadel's steps or the person's own. And Zitadel's email by its
      subject in the row's language — the one the press gave Zitadel for the account — so both halves name the email the
      person really has.
    */
    data.signInSteps = signInStepsOf(payload.signInSteps);
    data.zitadelSubject = zitadelInviteSubject(locale);
    data.zitadelButton = zitadelInviteButton(locale);
    data.signInUrl =
      row.messageType === "MEMBER_INVITATION"
        ? `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members" } } })}`
        : `${env.APP_BASE_URL}${getPathname({ locale, href: "/sign-in" })}`;
    payloadActionUrl = data.signInUrl;
  }
  /*
    The outage grace's two (§657), to an Administrator or a Superadministrator: the window's instants and
    counts are in the payload — no participant, no token. «Site-ul nu se găsește după nume» has no
    button: the address it would open is the one that is gone. The second opens «Sarcini», where the
    window stands, and names each claim it did not revive — read here, at the send, from the ids the
    payload carries: the person's name and the event, for the staff, with the backoffice page that
    seats them. A registration erased since is left out; nothing of a person is kept in the outbox.
  */
  if (row.messageType === "UNREACHABLE_WINDOW_OPENED" || row.messageType === "UNREACHABLE_WINDOW_CLOSED") {
    const payload = (row.payloadJson ?? {}) as { displayName?: unknown };
    data.participantName = typeof payload.displayName === "string" ? payload.displayName : "";
    const facts = readUnreachableWindowFacts(row.payloadJson);
    for (const claim of readNotRevivedRefs(row.payloadJson)) {
      const event = eventNotificationDetailsIn(await eventRows(db, claim.eventId), locale)?.title ?? "";
      const list = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/admin/registrations", query: { eventId: claim.eventId } } })}`;
      if (claim.kind === "offer" || claim.kind === "familyReservation" || claim.kind === "declarationHold" || claim.kind === "emailLink") {
        const [person] = await db.select({ name: registrations.registeredName }).from(registrations).where(eq(registrations.id, claim.id)).limit(1);
        if (!person) continue;
        const url = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: claim.id } } })}`;
        facts.claims.push({ kind: claim.kind, name: person.name, event, url });
      } else if (claim.kind === "invitation") {
        const [guest] = await db.select({ name: eventInvitations.name }).from(eventInvitations).where(eq(eventInvitations.id, claim.id)).limit(1);
        if (!guest) continue;
        // A place for one more person on an address (§925, «Locuri») has no name: said like the nameless kinds.
        facts.claims.push({ kind: claim.kind, name: guest.name || null, event, url: list });
      } else {
        facts.claims.push({ kind: claim.kind, name: null, event, url: list });
      }
    }
    data.unreachableWindow = facts;
    if (row.messageType === "UNREACHABLE_WINDOW_CLOSED") payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: "/admin/tasks" })}`;
  }
  /*
    «Șabloanele textelor legale s-au schimbat» (§639), to an Administrator or a Superadministrator:
    the greeting's name and the texts' keys are in the payload — no participant, no token. The one
    button is «Versiune nouă» (`/admin/legal/new`) in the recipient's language, from `APP_BASE_URL`
    (AGENTS.md §8); the backoffice's sign-in decides who may open it.
  */
  /*
    «Anunță-mă când rămân N locuri» (§906), to an Administrator or a Superadministrator: the crossing and its counts are
    in the payload, as the allocator's write counted them under the lock — no participant, no token. The event is named
    from the payload's id above. The one button opens the event's registrations, where «Locuri» says what the public
    sees now, from `APP_BASE_URL` (AGENTS.md §8); the sign-in decides who may open it.
  */
  if (row.messageType === "PLACES_ALERT") {
    const payload = (row.payloadJson ?? {}) as { displayName?: unknown; stage?: unknown; free?: unknown; capacity?: unknown; alertAt?: unknown };
    data.participantName = typeof payload.displayName === "string" ? payload.displayName : "";
    const whole = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.max(Math.trunc(value), 0) : 0);
    data.placesAlert = {
      stage: payload.stage === "FULL" ? "FULL" : "LOW",
      free: whole(payload.free),
      capacity: whole(payload.capacity),
      alertAt: whole(payload.alertAt),
    };
    if (eventId) payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/admin/registrations", query: { eventId } } })}`;
  }
  /*
    «Eliberează singur locurile nesemnate la termen» (§914), to an Administrator or a Superadministrator: the deadline and
    the counts are in the payload, as the release counted them under the lock — no participant, no token. The deadline is
    said in the event's zone, in each half's language. The one button opens the event's registrations, from
    `APP_BASE_URL` (AGENTS.md §8); the sign-in decides who may open it.
  */
  if (row.messageType === "UNSIGNED_RELEASED") {
    const payload = (row.payloadJson ?? {}) as {
      displayName?: unknown;
      deadline?: unknown;
      released?: unknown;
      test?: unknown;
      unsigned?: unknown;
      free?: unknown;
      capacity?: unknown;
      waiting?: unknown;
      offerOnlyTicked?: unknown;
    };
    data.participantName = typeof payload.displayName === "string" ? payload.displayName : "";
    const whole = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.max(Math.trunc(value), 0) : 0);
    const at = typeof payload.deadline === "string" ? new Date(payload.deadline) : null;
    const zone = eventDetails?.timezone ?? CLUB_TIME_ZONE;
    data.unsignedReleased = {
      deadline:
        at && !Number.isNaN(at.getTime())
          ? { ro: formatDeadlineInSentence(at, zone, "ro"), en: formatDeadlineInSentence(at, zone, "en") }
          : null,
      released: whole(payload.released),
      test: whole(payload.test),
      unsigned: whole(payload.unsigned),
      free: whole(payload.free),
      capacity: whole(payload.capacity),
      waiting: whole(payload.waiting),
      offerOnlyTicked: payload.offerOnlyTicked === true,
    };
    if (eventId) payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/admin/registrations", query: { eventId } } })}`;
  }
  if (row.messageType === "LEGAL_TEMPLATES_CHANGED") {
    const payload = (row.payloadJson ?? {}) as { displayName?: unknown; keys?: unknown };
    data.participantName = typeof payload.displayName === "string" ? payload.displayName : "";
    data.legalTemplateKeys = Array.isArray(payload.keys) ? payload.keys.filter((key): key is string => typeof key === "string") : [];
    payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: "/admin/legal/new" })}`;
  }
  /*
    The members' shop's three (§683): the order's id is the payload — no participant, no token. The
    facts are read here, at the send, from the order's own copy (title, variant, price, note) and the
    shop's payment words as they stand now; the member's name greets the member. An order gone (it
    never is: orders are not deleted) withdraws the message. The member's button opens the members'
    zone, the club's its list behind the sign-in — both from `APP_BASE_URL` (AGENTS.md §8).
  */
  if (row.messageType === "SHOP_ORDER_PLACED" || row.messageType === "SHOP_ORDER_PAID" || row.messageType === "SHOP_ORDER_CLUB_NOTICE") {
    const orderId = (row.payloadJson as { orderId?: unknown } | null)?.orderId;
    const [order] = typeof orderId === "string" && isUuid(orderId) ? await db.select().from(shopOrders).where(eq(shopOrders.id, orderId)).limit(1) : [];
    if (!order) throw new OutboxMessageWithdrawn("the shop order is gone");
    const settings = await readShopSettings(db);
    data.participantName = row.messageType === "SHOP_ORDER_CLUB_NOTICE" ? "" : order.memberName;
    data.shopOrder = {
      number: order.number,
      titleRo: order.productTitleRo,
      titleEn: order.productTitleEn,
      variant: order.variantLabel,
      quantity: order.quantity,
      unitPriceBani: order.unitPriceBani,
      currency: order.currency,
      note: order.note,
      paymentRo: settings.paymentRo,
      paymentEn: settings.paymentEn,
      memberName: order.memberName,
    };
    payloadActionUrl =
      row.messageType === "SHOP_ORDER_CLUB_NOTICE"
        ? `${env.APP_BASE_URL}${getPathname({ locale, href: "/admin/shop/orders" })}#shop-orders`
        : `${env.APP_BASE_URL}${getPathname({ locale, href: "/members-area/shop" })}#members-shop`;
  }
  /*
    A volunteer's messages (§754): the volunteer's id and the event's are the payload — no
    participant, no token. The name, the role given and the roles chosen (both languages, the club typed
    both; §761) are read here, at the send, so a role renamed after the sign-up reads right; a volunteer gone
    or cancelled since withdraws the message (nothing left to acknowledge). The person's message has no
    button; the organizers' opens the event's «Voluntari» card behind the sign-in — from `APP_BASE_URL`
    (AGENTS.md §8).
  */
  let volunteerAgreementPdf: Buffer | undefined;
  if (
    row.messageType === "VOLUNTEER_RECEIVED" ||
    row.messageType === "VOLUNTEER_CLUB_NOTICE" ||
    row.messageType === "VOLUNTEER_AGREEMENT_REQUEST" ||
    row.messageType === "VOLUNTEER_AGREEMENT_ACCEPTED" ||
    row.messageType === "VOLUNTEER_ROLE_ASSIGNED" ||
    row.messageType === "VOLUNTEER_GUARDIAN_REQUEST" ||
    // «Punctul tău» (§956): the same person, roles and contact as the role's message, read the same way.
    row.messageType === "VOLUNTEER_POINT"
  ) {
    const payload = row.payloadJson as { volunteerId?: unknown; roleIds?: unknown } | null;
    const volunteerId = payload?.volunteerId;
    const [volunteer] =
      typeof volunteerId === "string" && isUuid(volunteerId)
        ? await db
            .select({
              id: eventVolunteers.id,
              name: eventVolunteers.name,
              state: eventVolunteers.state,
              canonicalEmail: eventVolunteers.canonicalEmail,
              agreementAcceptedAt: eventVolunteers.agreementAcceptedAt,
              age: eventVolunteers.age,
              guardianName: eventVolunteers.guardianName,
              guardianAcceptedAt: eventVolunteers.guardianAcceptedAt,
              // The organizers' notice's checklist (2026-10-21): what the person wrote and ticked.
              message: eventVolunteers.message,
              city: eventVolunteers.city,
              sex: eventVolunteers.sex,
              volunteeredBefore: eventVolunteers.volunteeredBefore,
              clubMember: eventVolunteers.clubMember,
              shirtSize: eventVolunteers.shirtSize,
              listOptIn: eventVolunteers.listOptIn,
            })
            .from(eventVolunteers)
            .where(eq(eventVolunteers.id, volunteerId))
            .limit(1)
        : [];
    if (!volunteer || volunteer.state === "CANCELLED") throw new OutboxMessageWithdrawn("the volunteer is gone or was cancelled");
    // A row the club left with no address (§865) is on the list only: no verb queues anything for it, and a message queued while it
    // still had one — the roles, the agreement's link or copy, the parent's link — is withdrawn once the address is gone. The club's
    // notice is a colleague's, about a sign-up from the public form, which always has one.
    if (volunteer.canonicalEmail === null && row.messageType !== "VOLUNTEER_CLUB_NOTICE") {
      throw new OutboxMessageWithdrawn("the volunteer has no address any more: on the list only");
    }
    const roles = await volunteerRoles(db, volunteer);
    // The roles given (§761; several since §837): only the set that stands is announced — roles changed again, or taken
    // back, since the press withdraw the message; the newer press queued its own naming what stands.
    if (row.messageType === "VOLUNTEER_ROLE_ASSIGNED") {
      const announced = Array.isArray(payload?.roleIds) ? [...payload.roleIds].map(String).sort() : [];
      const standing = roles.assigned.map((role) => role.id).sort();
      if (standing.length === 0 || announced.length !== standing.length || announced.some((id, index) => id !== standing[index])) {
        throw new OutboxMessageWithdrawn("the volunteer's roles were changed since they were given");
      }
    }
    /**
     * What the roles given ask, in one language: one role, its words and a full stop; several (§837), each by name —
     * «Direcționare (Traseu) — stai la km 5; Masă — dai numerele.» — a role with no words adding nothing; none, null.
     */
    const described = (locale: "ro" | "en") => {
      const wordsOf = (role: (typeof roles.assigned)[number]) => tasksWords((locale === "en" ? role.descriptionEn : role.descriptionRo) ?? "");
      if (roles.assigned.length === 1) {
        const words = wordsOf(roles.assigned[0]);
        return words === "" ? null : `${words}.`;
      }
      const each = roles.assigned.filter((role) => wordsOf(role) !== "").map((role) => `${roleLabel(role, locale)} — ${wordsOf(role)}`);
      return each.length === 0 ? null : `${each.join("; ")}.`;
    };
    // The club's notice and the guardian's link greet nobody by the volunteer's name: the first is a colleague's, the second a parent's.
    data.participantName = row.messageType === "VOLUNTEER_CLUB_NOTICE" || row.messageType === "VOLUNTEER_GUARDIAN_REQUEST" ? "" : volunteer.name;
    data.volunteer = {
      name: volunteer.name,
      // A role named alone says its category in brackets (§774): «Direcționare (Traseu)»; several roles given are joined by «, » (§837).
      roleRo: roles.assigned.length > 0 ? roles.assigned.map((role) => roleLabel(role, "ro")).join(", ") : null,
      roleEn: roles.assigned.length > 0 ? roles.assigned.map((role) => roleLabel(role, "en")).join(", ") : null,
      roleCount: roles.assigned.length,
      roleDescriptionRo: described("ro"),
      roleDescriptionEn: described("en"),
      chosenRo: roles.chosen.map((role) => roleLabel(role, "ro")),
      chosenEn: roles.chosen.map((role) => roleLabel(role, "en")),
      // The contact person of the category of the role (or roles) concerned (§774), when the club has set one: the message's footer says it.
      contacts: volunteerContactsOf(roles),
      // «Am primit» of a volunteer under eighteen whose guardian has not accepted yet (§768) says their parent was emailed.
      guardianPending: row.messageType === "VOLUNTEER_RECEIVED" && isVolunteerMinor(volunteer.age) && volunteer.guardianName !== null && volunteer.guardianAcceptedAt === null,
      // The organizers' notice lists what the person ticked and wrote (2026-10-21) — the profile's two boxes only when the form asked
      // them (a row with an age, a city or a sex answered them; §765), never the address, the telephone number or those answers.
      ...(row.messageType === "VOLUNTEER_CLUB_NOTICE"
        ? {
            message: volunteer.message,
            profile: volunteer.age !== null || volunteer.city !== null || volunteer.sex !== null ? { volunteeredBefore: volunteer.volunteeredBefore, clubMember: volunteer.clubMember } : null,
            shirtSize: volunteer.shirtSize === null || volunteer.shirtSize === "NONE" ? null : volunteer.shirtSize,
            listOptIn: volunteer.listOptIn,
            minor: isVolunteerMinor(volunteer.age) && volunteer.guardianName !== null,
          }
        : {}),
    };
    if (row.messageType === "VOLUNTEER_CLUB_NOTICE" && eventId) {
      payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/admin/events/[id]", params: { id: eventId } } })}#box-volunteers`;
    }
    /*
      The volunteer agreement's link (§758): minted now, at the send, never at the press — the secret is in this
      email alone (§14.5), the row keeps its SHA-256, and this newest link replaces any older one. A volunteer who
      has accepted since (from an earlier link, or on paper at the desk) has nothing left to accept: withdrawn.
    */
    /*
      The address the message goes to is the one queued (`recipientEmail`); an organizer may have corrected the
      volunteer's since (§758). The link, and the accepted agreement's PDF, are the person's: neither leaves to a
      mailbox the row no longer names — the request is withdrawn (the mint refuses it too, in its own statement),
      and a receipt or a copy leaves without the attachment.
    */
    const addressCurrent = canonicalOrNull(row.recipientEmail) === volunteer.canonicalEmail;
    // The role given goes to the address the row holds, or nowhere: an address corrected since was the wrong one.
    if (row.messageType === "VOLUNTEER_ROLE_ASSIGNED" && !addressCurrent) {
      throw new OutboxMessageWithdrawn("the volunteer's address changed since the role was given");
    }
    /*
      «Punctul tău» (§956, «Trimite fiecăruia punctul lui» on «Planul voluntarilor»): the state at the send, not at the press.
      A person cancelled or deleted, or left with no address, was withdrawn above; an address corrected since is withdrawn
      here, as the role's message is — the next press writes to the right one. The point itself is read by the module that
      queued the message (`volunteers/point-mail.ts`), which withdraws it when the person stands at no point or at another
      one than the message was queued for, when the point left the route, or when a newer message was queued for them.
      The roles and the category's contact are the ones read above, so the two messages say a role in the same words.
    */
    if (row.messageType === "VOLUNTEER_POINT") {
      if (!addressCurrent) throw new OutboxMessageWithdrawn("the volunteer's address changed since the point's message was queued");
      data.volunteerPoint = await volunteerPointAtSend(db, row);
    }
    if (row.messageType === "VOLUNTEER_AGREEMENT_REQUEST") {
      if (volunteer.agreementAcceptedAt) throw new OutboxMessageWithdrawn("the volunteer has accepted the agreement since");
      if (!addressCurrent) throw new OutboxMessageWithdrawn("the volunteer's address changed since the request was queued");
      const link = await mintVolunteerAgreementLink(db, volunteer.id, row.recipientEmail, now);
      if (!link) throw new OutboxMessageWithdrawn("the volunteer can no longer be asked to accept");
      // Its lifetime is the one every link states (`timings.linkDays`, the same constant the link is minted with).
      payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/volunteers/agreement/[token]", params: { token: link.secret } } })}`;
    }
    /*
      The guardian's link (§768): the same mint at the send, on the guardian's own columns and to the guardian's address
      (the mint compares it with the row's, through the canonicalizer). A guardian who has accepted since, a volunteer who
      is no longer under eighteen, or an address corrected meanwhile withdraws the message.
    */
    if (row.messageType === "VOLUNTEER_GUARDIAN_REQUEST") {
      const link = await mintVolunteerGuardianLink(db, volunteer.id, row.recipientEmail, now);
      if (!link) throw new OutboxMessageWithdrawn("the volunteer's guardian can no longer be asked to accept");
      payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/volunteers/guardian/[token]", params: { token: link.secret } } })}`;
    }
    /*
      The accepted agreement as a PDF (§758), rendered now from the rows like a signed declaration (§95): on the
      person's «am primit» once they accepted it on the form, and on the copy after the link.
    */
    if ((row.messageType === "VOLUNTEER_RECEIVED" || row.messageType === "VOLUNTEER_AGREEMENT_ACCEPTED") && volunteer.agreementAcceptedAt && !clubCopy && addressCurrent) {
      const rendered = await renderVolunteerAgreementPdf(db, volunteer.id, now);
      if (rendered?.accepted) {
        volunteerAgreementPdf = rendered.pdf;
        data.volunteer.agreementAttached = true;
      }
    }
  }
  /*
    The club's invitation to volunteer (§820): the invitation is read now (`payload.invitationId`) and the link minted now, at the send
    — the secret is in this email alone (§14.5), the row keeps its SHA-256, and this newest email's link replaces the earlier one's
    (`mintVolunteerInvitationLink`). One used, withdrawn or past its date since the press, an address corrected since, or an event
    called off or over withdraws the message (§331's rule at the moment of sending). The roles named are the ones that still need
    people, each half in its own language; the club's line travels as typed. The button is the volunteers' page with `?invite=` —
    from `APP_BASE_URL`, in the message's language (AGENTS.md §8).
  */
  if (row.messageType === "VOLUNTEER_INVITATION") {
    const payload = row.payloadJson as { invitationId?: unknown } | null;
    const invitationId = payload?.invitationId;
    const [invitation] =
      typeof invitationId === "string" && isUuid(invitationId)
        ? await db.select().from(eventVolunteerInvitations).where(eq(eventVolunteerInvitations.id, invitationId)).limit(1)
        : [];
    if (!invitation) throw new OutboxMessageWithdrawn("the invitation is gone");
    const eventAhead = eventDetails !== undefined && volunteerEventAhead(eventDetails, now);
    if (invitationStandingOf(invitation, eventAhead) !== "open") throw new OutboxMessageWithdrawn("the invitation was used or withdrawn, or the event was called off or is over");
    if (canonicalOrNull(row.recipientEmail) !== invitation.canonicalEmail) throw new OutboxMessageWithdrawn("the invitation's address changed since it was queued");
    if (!eventDetails || !eventDetails.slug) throw new OutboxMessageWithdrawn("the event has no page to invite to");
    const link = await mintVolunteerInvitationLink(db, invitation.id, row.recipientEmail, now);
    if (!link) throw new OutboxMessageWithdrawn("the invitation can no longer be sent");
    const offer = await readPublicVolunteerRoles(db, invitation.eventId);
    const open = rolesWithCategoryWords(offer.categories, offer.roles.filter((role) => roleTakesPeople(role)));
    data.participantName = "";
    data.volunteerInvitation = {
      // The club's line in each half's own language (§354): the second half reads `messageOther`, never the first half's words.
      message: locale === "ro" ? invitation.messageRo : invitation.messageEn,
      messageOther: locale === "ro" ? invitation.messageEn : invitation.messageRo,
      rolesRo: open.map((role) => roleLabel(role, "ro")),
      rolesEn: open.map((role) => roleLabel(role, "en")),
    };
    payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/events/[slug]/volunteers", params: { slug: eventDetails.slug }, query: { invite: link.secret } } })}`;
  }
  // The update's one button is the event's own page (§331): public, no token — and, like every
  // action, absent from a club copy.
  // The organizer's message too (§364): the one place a runner checks what the message is about.
  if ((row.messageType === "EVENT_UPDATE_NOTICE" || row.messageType === "ORGANIZER_MESSAGE") && data.eventUrl) payloadActionUrl = data.eventUrl;
  // "Registration is open" (§146): no participant, no token; the action is the ordinary
  // registration page, which asks everything itself.
  if (row.messageType === "REGISTRATION_OPENED" && eventDetails?.slug) {
    payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/events/[slug]/register", params: { slug: eventDetails.slug } } })}`;
  }
  /*
    «Vin!» (§811): the one message of an answer typed on a turn-up event's page — no participant, no registration. The answer is
    read now (`payload.rsvpId`): one taken back, an address changed, or an event cancelled, started or gone since the press is
    withdrawn (`OutboxMessageWithdrawn`) — nothing to confirm (§331's rule at the moment of sending). Its shape follows the
    answer: still unconfirmed → «Da, vin» with «Nu vin» under it; already counted → only «Nu mai vin»; asked from the page's
    small fold (`payload.request = "withdraw"`) → «Nu mai vin». Both links are minted here (§14.5): the secrets are in this email
    alone, the rows keep their hashes, and a newer message's links replace these.
  */
  if (row.messageType === "RSVP_CONFIRM") {
    const payload = row.payloadJson as { rsvpId?: unknown; request?: unknown } | null;
    const rsvpId = payload?.rsvpId;
    const [answer] =
      typeof rsvpId === "string" && isUuid(rsvpId)
        ? await db
            .select({ id: eventRsvps.id, eventId: eventRsvps.eventId, canonicalEmail: eventRsvps.canonicalEmail, confirmedAt: eventRsvps.confirmedAt, showName: eventRsvps.showName, displayName: eventRsvps.displayName, clubMember: eventRsvps.clubMember })
            .from(eventRsvps)
            .where(eq(eventRsvps.id, rsvpId))
            .limit(1)
        : [];
    if (!answer) throw new OutboxMessageWithdrawn("the answer was taken back or erased");
    if (canonicalOrNull(row.recipientEmail) !== answer.canonicalEmail) throw new OutboxMessageWithdrawn("the answer's address changed since the message was queued");
    if (!eventDetails || eventDetails.eventStatus !== "SCHEDULED" || eventDetails.startsAt.getTime() <= now.getTime()) {
      throw new OutboxMessageWithdrawn("the event was cancelled or has started");
    }
    // The tick off, or a registration given to the event since the press: the event no longer takes answers, so nothing to confirm.
    const [gate] = await db
      .select({
        mode: events.registrationMode,
        enabled: events.rsvpEnabled,
        type: events.type,
        surface: events.surface,
        offersGroupRunDeclaration: events.offersGroupRunDeclaration,
      })
      .from(events)
      .where(eq(events.id, answer.eventId)).limit(1);
    if (!gate || gate.mode !== "NONE" || !gate.enabled) throw new OutboxMessageWithdrawn("the event no longer takes «Vin!» answers");
    const stage = payload?.request === "withdraw" ? "withdraw" : answer.confirmedAt ? "counted" : "confirm";
    const links = await mintRsvpLinks(db, { rsvpId: answer.id, startsAt: eventDetails.startsAt, confirm: stage === "confirm", now });
    if (!links) throw new OutboxMessageWithdrawn("the event has started");
    const linkUrl = (pathname: "/vin/[token]", secret: string) =>
      `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname, params: { token: secret } } })}`;
    data.rsvpStage = stage;
    // The name the press would make public, said before it is pressed (the person who typed the address chose it, not the one who presses).
    if (stage === "confirm" && answer.showName && answer.displayName) data.rsvpShownName = answer.displayName;
    // The member mark that name would carry (§831): a tick whoever typed the address put on the page is declared for the owner, so the owner is told before it shows.
    if (stage === "confirm" && answer.showName && answer.displayName && answer.clubMember === "DECLARED") data.rsvpShownMember = true;
    if (stage === "confirm" && links.confirm) {
      payloadActionUrl = linkUrl("/vin/[token]", links.confirm);
      data.rsvpWithdrawUrl = linkUrl("/vin/[token]", links.withdraw);
    } else {
      payloadActionUrl = linkUrl("/vin/[token]", links.withdraw);
    }
    // «Semnează declarația» (§NNN): the run's public signing page, by the page's own rule (§393) — offered, and both texts in force in this language.
    const declarationKey = stage === "withdraw" || !eventDetails.slug ? null : offeredGroupRunDeclarationKey(gate);
    if (
      declarationKey &&
      (await findCurrentApprovedDocument(db, declarationKey, locale, now)) &&
      (await findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now))
    ) {
      data.signDeclarationUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/events/[slug]/declaration", params: { slug: eventDetails.slug } } })}`;
    }
  }
  /*
    `DECLARATION_HOLD_EXPIRED` (§638): the deadline that passed, from the payload `expireStaleHolds`
    wrote (the row's own column otherwise), each half in its own words (§377: a stated deadline says
    the date); whether the place went to the waiting list, a fact of the release; and what the person
    can do now, read off the event as it stands at the send (`holdLapsedNext` says why not at the
    queueing). The button is the ordinary registration page — no token (§12.8), and absent from a club
    copy like every action (§320) — and only when the form would take them: never while the organizers
    keep the site's door shut (`paused`, `offersOnly`, §906), as the card draws no button then.
  */
  if (row.messageType === "DECLARATION_HOLD_EXPIRED" && registration) {
    const lapsed = await describeLapsedHold(db, row, registration, now);
    // §331 at the moment of sending, as `OutboxMessageWithdrawn` says: a race cancelled or started since,
    // or a registration that moved on (restarted, signed late, or a newer hold lapsed), has nothing left to tell.
    if (!lapsed) throw new OutboxMessageWithdrawn("the lapsed hold's event is over or cancelled, or the registration moved on from that hold");
    const zone = eventDetails?.timezone ?? CLUB_TIME_ZONE;
    // At the deadline's own release (§914) the sentence states the window's deadline, the one everybody was given.
    const stated = lapsed.atDeadline ?? lapsed.deadline;
    if (stated) {
      data.holdExpiresAtFormatted = formatDeadlineInSentence(stated, zone, locale);
      data.holdExpiresAtFormattedOther = formatDeadlineInSentence(stated, zone, otherLocale(locale));
    }
    data.holdLapsedToWaitlist = lapsed.toWaitlist;
    data.holdLapsedAtDeadline = lapsed.atDeadline !== null;
    data.holdLapsedNext = lapsed.next;
    if ((lapsed.next === "register" || lapsed.next === "waitlist") && eventDetails?.slug) {
      payloadActionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/events/[slug]/register", params: { slug: eventDetails.slug } } })}`;
    }
  }
  // The desk code on the confirmation and the reminder (BR-REQ-037-08). A confirmed
  // registration made before codes existed gets one here, so a resent confirmation carries it too.
  // The club's own notice (§245) needs the number and nothing else the runner's copy carries:
  // no check-in code and no QR, because neither means anything in a club mailbox.
  if (row.messageType === "CLUB_CONFIRMATION_NOTICE" && registration) {
    data.bibNumber = writtenNumber(raceNumberOf(registration));
  }

  /*
    «Trimite și numărul de concurs și codul QR» (§943): the organizers' message carries the same code, QR and number as the
    three below only when its own row carries the send's flag — set only on the rows of registrations confirmed when it
    was queued — at the registration's own address, and only for a registration confirmed now, as it renders
    (`organizerQrApplies`; the condition below asks the state once more): a send drains over hours, and a runner who
    cancelled since reads the words alone. Never the club's copy (§320).
  */
  const organizerQr =
    row.messageType === "ORGANIZER_MESSAGE" &&
    organizerQrApplies({ sendQr: readOrganizerSendQr(row.payloadJson), clubCopy, recipientParticipantId: row.participantId, registration });

  if (
    (row.messageType === "REGISTRATION_CONFIRMED" || row.messageType === "EVENT_REMINDER" || row.messageType === "BIB_ASSIGNED" || organizerQr) &&
    registration?.status === "CONFIRMED" &&
    !familyConfirmed
  ) {
    // The desk hands the number against this code; a club mailbox has no use for it (§245's
    // reasoning for the club's own notice, and §320's for the club copy).
    if (!clubCopy) {
      let code = registration.checkinCode;
      if (!code) {
        code = newCheckinCode();
        await db.update(registrations).set({ checkinCode: code }).where(eq(registrations.id, registration.id));
      }
      const qrUrl = `${env.APP_BASE_URL}/api/registrations/qr/${code}.png`;
      /*
        On the organizers' message the two are the block's own (§943), never a field of the words: `{checkinCode}` stays
        empty in whatever the organizers wrote (`placeholdersFilledBy`), since those words are the same for everybody.
      */
      if (organizerQr) data.organizerQr = { checkinCode: code, qrUrl };
      else {
        data.checkinCode = code;
        data.checkinQrUrl = qrUrl;
      }
    }
    /*
      The number the confirmation gave (§548; the owner: "peste tot trebuie să apară BID-ul!!"):
      drawn in the same transaction that confirmed the registration, so the confirmation carries
      it, and it never moves afterwards. Only these messages of a confirmed registration carry a
      number; the verification link and the declaration request say nothing about one.
    */
    data.bibNumber = writtenNumber(raceNumberOf(registration));
  }

  /*
    A family's one confirmation (§519): one block per person, headed by the name — the QR code and the
    desk code the desk hands the number against, and the race number from the one helper the page and
    the export read (`raceNumberOf`: the number each person's own confirmation gave, §548), or «încă fără număr».
    A code is given here to a person confirmed before codes existed, as above. The club's copy names
    the people and their numbers, never a code or a QR (§320).
  */
  if (familyConfirmed) {
    const people: NonNullable<TemplateData["familyConfirmed"]>[number][] = [];
    for (const person of familyConfirmed) {
      let code = person.checkinCode;
      if (!clubCopy && !code) {
        code = newCheckinCode();
        await db.update(registrations).set({ checkinCode: code }).where(eq(registrations.id, person.id));
      }
      const number = raceNumberOf(person);
      people.push({
        name: person.registeredName,
        // The greeting's word for this person (§519): the first word of the first name typed.
        ...(person.firstName?.trim() ? { firstName: person.firstName.trim().split(/\s+/)[0] } : {}),
        ...(clubCopy || !code ? {} : { checkinCode: code, qrUrl: `${env.APP_BASE_URL}/api/registrations/qr/${code}.png` }),
        raceNumber: writtenNumber(number) ?? null,
      });
    }
    data.familyConfirmed = people;
  }

  /*
    Another person on one address (§389, §446): what the submission decided, from the row — the
    club's limit as it stood then, whether the address had reached it, and the kept form by its id.
    At the limit the message is the sentence that says so, and no token is minted for a link it does
    not carry. Otherwise the message names who the address holds here now — its own active
    registrations, first name and initial, never anybody else's — and the person the form named,
    read from the kept form at send time; with the form gone (confirmed, or lapsed and purged) there
    is nothing to confirm, and no link either.
  */
  let familyEntry: PendingFamilyEntry | undefined;
  /*
    A family sitting's one message (§519): «Înscriere de familie: 3 persoane la …». Everybody the
    sitting sent the form for and nobody confirmed yet — its new registrations, then its kept forms —
    each by full name and birth date, read at send time; who the address held before, as "Ana P.";
    one button for all of them. Confirmed already, or lapsed: the lapsed shape, with no button.
  */
  let familySitting: FamilySitting | undefined;
  const sittingId = row.messageType === "REGISTER_ANOTHER_PERSON" ? (row.payloadJson as { familySittingId?: unknown } | null)?.familySittingId : undefined;
  if (typeof sittingId === "string") {
    const found = await findSittingById(db, sittingId);
    const people = found && sittingStillOpen(found, now) ? await sittingPeople(db, found, now) : null;
    /*
      A person with no reservation (none was free, or it lapsed) waits for a place only while the event
      is full and its waiting list takes them (§543). With the line closed nothing is promised: the press
      names them among the refused, as §519 names any refusal.
    */
    // Whether each stored reservation still holds as this message leaves (§543): before the sitting's fixed deadline.
    const holds = (person: { holdExpiresAt: Date | null }) => familyReservationHoldsAt(person.holdExpiresAt, now);
    const full = people && people.registrations.some((person) => !holds(person)) ? await waitlistTakesNewcomer(db, found!.eventId, now) : false;
    const listed = people
      ? [
          /*
            Each registration's place (§543): reserved by its form while the reservation holds — until the
            sitting's fixed deadline, which this send does not move — or the waiting list once the address
            is confirmed. A kept form keeps §446's line: its held place (`family_place_holds`) is counted
            but names nobody.
          */
          ...people.registrations.map((person) => ({
            name: person.registeredName,
            birthDate: person.birthDate ?? "",
            place: holds(person) ? ("reserved" as const) : full ? ("waitlist" as const) : undefined,
          })),
          ...people.entries.map((entry) => {
            const person = personOfEntry(entry);
            return { name: person.legalName, birthDate: person.birthDate?.slice(0, 10) ?? "" };
          }),
        ]
      : [];
    if (found && listed.length > 0) {
      familySitting = found;
      data.familySittingPeople = listed;
      data.familyRegistered = await registeredOnAddress(db, found.eventId, found.participantId, found.registrationIds);
      // …and with their state (§543): a person confirmed before is said so, and asked nothing again.
      // Only the ones this message does not list (the review of 2026-09-28): a sitting's person who confirmed
      // from an earlier email is no longer pending, so they are said here as «confirmat», never dropped.
      data.familyRegisteredStates = await registeredOnAddressWithStates(db, found.eventId, found.participantId, people!.registrations.map((person) => person.id));
      data.addressCap = (await readAddressCap(db)).cap.registrationsPerAddress;
      // Somebody listed already got an email of their own before «Da» (§536): one line says this button covers them too.
      if (
        people &&
        (await sittingEarlierEmailSent(db, {
          registrationIds: people.registrations.map((person) => person.id),
          entryIds: people.entries.map((entry) => entry.id),
        }))
      ) {
        data.familyEarlierSent = true;
      }
    } else {
      data.familyEntryGone = true;
    }
  } else if (row.messageType === "REGISTER_ANOTHER_PERSON") {
    const payload = (row.payloadJson ?? {}) as { atCap?: unknown; registrationsPerAddress?: unknown; familyEntryId?: unknown };
    data.addressAtCap = payload.atCap === true;
    if (typeof payload.registrationsPerAddress === "number") data.addressCap = payload.registrationsPerAddress;
    const found = !data.addressAtCap && typeof payload.familyEntryId === "string" ? await findFamilyEntryById(db, payload.familyEntryId) : undefined;
    // The link's window counted from this send (§513): the token below is minted to it.
    const kept = found && rebase?.kind === "familyLink" && rebase.entryId === found.id ? { ...found, expiresAt: rebase.to } : found;
    if (kept && kept.expiresAt.getTime() > now.getTime()) {
      familyEntry = kept;
      const person = personOfEntry(kept);
      data.familyPersonName = person.legalName;
      data.familyPersonBirthDate = person.birthDate?.slice(0, 10) ?? "";
      data.familyRegistered = await registeredOnAddress(db, kept.eventId, kept.participantId);
    } else if (!data.addressAtCap) {
      // Confirmed, or lapsed and purged — deferred past the window (§40) or sent again after the
      // press: the lapsed shape, which promises no button (§446).
      data.familyEntryGone = true;
    }
  }

  const purpose = TOKEN_PURPOSE_BY_MESSAGE_TYPE[row.messageType];

  // A club copy has no action button at all — not even the thank-you's public link — so there is
  // one rule to check rather than a list of which actions are safe to copy (§320).
  let actionUrl: string | undefined = clubCopy ? undefined : payloadActionUrl;
  if (purpose === "REGISTER_ANOTHER_PERSON" && familySitting) {
    if (row.participantId && !clubCopy) {
      /*
        The link's life counted from this send, as the message states it (§377): the sitting's
        registrations and kept forms still live, and the sitting, move to the club's email-link window
        from now — the form was sent a window and a pinger's wait ago.
      */
      // The links only (§543): the places the sitting reserved keep its fixed deadline, which no send moves — late or on time.
      familySitting = await extendSittingLinks(db, familySitting, emailLinkExpiresAt(now, settings), now);
      /*
        The family's one link (§519): single use, hashed at rest, minted here at send time (§12.8,
        §14.5), scoped to the registration the sitting names and tied to the sitting by the token's
        id, alive until the last thing it can act on lapses. Opening the page reads it; the press
        spends it, confirms the address and everybody on the list, and opens the declarations.
      */
      const issued = await issueActionToken(db, {
        participantId: row.participantId,
        registrationId: familySitting.registrationId,
        purpose,
        expiresAt: familySitting.expiresAt,
        now,
      });
      await linkSittingToken(db, familySitting.id, issued.token.id);
      actionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/registrations/family/[token]", params: { token: issued.secret } } })}`;
      /*
        «Toate înscrierile mele» (§77): the address's own page, beside the button — each person's
        state and declaration, there before the press and after it. Its own token, as the "my
        registrations" message mints it, superseding the older one (§12.8).
      */
      const mine = await issueActionToken(db, {
        participantId: row.participantId,
        registrationId: null,
        purpose: "MANAGE_PROFILE",
        expiresAt: new Date(now.getTime() + DEFAULT_TOKEN_HOURS * 60 * 60_000),
        now,
      });
      data.familyMineUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/registrations/mine/[token]", params: { token: mine.secret } } })}`;
    }
    // Until when the places are reserved (§543): the sitting's fixed deadline, as the rows carry it.
    await describeFamilyReservations(db, familySitting, data, locale, now);
  } else if (purpose === "REGISTER_ANOTHER_PERSON") {
    if (familyEntry && row.participantId && row.registrationId && !clubCopy) {
      /*
        A kept form a family sitting held (§519; one person's sitting keeps this message): it is
        leaving now, so the form — and the link below, which lives exactly as long — lives the club's
        email-link window from this send, as the message says, the same rule as the held verification
        email's (`extendHeldVerificationLink`): only a live form, lengthened and never shortened.
      */
      if (familyEntry.sittingId !== null) {
        const extended = await extendHeldFamilyEntry(db, familyEntry.id, emailLinkExpiresAt(now, settings), now);
        if (extended) familyEntry = { ...familyEntry, expiresAt: extended };
      }
      /*
        Single use, hashed at rest, minted here at send time like every link (§12.8, §14.5), and
        alive exactly as long as the kept form — the club's email-link window ("Termene", §377) from
        the submission. Scoped to the registration the address already holds here, which names the
        event and the participant, and tied to the kept form by the token's id, so it confirms this
        one person and nobody else. Opening the page reads it; only the press spends it.
      */
      const issued = await issueActionToken(db, {
        participantId: row.participantId,
        registrationId: row.registrationId,
        purpose,
        expiresAt: familyEntry.expiresAt,
        now,
      });
      await linkFamilyEntryToken(db, familyEntry.id, issued.token.id);
      const path = getPathname({ locale, href: { pathname: "/registrations/family/[token]", params: { token: issued.secret } } });
      actionUrl = `${env.APP_BASE_URL}${path}`;
      /*
        «Nu înscriu această persoană» (§468): the same token, the page's "no" shape. One decision per
        link: whichever answer is pressed spends it, and opening either changes nothing (§12.8).
      */
      data.familyDeclineUrl = `${actionUrl}?decline=1`;
    }
  } else if (familyConfirmed && row.participantId && !clubCopy) {
    /*
      A family's one confirmation (§519): its button is «Toate înscrierile mele» (§77) — every person's
      state, number, «nu mai pot veni» and the public list's switch, behind the address's own link —
      rather than one person's manage link. Its own token, superseding the older one (§12.8).
    */
    const mine = await issueActionToken(db, {
      participantId: row.participantId,
      registrationId: null,
      purpose: "MANAGE_PROFILE",
      expiresAt: new Date(now.getTime() + DEFAULT_TOKEN_HOURS * 60 * 60_000),
      now,
    });
    actionUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/registrations/mine/[token]", params: { token: mine.secret } } })}`;
  } else if (purpose && purpose !== "ACCEPT_INVITATION" && row.participantId && !clubCopy) {
    const route = ROUTE_BY_PURPOSE[purpose];
    const defaultExpiresAt = new Date(now.getTime() + DEFAULT_TOKEN_HOURS * 60 * 60_000);
    // Borrow the registration's own deadline so the token dies when the place does — but only
    // while that deadline is still ahead of `now`. A hold can lapse between this message being
    // queued and a delayed batch actually rendering it; issuing a token that expires in the
    // past would fail outright, and the registration's own status guard is what correctly
    // refuses a stale click regardless of how long the token stays valid. For the declaration
    // that deadline is the event's start, not the hold's (§160): a hold past its deadline is
    // kept while nobody waits, and the link in the email must still open the declaration then.
    //
    // The start is read from the event's own row rather than from `eventDetails`, which is a
    // join through `event_translations`: how long a secret lives must not depend on whether
    // somebody has written the event's text in a locale (AGENTS.md §12.8).
    const holdExpiresAt = registration?.holdExpiresAt;
    const eventStartsAt =
      purpose === "COMPLETE_DECLARATION" && eventId
        ? (eventDetails?.startsAt ?? (await findEventStartsAt(db, eventId)))
        : undefined;
    /*
      The verification link dies when the registration's own link does (§377, §420): the lapse
      written on the row when it entered `PENDING_EMAIL_CONFIRMATION`, or — on a row written before
      the column — the club's hours from now. It used to borrow `holdExpiresAt`, which that state
      never has, and so lived the fourteen-day default: after the job had lapsed the row at 48 hours,
      the link was still good, was spent on a click, and the page said "confirmed, now sign" to a
      registration that no longer existed (BR-REQ-031-03 criterion 2).
    */
    /*
      A verification email a family sitting held (§519): it is leaving now, so its link lives the club's
      window from this send — the sentence «valabil 48 de ore» is true of the link it carries.
    */
    const heldLink =
      purpose === "VERIFY_REGISTRATION_EMAIL" && registration && (row.payloadJson as Record<string, unknown> | null)?.[SITTING_HELD] === true
        ? await extendHeldVerificationLink(db, registration.id, emailLinkExpiresAt(now, settings), now)
        : null;
    // A one-person sitting's reserved place (§543) keeps the sitting's fixed deadline: this send moves the link, never the place.
    // The public list's switch (§1017) borrows no deadline: a confirmed runner's old hold is not its life — the fortnight is.
    const placeUntil =
      purpose === "COMPLETE_DECLARATION"
        ? (eventStartsAt ?? holdExpiresAt)
        : purpose === "VERIFY_REGISTRATION_EMAIL"
          ? (heldLink ?? registration?.emailLinkExpiresAt ?? emailLinkExpiresAt(now, settings))
          : purpose === "LIST_CONSENT"
            ? null
            : holdExpiresAt;
    const expiresAt = placeUntil && placeUntil.getTime() > now.getTime() ? placeUntil : defaultExpiresAt;
    const issued = await issueActionToken(db, {
      participantId: row.participantId,
      registrationId: row.registrationId,
      purpose,
      expiresAt,
      now,
      /*
        A declaration link for a registration that holds a declaration replaces any earlier offer link
        of it (§619, §643): an open offer an Administrator seated «În afara locurilor» became this hold,
        and the offer's email must not stay a second working link — its page says a newer email has it.
      */
      ...(purpose === "COMPLETE_DECLARATION" && registration?.status === "PENDING_DECLARATION" ? { alsoReplaces: ["WAITLIST_OFFER"] as const } : {}),
    });
    const path = getPathname({ locale, href: { pathname: route, params: { token: issued.secret } } });
    actionUrl = `${env.APP_BASE_URL}${path}`;
    // The confirmation's second use of the same manage token: the signed declaration as a
    // PDF (§95), read without spending it.
    if (row.messageType === "REGISTRATION_CONFIRMED" || row.messageType === "DECLARATION_SIGNED") {
      data.declarationPdfUrl = `${env.APP_BASE_URL}/api/registrations/declaration/${issued.secret}`;
    }
    // "I can't make it any more" is the manage page's cancel section, one tap from the mail (§96).
    if (purpose === "MANAGE_REGISTRATION") data.manageUrl = actionUrl;
  }

  /*
    The confirmation's second token: the public participant list, the participant's own switch
    (BR-REQ-039-01; `DECISIONS.md` §143). "Nu vreau să apar pe lista de participanți & rezultate"
    when the name is on it, "Vreau să apar pe lista de participanți & rezultate" when it is not — the link reads the row as it stands at send time.

    Its own purpose, `LIST_CONSENT`, rather than a second use of the manage token above:
    spending one must not spend the other, and one active token per (registration, purpose) is
    what the table enforces. The lifetime is the same fortnight the manage link gets; after it,
    "Înscrierile mele" and the manage page carry the same button under their own links.
  */
  if (row.messageType === "REGISTRATION_CONFIRMED" && row.participantId && registration && !clubCopy && !familyConfirmed) {
    const issued = await issueActionToken(db, {
      participantId: row.participantId,
      registrationId: registration.id,
      purpose: "LIST_CONSENT",
      expiresAt: new Date(now.getTime() + LIST_CONSENT_TOKEN_HOURS * 60 * 60_000),
      now,
    });
    const path = getPathname({ locale, href: { pathname: ROUTE_BY_PURPOSE.LIST_CONSENT, params: { token: issued.secret } } });
    data.listConsentUrl = `${env.APP_BASE_URL}${path}`;
    data.listed = !registration.listOptOut;
  }

  /*
    «Nu mai pot ajunge» (§558, amending §81 and §419; the owner, 2026-09-29: «în fiecare mail trebuie
    să fie clar butonul de „Nu mai pot ajunge”»): every message about a live registration, at its own
    address, carries a cancel that asks first, then cancels that person (§547). Never on a club copy
    (§320), never after the start or on an event that will not run, never on a registration that is
    no longer active — and on the family link only in the family sitting's shape (below).

    Which link, in this order — always the registration's own manage page, one tap from the email:
    1. the manage token this send already minted (the confirmation, the reminder, the number, the
       signed declaration, the manage link) — today's «Nu mai pot veni», at `#cancel`;
    2. a family's own «Toate înscrierile mele» this send minted, on the two messages that list several
       people (the family's one confirmation, the family sitting's message): the page lists every
       person of the address with their own cancel (§77, §547);
    3. on every other message (the address to confirm, the declaration request, the waiting list and
       its offer, the offer lapsed, the organizer's notice and message), a manage token minted here for
       this send. It supersedes the registration's older manage link (BR-REQ-036-02 criterion 5), as
       every newer manage link always did: the newest email about the registration is the one whose
       link works, and its page carries everything the older one did — the QR, «Am ajuns», the public
       list's switch, the cancel. A retry after a failed send mints again, and the retry's link wins.
  */
  const cannotComeFor = familyConfirmed?.[0] ?? registration;
  const cannotComeShape = row.messageType !== "REGISTER_ANOTHER_PERSON" || familySitting !== undefined;
  if (!clubCopy && row.participantId && cannotComeFor && cannotComeShape && CANNOT_COME_MESSAGES.has(row.messageType)) {
    // The event as the batch's one read holds it (§489); a second read only for an event with no text in any language.
    const known = cannotComeFor.eventId === eventId ? eventTexts[0] : undefined;
    const eventState = known
      ? { startsAt: known.startsAt, eventStatus: known.eventStatus }
      : (
          await db
            .select({ startsAt: events.startsAt, eventStatus: events.eventStatus })
            .from(events)
            .where(eq(events.id, cannotComeFor.eventId))
            .limit(1)
        )[0];
    if (
      cannotComeApplies({
        messageType: row.messageType,
        clubCopy,
        recipientParticipantId: row.participantId,
        registration: cannotComeFor,
        event: eventState,
        now,
      })
    ) {
      /*
        «Vin» (the decision «Cere reconfirmarea»): the cancel's sibling on the same token, to the same page's `#reconfirm`,
        only on an organizer's message whose own row carries the ask's flag — set only on a row the send wrote an ask for —
        and only for a registration still asked when it renders (`reconfirmApplies`). No new token, no new purpose: the page reads the manage token and never spends it.
      */
      const reconfirm = reconfirmApplies({
        askReconfirm: row.messageType === "ORGANIZER_MESSAGE" && readOrganizerAskReconfirm(row.payloadJson),
        messageType: row.messageType,
        clubCopy,
        recipientParticipantId: row.participantId,
        registration: cannotComeFor,
        event: eventState,
        now,
      });
      if (data.manageUrl && !familyConfirmed && cannotComeFor.id === row.registrationId) {
        data.cannotComeUrl = cannotComeUrlOf(data.manageUrl);
        if (reconfirm) data.reconfirmUrl = reconfirmUrlOf(data.manageUrl);
      } else if (familyConfirmed && actionUrl) {
        data.cannotComeUrl = actionUrl;
      } else if (familySitting && data.familyMineUrl) {
        data.cannotComeUrl = data.familyMineUrl;
      } else {
        const issued = await issueActionToken(db, {
          participantId: row.participantId,
          registrationId: cannotComeFor.id,
          purpose: "MANAGE_REGISTRATION",
          expiresAt: new Date(now.getTime() + DEFAULT_TOKEN_HOURS * 60 * 60_000),
          now,
        });
        const path = getPathname({ locale, href: { pathname: ROUTE_BY_PURPOSE.MANAGE_REGISTRATION, params: { token: issued.secret } } });
        const base = `${env.APP_BASE_URL}${path}`;
        data.cannotComeUrl = cannotComeUrlOf(base);
        // The organizer's message lands here (it mints no token of its own): «Vin» on the same one.
        if (reconfirm && cannotComeFor.id === row.registrationId) data.reconfirmUrl = reconfirmUrlOf(base);
      }
      /*
        «Semnează declarația» (§947; the owner, 2026-11-16: «vreau ca cei care nu au semnat declaratia sa o poata semna»):
        on an organizer's message whose own row carries the send's flag — set only on the rows of registrations that owed
        the declaration when it was queued — and only for a registration that owes it still, as the email leaves, where
        «Nu mai pot ajunge» goes too (`organizerSignLinkApplies`). The declaration request's own link, minted the same
        way: `COMPLETE_DECLARATION`, single use, hashed at rest, alive until the start (§160) — the page it opens asks
        whatever the request's page asks, and nothing here signs, confirms or moves anything. It replaces the
        registration's earlier declaration link, as every newer link does (BR-REQ-036-02 criterion 5), and any offer link
        left from before the hold (§643): the newest email about the declaration is the one whose button works.
      */
      if (
        eventState &&
        cannotComeFor.id === row.registrationId &&
        organizerSignLinkApplies({
          signLink: row.messageType === "ORGANIZER_MESSAGE" && readOrganizerSignLink(row.payloadJson),
          messageType: row.messageType,
          clubCopy,
          recipientParticipantId: row.participantId,
          registration: cannotComeFor,
          event: eventState,
          now,
        })
      ) {
        const issued = await issueActionToken(db, {
          participantId: row.participantId,
          registrationId: cannotComeFor.id,
          purpose: "COMPLETE_DECLARATION",
          // The start is ahead: `organizerSignLinkApplies` asked it.
          expiresAt: eventState.startsAt,
          now,
          alsoReplaces: ["WAITLIST_OFFER"],
        });
        const path = getPathname({ locale, href: { pathname: ROUTE_BY_PURPOSE.COMPLETE_DECLARATION, params: { token: issued.secret } } });
        data.signDeclarationUrl = `${env.APP_BASE_URL}${path}`;
      }
    }
  }

  // The signed declaration itself, rendered now from the rows and never stored as a file
  // (§95): a copy the participant keeps, in the language they signed in — on the confirmation
  // since §126, on the club's archive copy, and on the older message type for a resend.
  let attachments: OutgoingEmail["attachments"];
  let calendar: OutgoingEmail["calendar"];

  /**
   * The event in the runner's own calendar (§174; the owner: "și de iCal ca să poată pune în
   * calendar") — and, since §672, an invitation the calendar answers when the club named where the
   * answers go (the owner: «can we make it Smarter so that people can respond Going/NotGoing»).
   *
   * Without that address, exactly as before: the confirmation and the reminder, the two messages
   * somebody acts on, carry the same file the event page offers (§107, §159), built from the same
   * function, so what lands in a calendar says exactly what the page says. With it, they carry the
   * invitation instead, and «Detalii actualizate» about the time or the place and the cancellation
   * carry its update and its cancellation (`calendarPartFor`) — to a person who holds a place.
   *
   * A published, dated event only (`renderCalendarPart`). Never on a club copy (§320), which attaches
   * nothing: the rule is "no attachment", not a list.
   */
  const confirmedHere = familyConfirmed !== null || registration?.status === "CONFIRMED";
  // The four registration messages `calendarPartFor` may give a part; any other asks no setting.
  const mayCarryCalendar =
    !clubCopy &&
    (row.messageType === "REGISTRATION_CONFIRMED" ||
      row.messageType === "EVENT_REMINDER" ||
      row.messageType === "EVENT_UPDATE_NOTICE" ||
      row.messageType === "EVENT_CANCELLED" ||
      // «Vin!» (§811): the event's file, so the day is in the person's calendar — not on the message that only takes the answer back.
      (row.messageType === "RSVP_CONFIRM" && data.rsvpStage !== "withdraw"));
  if (mayCarryCalendar && eventDetails?.slug) {
    const rsvpTo = await calendarRsvpToForSending(db);
    // «Vin!» (§811) is the one message outside `calendarPartFor`'s four: it carries the event's published file whatever the club's
    // calendar-answers address says — a person who only said they come holds no place, and the calendar must not ask «Vii?» of them twice.
    const part: CalendarPart | null = row.messageType === "RSVP_CONFIRM" ? "file" : calendarPartFor({ messageType: row.messageType, clubCopy, rsvpTo, confirmed: confirmedHere, changes: updateChanges });
    if (part) {
      const carried = await renderCalendarPart(db, {
        part,
        locale,
        slug: eventDetails.slug,
        now,
        rsvpTo,
        sequence: eventDetails.calendarSequence,
        // The address the message goes to — a family's one address (§389, §519) — and whom it greets:
        // a minor's parent or guardian (§108), else the person, else the family's first form.
        attendee: { email: row.recipientEmail, name: registration?.guardianName ?? data.participantName },
      });
      attachments = carried.attachments;
      calendar = carried.calendar;
    }
  }

  /*
    Which copy of the PDF, if any (§320): the whole document on the participant's own messages;
    on the club's archive copy (§99, §244) the identity document masked, because that copy leaves
    the platform for mailboxes nobody sweeps after seven days as the database is swept (§95) —
    the whole document stays in the event's bundle in the backoffice for those seven days. A
    club copy of a participant's message attaches nothing, and says when it was signed anyway.
  */
  /*
    «Schimbă adresa»: an address the Administrator typed, never confirmed since by its own link, gets the masked copy — one
    typo must not send the identity document to a stranger (`declarationPdfAudienceAfterMove`).
  */
  const pdfAudience = declarationPdfAudienceAfterMove(
    declarationPdfAudience(row.messageType, clubCopy),
    registration?.addressChangedAt ?? null,
    participant?.emailVerifiedAt ?? null,
  );
  if (
    (row.messageType === "REGISTRATION_CONFIRMED" || row.messageType === "DECLARATION_SIGNED" || row.messageType === "DECLARATION_ARCHIVE") &&
    registration &&
    !familyConfirmed
  ) {
    const signed = await findSignedDeclaration(db, registration.id);
    if (signed) {
      const pdf = pdfAudience
        ? await renderSignedDeclarationPdf(db, signed, registration.eventId, declarationWords(signed.locale, now), now, pdfAudience)
        : undefined;
      // Beside the calendar file, never instead of it: the confirmation carries both (§174).
      if (pdf) attachments = [...(attachments ?? []), { filename: "declaratie-semnata.pdf", contentType: "application/pdf", data: pdf }];
      // In the message's language — the registration's — and the other half in its own (§349);
      // the PDF beside it is in the declaration's.
      const signedZone = eventDetails?.timezone ?? CLUB_TIME_ZONE;
      data.signedAtFormatted = formatInSentence(signed.acceptedAt, signedZone, locale);
      data.signedAtFormattedOther = formatInSentence(signed.acceptedAt, signedZone, otherLocale(locale));
    }
  }
  // «Atașează traseul (GPX)» (§987): the route's file under its own name, typed as the page serves it — never on a club copy (§320).
  if (routeGpxAttachment && !clubCopy) attachments = [...(attachments ?? []), routeGpxAttachment];
  // The volunteer's accepted agreement (§758), beside nothing else: no calendar, no declaration rides on these.
  if (volunteerAgreementPdf) {
    attachments = [...(attachments ?? []), { filename: VOLUNTEER_AGREEMENT_PDF_NAME, contentType: "application/pdf", data: volunteerAgreementPdf }];
  }
  // A family's one confirmation (§519): every person's signed declaration, numbered in the family's order.
  if (familyConfirmed && pdfAudience) {
    for (const [index, person] of familyConfirmed.entries()) {
      const signed = await findSignedDeclaration(db, person.id);
      if (!signed) continue;
      const pdf = await renderSignedDeclarationPdf(db, signed, person.eventId, declarationWords(signed.locale, now), now, pdfAudience);
      if (pdf) attachments = [...(attachments ?? []), { filename: `declaratie-semnata-${index + 1}.pdf`, contentType: "application/pdf", data: pdf }];
    }
  }

  /*
    The club's copies of the declaration (§244), as the confirmation asked for them.

    Read from the payload rather than from the setting: the row is what was decided when the
    declaration was signed, and a list edited since must not silently redirect a copy that was
    already queued. Addresses only — `AGENTS.md` §14.5 keeps bodies and tokens out of the row,
    and an address is neither.

    Only the club's own messages carry copies on their envelope (§320). A participant's message
    never does — including a row queued before §320 with the old participant Bcc in its payload,
    which now goes to the participant alone rather than handing that mailbox the runner's live
    links — and a club copy goes to the one address its row is for.
  */
  const envelopeCopies = !clubCopy && !isParticipantMessage(row.messageType);
  const payload = (envelopeCopies ? (row.payloadJson ?? {}) : {}) as { cc?: unknown; bcc?: unknown };
  const addresses = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "") : [];

  return buildOutgoingEmail({
    to: row.recipientEmail,
    locale,
    idempotencyKey: row.idempotencyKey,
    messageType: row.messageType,
    data,
    actionUrl,
    attachments: clubCopy ? undefined : attachments,
    calendar: clubCopy ? undefined : calendar,
    // The club's own words, when it has written any (§247). Memoized for half a minute, so a
    // batch of twenty reads the setting once rather than twenty times.
    overrides: await readEmailCopyForSending(db, now),
    cc: addresses(payload.cc),
    bcc: addresses(payload.bcc),
  });
}

/**
 * A group run's optional self-declaration (§393): the signer's copy or the club's archive copy.
 *
 * About a declaration row, not a registration: no participant, no token, no manage link — there is
 * nothing to manage — and the PDF is drawn from the row at send time, never stored (§95), the
 * identity document masked on both copies (§320; the signer's since §419). A row whose declaration is
 * gone (erased, or swept seven days after the run) cannot be rendered, and says so: a failed render
 * is final (`AGENTS.md` §16.1), which is right — there is nothing left to send.
 */
async function renderGroupRunDeclarationRow(
  row: OutboxRow,
  db: RendererDb,
  now: Date,
  eventRows: (db: RendererDb, eventId: string) => Promise<readonly EventNotificationRow[]>,
  replyTo: string | undefined,
): Promise<OutgoingEmail> {
  const locale = row.locale as Locale;
  const archive = row.messageType === "GROUP_RUN_DECLARATION_ARCHIVE";
  const id = groupRunDeclarationIdOf(row.payloadJson);
  const signed = id ? await findSignedGroupRunDeclaration(db, id) : undefined;
  if (!signed) throw new Error("the group-run declaration this message is about no longer exists");

  const eventTexts = await eventRows(db, signed.eventId);
  const eventDetails = eventNotificationDetailsIn(eventTexts, locale);
  const otherDetails = eventTexts.find((candidate) => candidate.locale === otherLocale(locale) && candidate.locale !== eventDetails?.locale);
  const placeLater = eventDetails?.locationToBeAnnounced === true;
  const zone = eventDetails?.timezone ?? CLUB_TIME_ZONE;

  const data: TemplateData = {
    participantName: signed.typedName,
    // A minor's declaration: the parent is `participantName`, the minor is named beside them (§769, §330).
    ...(signed.minorTypedName !== null ? { groupRunMinorName: signed.minorTypedName } : {}),
    eventTitle: eventDetails?.title,
    eventLocationName: placeLater ? placeToBeAnnouncedWords(locale) : (eventDetails?.locationName ?? undefined),
    eventLocationNameOther: placeLater ? placeToBeAnnouncedWords(otherLocale(locale)) : (eventDetails?.locationNames[otherLocale(locale)] ?? undefined),
    eventStartsAtFormatted: formatEventStart(eventDetails, locale),
    eventStartsAtFormattedOther: formatEventStart(eventDetails, otherLocale(locale)),
    signedAtFormatted: formatInSentence(signed.acceptedAt, zone, locale),
    signedAtFormattedOther: formatInSentence(signed.acceptedAt, zone, otherLocale(locale)),
    replyTo,
    eventUrl: eventDetails?.slug
      ? `${env.APP_BASE_URL}${getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug: eventDetails.slug } } })}`
      : undefined,
    eventsUrl: `${env.APP_BASE_URL}${getPathname({ locale, href: "/events" })}`,
    contactUrl: `${env.APP_BASE_URL}${getPathname({ locale, href: "/contact" })}`,
  };
  if (otherDetails) {
    data.eventTitleOther = otherDetails.title;
    if (!placeLater && otherDetails.locationName) data.eventLocationNameOther = otherDetails.locationName;
  }

  /*
    A series' declaration (§523) says so in both emails: the series by its name — the run's title,
    in each half's language — and its rhythm, read off the run's dates now, «valabilă pentru toate
    alergările seriei». A one-off's says it is for that run, as before.
  */
  if (signed.seriesKey !== null) {
    const run = await findRunSeries(db, signed.eventId);
    data.groupRunSeries = true;
    data.seriesRhythm = seriesRhythmPhrase(run.dates, zone, locale);
    data.seriesRhythmOther = seriesRhythmPhrase(run.dates, zone, otherLocale(locale));
  }

  /*
    The signer's own link (§523): a secret minted here, at send time, its SHA-256 on the row (§12.8,
    §14.5) — the newest copy's replaces an older one's. It opens the run's next date with
    `?declaratie=…`, where the page reads «Ai semnat deja…» from it (`findSignatureByViewToken`); a
    read, never an action. The archive copy, and any club copy, carries none: it is the signer's.
  */
  let actionUrl: string | undefined;
  if (!archive && !isClubCopy(row.payloadJson)) {
    const secret = generateTokenSecret();
    await setGroupRunDeclarationViewToken(db, signed.id, hashTokenSecret(secret));
    // A series' signature opens the run's next date; one that covers its own date only (a one-off's,
    // or one signed under a text that names no series, §523) opens that date, the one it covers.
    const target = signed.seriesKey !== null ? await nextDateOfRun(db, signed.eventId, now) : signed.eventId;
    const targetDetails = target === signed.eventId ? eventDetails : eventNotificationDetailsIn(await eventRows(db, target), locale);
    if (targetDetails?.slug) {
      const path = getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug: targetDetails.slug } } });
      actionUrl = `${env.APP_BASE_URL}${path}?declaratie=${secret}#declaratie`;
    }
  }

  /*
    Both emailed copies with the identity document masked (§419; GDPR art. 5(1)(f), 25, 32): the
    signer's address was never confirmed — the declaration is signed on a page, no link is sent
    first — so one typo hands a stranger a national identification number. The backoffice keeps the
    whole document for its seven days (`participant`). The signer's message says so, and only when
    the text asked for a document at all; it always says how to have a declaration one did not
    sign deleted.
  */
  const pdf = await renderGroupRunDeclarationPdf(db, signed, declarationPdfAudience(row.messageType, false) ?? "club", now);
  if (!archive && signed.idDocument !== null) data.idDocumentMasked = true;
  /*
    The run as an invitation (§672; the owner chose the declaration's email over a «Vin» form of its
    own): to the signer, at the address they typed, under the name they signed with — only while the
    club named where the answers go, never on the archive copy or a club copy (`calendarPartFor`).
    The date they signed on: a series' declaration covers every date (§523), and the invitation is
    the one date's entry, as the feed's is.
  */
  let calendar: OutgoingEmail["calendar"];
  if (!archive && eventDetails?.slug) {
    const rsvpTo = await calendarRsvpToForSending(db);
    const part = calendarPartFor({ messageType: row.messageType, clubCopy: isClubCopy(row.payloadJson), rsvpTo, confirmed: true });
    if (part) {
      calendar = (
        await renderCalendarPart(db, {
          part,
          locale,
          slug: eventDetails.slug,
          now,
          rsvpTo,
          sequence: eventDetails.calendarSequence,
          attendee: { email: row.recipientEmail, name: signed.typedName },
        })
      ).calendar;
    }
  }
  // The archive copy's own copies (§244), read from the payload as the race's archive reads them.
  const payload = (archive ? (row.payloadJson ?? {}) : {}) as { cc?: unknown; bcc?: unknown };
  const addresses = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "") : [];

  return buildOutgoingEmail({
    to: row.recipientEmail,
    locale,
    idempotencyKey: row.idempotencyKey,
    messageType: row.messageType,
    data,
    actionUrl,
    attachments: pdf ? [{ filename: "declaratie-semnata.pdf", contentType: "application/pdf", data: pdf }] : undefined,
    calendar,
    overrides: await readEmailCopyForSending(db, now),
    cc: addresses(payload.cc),
    bcc: addresses(payload.bcc),
  });
}

/**
 * "duminică, 11 oct. 2026, 09:00" / "Sunday, 11 Oct 2026, 09:00", in the event's zone (§349).
 *
 * In the language's own case: nearly every template sets it inside a sentence ("programat
 * duminică, …"); the one line it starts — the facts under the heading — capitalises it there.
 */
function formatEventStart(event: { startsAt: Date; timezone: string } | undefined, locale: Locale): string | undefined {
  if (!event) return undefined;
  return formatInSentence(event.startsAt, event.timezone, locale);
}

/** The long form with its time, inside a sentence of a message (§349). */
function formatInSentence(at: Date, timeZone: string, locale: Locale): string {
  return formatDay(at, { locale, timeZone, style: "long", withTime: true, position: "inline" });
}

/**
 * Whether a newcomer would join the waiting list now (§543): the allocator's own decision for a family's
 * form, a **public** entry (`placeForNewcomer`) — no place by its formula, read as the public count reads
 * it (`readPublicAvailability`'s counts), or the line first whatever is free: somebody waiting in it (§615),
 * or «Locurile libere le dau doar eu» (§906, `newcomerJoinsLine` on the `public` channel) — and a line that
 * still takes somebody (§348) — for the family message's «pe lista de așteptare». An uncapped event is never
 * full, and the tick sends nobody to the line there.
 */
async function waitlistTakesNewcomer(db: RendererDb, eventId: string, now: Date): Promise<boolean> {
  const [event] = await db
    .select({
      capacity: events.capacity,
      waitlistCapacity: events.waitlistCapacity,
      freePlacesByOfferOnly: events.freePlacesByOfferOnly,
      placesKeptForClub: events.placesKeptForClub,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event || event.capacity === null) return false;
  const counts = await countOccupied(db, eventId, now);
  const waiting = await countEligibleWaitlisted(db, eventId);
  // A family's form is a public entry (§914): measured on the site's places, the capacity less those kept for the club.
  const queues =
    newcomerJoinsLine({ waitlisted: waiting, freePlacesByOfferOnly: event.freePlacesByOfferOnly, channel: "public", capacity: event.capacity }) ||
    !hasDirectAvailability({ capacity: announcedCapacity(event), occupied: computeOccupied(counts), eligibleWaitlisted: waiting });
  return queues && waitlistHasRoom({ waitlistCapacity: event.waitlistCapacity, waitlisted: waiting, openOffers: counts.unexpiredWaitlistOfferedHolds });
}

/**
 * Whether a person in the line waits for the organizers to give out the places rather than because every place is held
 * (§906), for `WAITLIST_JOINED`'s words — the allocator's rule, read at render time as every fact of the message is:
 *
 * - «Locurile libere le dau doar eu» in force (`publicEntryQueues` on the `public` channel): a public entry joins the line
 *   whatever is free, and no place goes out by itself (`offersOnItsOwn`) — the organizers give each one;
 * - or a place nobody holds beside the line: the capacity formula's own count with the line's claim left aside
 *   (`hasDirectAvailability`, no one waiting) — «Nu», or after the close, when no offer goes out by itself either. An
 *   uncapped event is never full.
 *
 * Either way «este complet momentan» would be false. Otherwise every place is held: the event is full.
 */
async function waitlistByHand(db: RendererDb, eventId: string, now: Date): Promise<boolean> {
  const [event] = await db
    .select({ capacity: events.capacity, freePlacesByOfferOnly: events.freePlacesByOfferOnly, placesKeptForClub: events.placesKeptForClub })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return false;
  if (publicEntryQueues({ freePlacesByOfferOnly: event.freePlacesByOfferOnly, channel: "public", capacity: event.capacity })) return true;
  // The site's places (§914): with the places kept for the club the only ones left, the site is full, as the page says.
  return hasDirectAvailability({ capacity: announcedCapacity(event), occupied: computeOccupied(await countOccupied(db, eventId, now)), eligibleWaitlisted: 0 });
}

/**
 * A released declaration hold's message (§638): the deadline that passed, whether the place went to the
 * waiting list, and what the person can do now (`holdLapsedNext`) — or null when there is nothing to
 * tell any more: the event was cancelled or has started since the release (§331, the sweep's own
 * `over`), or the registration is no longer this lapsed hold — restarted or signed late in the meantime,
 * expired since for another reason, or lapsed again with a newer deadline, whose own message (its own
 * key, `holdLapsedIdempotencyKey`) says so instead of this older one.
 */
async function describeLapsedHold(
  db: RendererDb,
  row: OutboxRow,
  registration: Registration,
  now: Date,
): Promise<{ deadline: Date | null; toWaitlist: boolean; atDeadline: Date | null; next: HoldLapsedNext } | null> {
  if (registration.status !== "EXPIRED" || registration.expiryReason !== "DECLARATION_HOLD_LAPSED") return null;
  const payload = (row.payloadJson ?? {}) as { deadline?: unknown; toWaitlist?: unknown; atDeadline?: unknown };
  // The deadline's own release (§914): the participation window's deadline the release ran for, when it was that.
  const releasedAt = typeof payload.atDeadline === "string" ? new Date(payload.atDeadline) : null;
  const atDeadline = releasedAt && !Number.isNaN(releasedAt.getTime()) ? releasedAt : null;
  const fromPayload = typeof payload.deadline === "string" ? new Date(payload.deadline) : null;
  const queuedFor = fromPayload && !Number.isNaN(fromPayload.getTime()) ? fromPayload : null;
  if (queuedFor && registration.holdExpiresAt?.getTime() !== queuedFor.getTime()) return null;
  const [event] = await db
    .select({
      registrationMode: events.registrationMode,
      eventStatus: events.eventStatus,
      startsAt: events.startsAt,
      dateToBeAnnounced: events.dateToBeAnnounced,
      timeToBeAnnounced: events.timeToBeAnnounced,
      registrationOpensAt: events.registrationOpensAt,
      registrationOpensSoon: events.registrationOpensSoon,
      registrationClosesAt: events.registrationClosesAt,
      publishedAt: events.publishedAt,
      capacity: events.capacity,
      waitlistCapacity: events.waitlistCapacity,
      // The site's door as the card reads it (§906): shut by the organizers, or the line's whatever is free.
      publicRegistrationOpen: events.publicRegistrationOpen,
      freePlacesByOfferOnly: events.freePlacesByOfferOnly,
      // The site's places (§914): the person comes back through the public form, measured on the capacity less those kept.
      placesKeptForClub: events.placesKeptForClub,
    })
    .from(events)
    .where(eq(events.id, registration.eventId))
    .limit(1);
  if (!event || event.eventStatus !== "SCHEDULED" || event.startsAt.getTime() <= now.getTime()) return null;
  const deadline = queuedFor ?? registration.holdExpiresAt;
  const counts = await countOccupied(db, registration.eventId, now);
  const waitlisted = await countEligibleWaitlisted(db, registration.eventId);
  return {
    deadline,
    toWaitlist: payload.toWaitlist === true,
    atDeadline,
    next: holdLapsedNext({
      registrationOpen: registrationState(event, now) === "OPEN",
      capacity: event.capacity,
      occupied: computeOccupied(counts),
      waitlisted,
      openOffers: counts.unexpiredWaitlistOfferedHolds,
      waitlistCapacity: event.waitlistCapacity,
      publicRegistrationOpen: event.publicRegistrationOpen,
      freePlacesByOfferOnly: event.freePlacesByOfferOnly,
      placesKeptForClub: event.placesKeptForClub,
    }),
  };
}

/**
 * Until when a family's places are reserved (§543), for the family's one message in both its
 * languages: the sitting's fixed deadline, as its reservations carry it — the first form's instant,
 * the club's window and hold, never moved by this send. Nothing when nobody listed holds one; a
 * reservation already past it (`familyReservationHoldsAt`) is not named.
 */
async function describeFamilyReservations(db: RendererDb, sitting: FamilySitting, data: TemplateData, locale: Locale, now: Date): Promise<void> {
  const held = (await sittingPendingRegistrations(db, sitting)).flatMap((row) =>
    row.holdExpiresAt && familyReservationHoldsAt(row.holdExpiresAt, now) ? [row.holdExpiresAt.getTime()] : [],
  );
  if (held.length === 0) return;
  const until = new Date(Math.max(...held));
  data.familyReservedUntilFormatted = reservedUntilPhrase(until, now, locale);
  data.familyReservedUntilFormattedOther = reservedUntilPhrase(until, now, otherLocale(locale));
}

function otherLocale(locale: Locale): Locale {
  return locale === "ro" ? "en" : "ro";
}
