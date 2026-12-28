import { and, asc, desc, eq, gt, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { eventTranslations, events, type PublicListClub } from "@/db/schema/events";
import { DEFAULT_PUBLIC_LIST_CLUB } from "@/modules/registrations/domain/public-list-club";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database, Transaction } from "@/db/types";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { routing } from "@/i18n/routing";
import type { Locale } from "@/i18n/routing";
import { startHeldBack } from "@/modules/events/domain/dated";
import { readCoHosts } from "@/modules/events/domain/co-hosts";
import { costPaidToExternalOrganizer, type EventCostType } from "@/modules/events/domain/cost";
import { difficultyLevel, storedDifficulty } from "@/modules/events/domain/difficulty";
import { estimatedDistance } from "@/modules/events/domain/distance";
import { estimatedElevation } from "@/modules/events/domain/elevation";
import { calendarSequenceMoves, EVENT_NOTICE_TEXT_MAX, type EventChangeKind, eventChangesToAnnounce, eventNoticeTextSchema } from "@/modules/events/domain/event-changes";
import { EVENT_TYPES, type EventType, hasProgramme, takesRegistrations } from "@/modules/events/domain/event-type";
import { englishNameAfterSave, PLACE_NAME_FIELD, PLACE_SHORT_FIELD, type PlaceNameField, type PlaceShortField, placeNameIn, placeShown } from "@/modules/events/domain/place";
import { queueEventCancelledNotices, queueEventUpdateNotices } from "@/modules/notifications/event-notices";
import {
  horizonEnd,
  occurrencesBetween,
  readRepeatRule,
  type RepeatCadence,
  type RepeatRule,
  repeatRuleSchema,
  untilEnd,
  WEEKDAYS,
  type Weekday,
} from "@/modules/events/domain/repeat";
import { readScheduleItems, type ScheduleItem, shiftScheduleItems } from "@/modules/events/domain/schedule";
import { addWallClockInterval, fromWallTimeInput, toWallTimeInput, wallClockWeekday } from "@/modules/events/domain/zoned-time";
import { recordAuditEvent } from "@/modules/audit/repository";
import { skipNewEventAlert } from "@/modules/newsletter/alert-skip";
import { currentDeadlines } from "@/modules/deadlines/deadlines";
import type { Deadlines } from "@/modules/deadlines/domain/deadlines";
import { revalidatePublicContent } from "@/modules/public-cache/cache";
import { wakeJobs } from "@/modules/jobs/schedule-cache";
import { findCurrentApprovedVersionId } from "@/modules/legal-documents/repository";
import { groupRunDeclarationKeyFor } from "@/modules/legal-documents/domain/keys";
import { deleteGroupRunDeclarationMessagesOfEvent, refuseHeldGroupRunDeclarationsOfEvent, rehomeGroupRunDeclarationsOfEvent } from "@/modules/group-run-declarations/repository";
import { eraseAllRegistrationsOfEvent } from "@/modules/registrations/admin-service";
import { CapacityBelowTakenError, computeOccupied } from "@/modules/registrations/domain/capacity";
import { assertPlacesKeptWithin, keptOf } from "@/modules/registrations/domain/kept-places";
import { countOccupied, countRegistrationsForEvent, countTestRegistrationsForEvent, lockEventForCapacity } from "@/modules/registrations/repository";
import { auditPlacesChange, placesMoved } from "./capacity-audit";
import { areTestRegistrationsAvailable, removeTestRegistrations } from "@/modules/registrations/test-registrations";
import { moveWindowHolds, type WindowHoldsMoved } from "@/modules/registrations/window-holds";
import { drainOutboxAfterResponse } from "@/modules/notifications/drain";
import { effectiveMinimumAge } from "@/modules/registrations/domain/age";
import { fillAvailableSpots } from "@/modules/registrations/service";
import { seriesBounds } from "@/modules/registrations/bibs";
import { HIDDEN_LIST_IN_RACE_SERIES, HIDDEN_LIST_ON_SPARES, HiddenListNumbersError } from "@/modules/registrations/domain/hidden-list";
import {
  canCreateEvent,
  canDeleteEvent,
  canEditEventFields,
  canHardDeleteEvent,
  canEditTranslation,
  canTransitionEvent,
  type EditorialStatus,
  isLiveContent,
} from "@/modules/staff-identity/domain/roles";
import { DomainError, isDomainError } from "@/shared/errors/domain-error";
import { durationBase } from "./duration";
import { assertSavedCheckpointsHold, copyCheckpoints, hasTypedDistance, listCheckpoints } from "@/modules/event-checkpoints/checkpoints";
import { loadGpxWaypoints } from "@/modules/event-checkpoints/gpx-file";
import { resolveStart, type StartSwitches } from "./start";
import { isWaitlistChoice, waitlistLengthPosted } from "./waitlist-choice";
import { isBlankValue } from "@/shared/forms/blank-value";
import { type BilingualText, isWrittenText, missingLanguage, type TextLanguage } from "@/shared/forms/both-languages";
import { hasRichTextContent, parseRichText, type RichTextDoc, richTextToPlainText } from "@/modules/content/rich-text/domain/schema";
import { attachYoutubePosters } from "@/modules/media/video-poster";
import { getStorage, isStorageConfigured } from "@/modules/media/storage";
import { readPostedRouteGpx } from "@/modules/events/domain/route-gpx";
import { routeMapsToStore } from "@/modules/events/domain/route-maps";
import { env } from "@/shared/config/env";
import { releaseRouteGpx, routeGpxKeyOf } from "./route-gpx";
import { DEFAULT_WEATHER_MODE, readWeatherMode, type WeatherMode } from "@/modules/weather/domain/mode";
import { raffleSettingsMoved } from "@/modules/volunteers/domain/raffle";
import {
  type EventFieldsInput,
  eventFieldsSchema,
  hiddenListBandIssue,
  missingPublicFields,
  newEventSchema,
  postedCover,
  type TranslationFields,
  translationFieldsSchema,
} from "./fields";
import {
  type EditableEvent,
  type EditableTranslation,
  findCoverPicture,
  findTakenSlugs,
  findTranslationById,
  findTranslationWithEventById,
  listTranslationsForEvent,
  readEventErasurePlan,
} from "./repository";

/**
 * Creating, editing, publishing and removing events (BR-REQ-050-01, BR-REQ-051-01).
 *
 * Priority-1 code — `docs/PRACTICES.md`. Read every line.
 *
 * Three rules run through all of it:
 *
 *   1. Authorization is asserted here, on the server, for every write (BR-REQ-060-01). The
 *      acting staff user is an argument, never a session this module reads for itself, so a
 *      page cannot pass "the user I already checked" and a test needs no browser.
 *   2. A save carries the version it was loaded with. A stale one is a CONFLICT and nothing is
 *      written (BR-REQ-051-01 criterion 5). Two organizers editing one event on a Sunday
 *      morning is the ordinary case, and last-write-wins would silently discard one of them.
 *   3. Publication is one state for the whole event, and reaching it requires a complete
 *      translation in every locale (`DECISIONS.md` §28). Both languages go live together;
 *      there is no half-published event for BR-REQ-040-02 to have to describe any more.
 */

type Actor = Pick<StaffUser, "id" | "role">;

/**
 * The conflict check, in one statement — once per table that carries a version.
 *
 * `WHERE id = ? AND version = ?` with the version incremented in the same UPDATE is what makes
 * this safe, and it is worth being explicit about why. Two organizers load version 4. Both
 * submit. PostgreSQL runs the first UPDATE; the second one blocks on the row lock, and when
 * the first commits it re-evaluates its WHERE clause against the *committed* row — now version
 * 5 — which no longer matches. It updates nothing, `RETURNING` yields no row, and the second
 * organizer is told their copy is stale.
 *
 * Reading the version and then updating in two statements would pass every single-threaded
 * test and lose an edit the first time two people saved within the same second.
 */
async function updateTranslationWithVersionGuard<T extends Record<string, unknown>>(
  db: Database<T>,
  translationId: string,
  expectedVersion: number,
  changes: Partial<typeof eventTranslations.$inferInsert>,
  now: Date,
): Promise<EditableTranslation> {
  const [updated] = await db
    .update(eventTranslations)
    .set({
      ...changes,
      version: sql`${eventTranslations.version} + 1`,
      updatedAt: now,
    })
    .where(
      and(eq(eventTranslations.id, translationId), eq(eventTranslations.version, expectedVersion)),
    )
    .returning();

  if (updated) return updated;

  // Nothing was written. Either the row is gone, or somebody else saved first — and the two
  // deserve different answers, so the caller can say "reload and reapply your changes" for
  // one and "this event no longer exists" for the other.
  const current = await findTranslationById(db, translationId);
  if (!current) throw new DomainError("NOT_FOUND", "no such event translation");

  throw new DomainError(
    "CONFLICT",
    `this translation was saved by someone else: you loaded version ${expectedVersion}, the current version is ${current.version}`,
  );
}

async function updateEventWithVersionGuard<T extends Record<string, unknown>>(
  db: Database<T>,
  eventId: string,
  expectedVersion: number,
  changes: Partial<typeof events.$inferInsert>,
  now: Date,
): Promise<EditableEvent> {
  const [updated] = await db
    .update(events)
    .set({ ...changes, version: sql`${events.version} + 1`, updatedAt: now })
    .where(and(eq(events.id, eventId), eq(events.version, expectedVersion)))
    .returning();

  if (updated) return updated;

  const [current] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!current) throw new DomainError("NOT_FOUND", "no such event");

  throw new DomainError(
    "CONFLICT",
    `this event was saved by someone else: you loaded version ${expectedVersion}, the current version is ${current.version}`,
  );
}

/**
 * Featuring an event un-features the previous one, in the caller's transaction.
 *
 * The database is the guarantee — a partial unique index refuses a second featured row — and
 * this clear is the mechanism that keeps the guarantee from simply rejecting every save. Both
 * statements are in one transaction so there is never an instant with none, and never a clear
 * that survives a failed set. Creating and duplicating go through it for the same reason a save
 * does: "remembering" to clear the flag is a race between two organizers, not a rule.
 */
async function clearFeaturedExcept<T extends Record<string, unknown>>(
  tx: Database<T>,
  eventId: string | null,
  now: Date,
): Promise<void> {
  await tx
    .update(events)
    .set({ featured: false, updatedAt: now })
    .where(eventId === null ? eq(events.featured, true) : and(eq(events.featured, true), ne(events.id, eventId)));
}

/**
 * Every instant the form carries, resolved in the event's own timezone and checked against each
 * other before the database sees them.
 *
 * The CHECK constraints are what actually hold — a seed and a hand-written `UPDATE` reach the
 * same columns — but an organizer deserves a sentence rather than a constraint violation, and
 * the two are independently tested for exactly that reason.
 */
type ResolvedTimes = {
  startsAt: Date;
  endsAt: Date | null;
  raceStartsAt: Date | null;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  /** The programme's rows with their instants, soonest first; empty for none (§117). */
  scheduleItems: ScheduleItem[];
};

/**
 * The two switches as the save leaves them (§533): posted, else the row's — the discipline both
 * follow (`fields.ts`: absent is "this caller is not editing it"). A new event starts announced.
 */
function switchesAfterSave(
  fields: Pick<EventFieldsInput, "dateToBeAnnounced" | "timeToBeAnnounced">,
  current: Pick<EditableEvent, "dateToBeAnnounced" | "timeToBeAnnounced"> | null,
): StartSwitches {
  return {
    dateToBeAnnounced: fields.dateToBeAnnounced ?? current?.dateToBeAnnounced ?? false,
    timeToBeAnnounced: fields.timeToBeAnnounced ?? current?.timeToBeAnnounced ?? false,
  };
}

function resolveTimes(fields: EventFieldsInput, switches: StartSwitches): ResolvedTimes {
  const zone = fields.timezone;

  // Every refusal here names its field (§47, §315): the form links the sentence to the box.
  const required = (value: string, name: string): Date => {
    const parsed = fromWallTimeInput(value, zone);
    if (!parsed) throw new DomainError("VALIDATION_ERROR", `${name}: a date and time are required`, [name]);
    return parsed;
  };

  const optional = (value: string, name: string): Date | null => {
    const parsed = fromWallTimeInput(value, zone);
    if (value.trim() !== "" && !parsed) {
      throw new DomainError("VALIDATION_ERROR", `${name}: not a date and time`, [name]);
    }
    return parsed;
  };

  // The start's date and hour may be left empty while they are to be announced (§545, amending
  // §533): `resolveStart` stores the provisional parts in their place, and refuses an empty box the
  // switches do not excuse, naming it (§47).
  const { startsAt, blank } = resolveStart(fields.startsAtWallTime, switches, zone);
  // A duration wins over an end time when both arrive: it is what the form asks for now. A length
  // needs no hour, so it is kept whatever was left blank — it is the end that has no public reader
  // while the start is held back (§533). An end typed on the clock is compared with the start, so it
  // needs the start's date and hour, like the race's start below.
  // A gun time is a race's (§71): on any other type the field is hidden and its value ignored.
  const raceStartsAt = fields.type === "RACE" ? optional(fields.raceStartsAtWallTime, "raceStartsAt") : null;
  // For a race «Durata» is «Timp limită» (§757): counted from the gun when it has one (`durationBase`).
  const endsAt =
    fields.durationMinutes != null
      ? new Date(durationBase({ type: fields.type, startsAt, raceStartsAt }).getTime() + fields.durationMinutes * 60_000)
      : optional(fields.endsAtWallTime, "endsAt");
  // «Startul cursei» is checked against the event's start, so it waits for the start's own date and
  // hour (§545): typed beside a blank one, it is refused naming its box rather than compared with the
  // provisional value.
  if ((blank.date || blank.time) && raceStartsAt) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "raceStartsAt: the race's start needs the event's own date and hour first",
      ["raceStartsAt"],
    );
  }
  if ((blank.date || blank.time) && fields.durationMinutes == null && endsAt) {
    throw new DomainError("VALIDATION_ERROR", "endsAt: an end needs the event's own date and hour first", ["endsAt"]);
  }
  const registrationOpensAt = optional(fields.registrationOpensAtWallTime, "registrationOpensAt");
  const registrationClosesAt = optional(fields.registrationClosesAtWallTime, "registrationClosesAt");

  /**
   * The programme's rows (§117). A row left blank in every box is the editor's spare line and
   * is dropped — and so is one whose only box is its date, because the editor writes that date
   * itself: every row opens on the event's start date (§405), so a date alone is the default the
   * organizer never touched, not something typed. Anything else must say when, and what in both
   * languages — the page shows the rows in either language, so a label in one is a row missing
   * from the other. The end, when given, is a time on the same day, at or after the start.
   */
  const scheduleItems = fields.scheduleRows
    .map((row, index) => {
      const blank = !row.time && !row.endTime && !row.ro && !row.en && !row.place;
      if (blank) return null;
      const name = `schedule[${index + 1}]`;
      // The field paths name the row as the form posts it, zero-based (`scheduleRows.<i>.<box>`).
      const box = (which: string) => `scheduleRows.${index}.${which}`;
      if (!row.date || !row.time) {
        throw new DomainError("VALIDATION_ERROR", `${name}: a date and time are required`, [box(row.date ? "time" : "date")]);
      }
      const startsAt = required(`${row.date}T${row.time}`, box("time"));
      const endsAt = row.endTime ? required(`${row.date}T${row.endTime}`, box("endTime")) : null;
      if (endsAt && endsAt.getTime() < startsAt.getTime()) {
        throw new DomainError("VALIDATION_ERROR", `${name}: the end cannot be before the start`, [box("endTime")]);
      }
      if (!row.ro || !row.en) {
        throw new DomainError("VALIDATION_ERROR", `${name}: the label is needed in both languages`, [box(row.ro ? "en" : "ro")]);
      }
      return { startsAt: startsAt.toISOString(), endsAt: endsAt ? endsAt.toISOString() : null, label: { ro: row.ro, en: row.en }, place: row.place || null };
    })
    .filter((item): item is ScheduleItem => item !== null)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
    throw new DomainError("VALIDATION_ERROR", "endsAt: the event cannot end before it begins", ["endsAt"]);
  }
  if (raceStartsAt && raceStartsAt.getTime() < startsAt.getTime()) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "raceStartsAt: the race cannot start before the event begins",
      ["raceStartsAt"],
    );
  }
  if (raceStartsAt && endsAt && raceStartsAt.getTime() > endsAt.getTime()) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "raceStartsAt: the race cannot start after the event ends",
      ["raceStartsAt"],
    );
  }
  // «Se deschid în curând» says there is no date yet (§451): a date beside it is two answers to one
  // question, and the organizer is asked which one they mean rather than one being dropped.
  if (fields.registrationOpensSoon === true && registrationOpensAt) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "registrationOpensAt: an opening date and «opens soon» cannot both be set",
      ["registrationOpensAt"],
    );
  }
  // A start still to be announced (§533), date or time, holds registration at «în curând»: an opening date is an
  // answer to a question the event cannot ask yet, refused like §451's rather than dropped.
  if (startHeldBack(fields) && registrationOpensAt) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "registrationOpensAt: registration cannot have an opening date while the event's date is to be announced",
      ["registrationOpensAt"],
    );
  }
  if (
    registrationOpensAt &&
    registrationClosesAt &&
    registrationClosesAt.getTime() < registrationOpensAt.getTime()
  ) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "registrationClosesAt: registration cannot close before it opens",
      ["registrationClosesAt"],
    );
  }

  return { startsAt, endsAt, raceStartsAt, registrationOpensAt, registrationClosesAt, scheduleItems };
}

/**
 * The combinations AGENTS.md §10.1 and §12.3 forbid, refused with a sentence.
 *
 * Each of these is also a CHECK on the table, and neither is redundant: the constraint is the
 * guarantee, this is the message. The one rule that exists only here is the declaration —
 * §12.3 requires an approved declaration on an internal event, and it cannot be a CHECK because
 * "approved" lives in another table.
 */
/**
 * «Data se anunță mai târziu» (§533), what it may not be switched on for:
 *
 * - **a series** — a rule that makes dates, or a date it made: a series is its dates;
 * - **an event anybody registered for** — hiding its date would be a postponement nobody was told
 *   of, with reminders and deadlines still counted from the date they were given. Postponing is
 *   the organizer's own act: a new date and «Anunță participanții», or a cancellation.
 *
 * Checked only when the switch goes on: an event already undated has nobody registered (no door
 * takes anybody while it is), and switching it off is always allowed. The series is asked here,
 * before the save's transaction; the registrations inside it, under the lock
 * (`assertNobodyRegisteredForUndated`).
 */
/**
 * «Doar pentru membrii BVR» (§552) and «Evenimentul principal» do not go together: the listing leads
 * with its featured event (§470), a members' event is on no public list, and marking it would clear
 * the mark from the event that does lead (`clearFeaturedExcept`). Refused on the featured box.
 */
function assertMembersOnlyAllowed(
  fields: Pick<EventFieldsInput, "membersOnly" | "featured">,
  current: Pick<EditableEvent, "membersOnly"> | null,
): void {
  // A save that does not post the switch keeps the stored one (§552), so the stored one is asked.
  const membersOnly = fields.membersOnly ?? current?.membersOnly ?? false;
  if (membersOnly && fields.featured) {
    throw new DomainError("VALIDATION_ERROR", "featured: an event for the members alone cannot lead the public listing", ["featured"]);
  }
}

async function assertDateToBeAnnouncedAllowed<T extends Record<string, unknown>>(
  db: Database<T>,
  fields: EventFieldsInput,
  current: Pick<EditableEvent, "id" | "dateToBeAnnounced" | "timeToBeAnnounced" | "repeatRule" | "repeatOf" | "membersOnly"> | null,
): Promise<void> {
  assertMembersOnlyAllowed(fields, current);
  if (!startHeldBack(fields)) return;
  // The box the refusal names: the date's when it is ticked, else the time's.
  const box = fields.dateToBeAnnounced === true ? "dateToBeAnnounced" : "timeToBeAnnounced";
  // The listing leads with a dated event (§470): one with no date cannot be the one it leads with,
  // and marking it would clear the mark from the event that does (`clearFeaturedExcept`).
  if (fields.featured) {
    throw new DomainError("VALIDATION_ERROR", "featured: an event whose start is to be announced cannot lead the listing", ["featured"]);
  }
  if (current && startHeldBack(current)) return;
  if (current && (current.repeatRule !== null || current.repeatOf !== null)) {
    throw new DomainError("VALIDATION_ERROR", `${box}: a date of a series cannot be announced later`, [box]);
  }
}

/**
 * The second half of `assertDateToBeAnnouncedAllowed`, inside the save's transaction: nobody may be
 * registered when the switch goes on. Counted behind the event row's lock — the one every
 * submission takes before it inserts (`submitRegistration`, which asks the flag again under it) —
 * so a runner pressing «Trimite» as the organizer presses «Salvează» is either counted here or
 * refused there, never registered against a date that has just been withdrawn.
 */
async function assertNobodyRegisteredForUndated<T extends Record<string, unknown>>(
  tx: Database<T>,
  fields: EventFieldsInput,
  current: Pick<EditableEvent, "id" | "dateToBeAnnounced" | "timeToBeAnnounced">,
): Promise<void> {
  if (!startHeldBack(fields) || startHeldBack(current)) return;
  const box = fields.dateToBeAnnounced === true ? "dateToBeAnnounced" : "timeToBeAnnounced";
  await lockEventForCapacity(tx, current.id);
  if ((await countRegistrationsForEvent(tx, current.id)) > 0) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `${box}: people are registered for this date; give the new start and tell them, or cancel the event`,
      [box],
    );
  }
}

/**
 * «Înlocuit de» (§1094): the event a cancelled one names must be another one that exists — refused by the select's name
 * rather than by the foreign key's error. Asked only of a save that names one and keeps the event cancelled.
 */
async function assertReplacement<T extends Record<string, unknown>>(tx: Database<T>, fields: EventFieldsInput, eventId: string): Promise<void> {
  const replacement = fields.replacedByEventId;
  if (fields.eventStatus !== "CANCELLED" || !replacement) return;
  if (replacement === eventId) {
    throw new DomainError("VALIDATION_ERROR", "replacedByEventId: an event cannot stand in for itself", ["replacedByEventId"]);
  }
  const [row] = await tx.select({ id: events.id }).from(events).where(eq(events.id, replacement)).limit(1);
  if (!row) throw new DomainError("VALIDATION_ERROR", "replacedByEventId: choose the event from the list", ["replacedByEventId"]);
}

async function assertCoherentRegistrationBlock<T extends Record<string, unknown>>(
  db: Database<T>,
  fields: EventFieldsInput,
  now: Date,
): Promise<void> {
  // Every refusal names the boxes it is about (§47, §315), so the form can link to them.
  if (fields.registrationMode !== "INTERNAL") {
    // The waiting list's length is the places' kin (§348): nothing queues on an event that takes
    // no registrations here, so a number left in its box is refused with the capacity's sentence.
    const waitlistCapacitySet = fields.waitlistCapacity !== undefined && fields.waitlistCapacity !== null;
    if (fields.capacity !== null || waitlistCapacitySet || fields.declarationDocumentId !== null) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "capacity, a waiting-list length and a declaration belong to an event that takes registrations here; set the mode to INTERNAL or clear them",
        [
          "registrationMode",
          ...(fields.capacity !== null ? ["capacity"] : []),
          ...(waitlistCapacitySet ? ["waitlistCapacity"] : []),
          ...(fields.declarationDocumentId !== null ? ["declarationDocumentId"] : []),
        ],
      );
    }
  } else if (fields.declarationDocumentId === null) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "an event that takes registrations must name the approved declaration a participant signs",
      ["declarationDocumentId"],
    );
  }

  if (fields.participantListVisibility === "NAMES") {
    if (fields.registrationMode !== "INTERNAL") {
      // For NONE there are no participants to list, and for EXTERNAL the people who entered are
      // the other organizer's — the club holds no registrations for them (BR-REQ-039-01).
      throw new DomainError(
        "VALIDATION_ERROR",
        "a start list can only be published for an event that takes registrations here",
        ["participantListVisibility"],
      );
    }

    /**
     * `AGENTS.md` §10.10, `DECISIONS.md` §32, §346: the disclosure MUST NOT be switched on
     * before the approved privacy notice describes it. §32 recorded the rule and left it
     * unenforced because no environment had an approved notice at all yet, so nothing could be
     * blocked — that stopped being true on 2026-09-22, when production approved one. The check
     * asks the same question `legal-documents/service.ts` asks for "in force" — approved,
     * effective by now, never withdrawn — and by key alone, the same way `declarationNone`
     * reads the environment rather than one locale: an event is publishable only with both
     * languages complete (§28), so a notice missing from one language is not a state a public
     * disclosure should be allowed to launch from either.
     */
    if (!(await findCurrentApprovedVersionId(db, "PRIVACY_NOTICE", now))) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "the participant list cannot be published before an approved, effective privacy notice describes the disclosure",
        ["participantListVisibility"],
      );
    }
  }

  if (fields.registrationMode === "EXTERNAL") {
    if (fields.externalRegistrationUrl === null) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "an externally registered event needs the organizer's registration link",
        ["externalRegistrationUrl"],
      );
    }
  } else if (fields.externalRegistrationUrl !== null || fields.externalProvider !== null) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "the external provider and link belong to an event registered elsewhere; set the mode to EXTERNAL or clear them",
      ["registrationMode", ...(fields.externalProvider !== null ? ["externalProvider"] : []), ...(fields.externalRegistrationUrl !== null ? ["externalRegistrationUrl"] : [])],
    );
  }
}

/**
 * The cost type a create stores when it was given none (the field absent): the owner's "by default
 * toate evenimentele sunt gratuite". `eventColumnsFrom` writes it and `createEvent` gates the discount
 * note on it — one value, so the insert and the gate cannot disagree.
 */
const COST_TYPE_ON_CREATE: EventCostType = "FREE";

/** The columns of `events` a form writes, in one place, so create and save cannot drift. */
function eventColumnsFrom(fields: EventFieldsInput, times: ResolvedTimes, options?: { isCreate?: boolean }) {
  return {
    type: fields.type,
    surface: fields.surface,
    // The level on the club's scale of fifteen (§526): the band select and «Nivelul» make one level;
    // the retired `difficulty` column gets a best-effort word, for the release before this one.
    ...storedDifficulty(fields.difficulty ? difficultyLevel(fields.difficulty, fields.difficultyStep) : null),
    eventStatus: fields.eventStatus,
    // «Înlocuit de» (§1094): only a cancelled event names one; any other status clears it, and a caller that did not post
    // the select keeps the stored one while the event stays cancelled. Never a series column: it names one date's stand-in.
    ...(fields.eventStatus !== "CANCELLED"
      ? { replacedByEventId: null }
      : fields.replacedByEventId === undefined
        ? {}
        : { replacedByEventId: fields.replacedByEventId }),
    timezone: fields.timezone,
    startsAt: times.startsAt,
    endsAt: times.endsAt,
    raceStartsAt: times.raceStartsAt,
    scheduleItems: times.scheduleItems.length > 0 ? times.scheduleItems : null,
    mapUrl: fields.mapUrl,
    // «Coordonate» (§416): only a caller that posts the box writes the pair; "" clears both halves.
    ...(fields.coordinates === undefined
      ? {}
      : { latitude: fields.coordinates?.latitude ?? null, longitude: fields.coordinates?.longitude ?? null }),
    routeUrl: fields.routeUrl,
    // «Traseul»'s maps and GPX (§718), by the partners' discipline: a caller that posted neither map
    // field writes no maps, and one that posted no GPX input leaves the file alone.
    ...(fields.routeStrava === undefined && fields.routeGarmin === undefined
      ? {}
      : { routeMaps: routeMapsToStore([fields.routeGarmin ?? null, fields.routeStrava ?? null]) }),
    ...(fields.routeGpx === undefined ? {} : { routeGpx: fields.routeGpx }),
    // «Arată profilul traseului pe pagină» (§802, §805), by the same discipline: a caller that did not post the
    // tick writes nothing, so no save takes the chart off a page by not mentioning it.
    ...(fields.showRouteProfile === undefined ? {} : { showRouteProfile: fields.showRouteProfile }),
    // «Acceptă răspunsuri „Vin!”» (§811), by the same discipline: a caller that did not post the tick writes nothing, so no save
    // takes the answers off a page by not mentioning it. Only an event that asks for no registration keeps it (`hiddenByMode`).
    ...(fields.rsvpEnabled === undefined ? {} : { rsvpEnabled: fields.rsvpEnabled }),
    // «Trimite emailul „Vii?” înainte de această dată» (§823), by the same discipline: a caller that did not post the tick writes nothing.
    ...(fields.rsvpAskEnabled === undefined ? {} : { rsvpAskEnabled: fields.rsvpAskEnabled }),
    // No `video_url` (§481): a film is a figure in the description (§266); the column is unread
    // and leaves the database in BR-V2.11 (§491).
    stravaEventUrl: fields.stravaEventUrl,
    facebookEventUrl: fields.facebookEventUrl,
    // The partners as a list (§168). `co_host_name`/`co_host_url` are not written here any
    // more and not read anywhere: they hold whatever they held until a later contraction
    // drops them, and `readCoHosts` prefers the list whenever the row has one — which is why
    // an editor that removed every partner must write `[]` rather than null.
    //
    // A caller that said nothing about the partners writes no column at all (§169): `[]`
    // would be indistinguishable from "remove them", and on a row saved before the list
    // existed that would erase the partner its two old columns still hold.
    ...(fields.coHosts === undefined ? {} : { coHosts: fields.coHosts }),
    // "Linkuri și fișiere" (§332), by the same discipline: a caller that said nothing writes
    // nothing. An empty list is written as null, not `[]` — unlike the partners there is no
    // older column for `[]` to shadow, and one value for "none" means a series edit never
    // reports a change between a row that never had links and one whose links were removed.
    ...(fields.links === undefined ? {} : { links: fields.links.length > 0 ? fields.links : null }),
    // Whatever was typed is written even while the place is to be announced (§328): it is kept
    // for staff and shown the moment the switch goes off, and no public reader is handed it.
    locationName: fields.locationName,
    locationAddress: fields.locationAddress,
    locationToBeAnnounced: fields.locationToBeAnnounced,
    // §398 — the owner: "by default toate evenimentele sunt gratuite". A create that posts no
    // cost type at all (the field absent — `costType` is optional, like `costAmount`/`costUrl`
    // above) stores `FREE`, the same default the form's own select preselects
    // (`initialCostTypeOf`); an edit that posts none leaves the stored value alone, exactly the
    // discipline `costAmount`/`costUrl` already follow. This is the only place either can
    // default it, since `eventColumnsFrom` is what create and save both write through — and a
    // caller that posts an explicit value, including `null` for "not stated", always writes it.
    ...(fields.costType === undefined ? (options?.isCreate ? { costType: COST_TYPE_ON_CREATE } : {}) : { costType: fields.costType }),
    // Absent means this caller is not editing the cost fields (§343), the discipline `links`
    // and `bibDesign` follow — the editor always posts both, so a save from it writes whatever
    // is in the boxes even while the chosen kind does not need one of them.
    ...(fields.costAmount === undefined ? {} : { costAmount: fields.costAmount }),
    ...(fields.costUrl === undefined ? {} : { costUrl: fields.costUrl }),
    distanceMeters: fields.distanceMeters,
    // «Aproximativ» (§598) means nothing without a distance: a tick beside an empty box is saved false, quietly.
    distanceEstimated: estimatedDistance(fields.distanceMeters, fields.distanceEstimated === true),
    elevationGainMeters: fields.elevationGainMeters,
    // «Estimativ» (§585) means nothing without a number: a tick beside an empty box is saved false, quietly.
    elevationGainEstimated: estimatedElevation(fields.elevationGainMeters, fields.elevationGainEstimated === true),
    nightOverride: fields.nightOverride,
    // «Vremea» (§666), by the partners' discipline: a caller that did not post the choice writes
    // nothing, so no save changes whose weather the page shows by not mentioning it; a create that
    // posts none stores the column's default, the forecast.
    ...(fields.weatherMode === undefined ? {} : { weatherMode: fields.weatherMode }),
    // Only a group run on asphalt or trail has a self-declaration to offer (§393): anything else
    // is written as not offering one, whatever a hidden or stale box posted — as §111 normalizes a
    // turn-up type's registration block.
    offersGroupRunDeclaration: fields.offersGroupRunDeclaration === true && groupRunDeclarationKeyFor(fields) !== null,
    featured: fields.featured,
    isSpecial: fields.isSpecial,
    // «Copertă» (§709), by the partners' discipline: a caller that did not post the picture's box
    // writes nothing, so no save takes a cover off by not mentioning it; an empty box clears both.
    ...(postedCover(fields) ?? {}),
    // «Doar pentru membrii BVR» (§552), by the partners' discipline: a caller that said nothing
    // writes nothing. Turned on, it withdraws the event from every public read at once and cancels
    // nothing; turned off, the save's cache expiry puts it everywhere at once (§333).
    ...(fields.membersOnly === undefined ? {} : { membersOnly: fields.membersOnly }),
    registrationMode: fields.registrationMode,
    capacity: fields.capacity,
    /*
      «Locuri păstrate pentru club» (§914): 0 on an uncapped event, whatever was posted — K means nothing there. Otherwise
      by the partners' discipline: a caller that did not post the box writes nothing, and an empty box is 0.
    */
    ...(fields.capacity === null ? { placesKeptForClub: 0 } : fields.placesKeptForClub === undefined ? {} : { placesKeptForClub: fields.placesKeptForClub ?? 0 }),
    // The waiting list's length (§348), by the partners' discipline: a caller that said nothing
    // about it — a fixture, a caller from before it existed — writes nothing, so no save lifts a
    // limit the organizer set just by not mentioning it. The editor and the create form post it.
    ...(fields.waitlistCapacity === undefined ? {} : { waitlistCapacity: fields.waitlistCapacity }),
    // «Kit de participare» → «Tricou» (§554), by the same discipline: a caller that did not post the
    // card writes nothing, so no save takes the shirt off an event by not mentioning it.
    ...(fields.kitShirt === undefined ? {} : { kitShirt: fields.kitShirt }),
    // «Avem tombolă» (§949), by the same discipline: a caller that did not post the box writes nothing.
    ...(fields.hasRaffle === undefined ? {} : { hasRaffle: fields.hasRaffle }),
    // The raffle's settings (§984), by the same discipline: a caller that did not post a box writes nothing for it.
    ...(fields.raffleRunners === undefined ? {} : { raffleRunners: fields.raffleRunners }),
    ...(fields.raffleElites === undefined ? {} : { raffleElites: fields.raffleElites }),
    ...(fields.raffleVolunteers === undefined ? {} : { raffleVolunteers: fields.raffleVolunteers }),
    ...(fields.raffleSignUp === undefined ? {} : { raffleSignUp: fields.raffleSignUp }),
    ...(fields.raffleSignUpOpen === undefined ? {} : { raffleSignUpOpen: fields.raffleSignUpOpen }),
    // «Locurile din lista de așteptare se alocă automat» (§615), by the same discipline: a caller that
    // did not post the select writes nothing, so no save changes who hands out the places by omission.
    ...(fields.waitlistAutoOffer === undefined ? {} : { waitlistAutoOffer: fields.waitlistAutoOffer }),
    // «Locurile libere le dau doar eu», «Înscrieri publice deschise» and «Anunță-mă când rămân N locuri» (§906), by the
    // same discipline: a caller that did not post them writes nothing, so no save opens a door or stops an alert by omission.
    ...(fields.freePlacesByOfferOnly === undefined ? {} : { freePlacesByOfferOnly: fields.freePlacesByOfferOnly }),
    ...(fields.publicRegistrationOpen === undefined ? {} : { publicRegistrationOpen: fields.publicRegistrationOpen }),
    ...(fields.placesAlertAt === undefined ? {} : { placesAlertAt: fields.placesAlertAt }),
    // «Eliberează singur locurile nesemnate la termen» (§914), by the same discipline: never switched by omission.
    ...(fields.releaseUnsignedAtDeadline === undefined ? {} : { releaseUnsignedAtDeadline: fields.releaseUnsignedAtDeadline }),
    // «Informații medicale» (§557), by the same discipline: a caller that did not post the card
    // writes nothing, so no save switches the health note on or off by not mentioning it.
    ...(fields.askHealthNote === undefined ? {} : { askHealthNote: fields.askHealthNote }),
    // The race's band (§173): where its numbers start and what colour they print. Both were
    // parsed and validated by `fields.ts` from the day they were added and then dropped here,
    // so the editor's two controls posted into nothing — caught by review (§177).
    bibStartNumber: fields.bibStartNumber,
    bibColour: fields.bibColour,
    /*
      The rest of the bib's design (§249), and the same discipline the partners' list above
      follows: a caller that said nothing writes no column at all.

      A checkbox that is off posts nothing, so a form without the design panel — the create
      form, an older caller, a test fixture — would otherwise read as "every switch off" and
      silently redesign a bib nobody had touched.
    */
    ...(fields.bibDesign === undefined ? {} : { bibDesign: fields.bibDesign }),
    // The volunteer badges' look (§764), by the same discipline: only an event file's import posts it.
    ...(fields.badgeDesign === undefined ? {} : { badgeDesign: fields.badgeDesign }),
    confirmationOpensDaysBefore: fields.confirmationOpensDaysBefore,
    confirmationDeadlineDaysBefore: fields.confirmationDeadlineDaysBefore,
    // Who may enter, counted on the event's day at every door (§329).
    minAge: fields.minAge,
    // The event's own reminder lead (§377), by the partners' discipline: a caller that did not post
    // the select writes nothing, so a save that never mentioned it keeps what the organizer chose.
    ...(fields.reminderHoursBefore === undefined ? {} : { reminderHoursBefore: fields.reminderHoursBefore }),
    registrationOpensAt: times.registrationOpensAt,
    // «Se deschid în curând» (§451), by the partners' discipline: a caller that did not post the
    // switch writes nothing, so no script opens a registration the organizer holds shut by not
    // mentioning it. The editor and the create form always post it.
    ...(fields.registrationOpensSoon === undefined ? {} : { registrationOpensSoon: fields.registrationOpensSoon }),
    // «Data se anunță mai târziu» (§533), by the same discipline. While it is on, an internal
    // registration is held at «se deschid în curând» (§451) whatever the box said — so announcing the
    // date later opens nothing by itself: the organizer unticks «în curând» when they mean it.
    ...(fields.dateToBeAnnounced === undefined ? {} : { dateToBeAnnounced: fields.dateToBeAnnounced }),
    // «Ora se anunță mai târziu» (§533): the same, for the time alone.
    ...(fields.timeToBeAnnounced === undefined ? {} : { timeToBeAnnounced: fields.timeToBeAnnounced }),
    ...(startHeldBack(fields) && fields.registrationMode === "INTERNAL" ? { registrationOpensSoon: true } : {}),
    registrationClosesAt: times.registrationClosesAt,
    declarationDocumentId: fields.declarationDocumentId,
    participantListVisibility: fields.participantListVisibility,
    ...waitlistPublicColumn(fields),
    // «Arată public câți așteaptă» (§634), by the partners' discipline: a caller that did not post the
    // box writes nothing, so no save hides or shows the waiting list's count by not mentioning it.
    ...(fields.waitlistCountPublic === undefined ? {} : { waitlistCountPublic: fields.waitlistCountPublic }),
    // «Lista ascunsă» (§647), each by the partners' discipline: a caller that did not post the group
    // writes nothing, so no save switches the hidden list, its series, its count tick or «Arată public
    // numărătoarea» (its own marker, on every event) by omission.
    ...(fields.hiddenListEnabled === undefined ? {} : { hiddenListEnabled: fields.hiddenListEnabled }),
    ...(fields.hiddenListBibStart === undefined ? {} : { hiddenListBibStart: fields.hiddenListBibStart }),
    ...(fields.participantCountPublic === undefined ? {} : { participantCountPublic: fields.participantCountPublic }),
    ...(fields.hiddenListCounted === undefined ? {} : { hiddenListCounted: fields.hiddenListCounted }),
    ...(fields.hiddenListPublic === undefined ? {} : { hiddenListPublic: fields.hiddenListPublic }),
    ...(fields.publicListClub === undefined ? {} : { publicListClub: fields.publicListClub }),
    externalProvider: fields.externalProvider,
    externalRegistrationUrl: fields.externalRegistrationUrl,
  };
}

/**
 * «Lista de așteptare e publică» (§628), as stored: never a truth the list cannot act on. The switch
 * means something only beside a published list on an event that takes registrations here
 * (`participantListVisibility = NAMES`, mode INTERNAL — the refusal in `assertCoherentRegistrationBlock`
 * names the same pair), so anything else stores false, whatever was posted: a list switched off and
 * on again later never finds the waiting list already published. Beside a published list, by the
 * partners' discipline: a caller that did not post the box writes nothing, so no save publishes or
 * hides the waiting list by not mentioning it. The editor always posts it.
 */
export function waitlistPublicColumn(
  fields: Pick<EventFieldsInput, "participantListVisibility" | "registrationMode" | "waitlistPublic">,
): { waitlistPublic?: boolean } {
  if (fields.participantListVisibility !== "NAMES" || fields.registrationMode !== "INTERNAL") return { waitlistPublic: false };
  return fields.waitlistPublic === undefined ? {} : { waitlistPublic: fields.waitlistPublic };
}

/**
 * A group run takes no registrations (`DECISIONS.md` §111): whatever the form posted for the
 * block it does not show — the fields stay in the document, hidden, so a run that was once a
 * race still posts INTERNAL — the row is written as an event one simply turns up to. The same
 * shape as the gun time on anything but a race (§71): ignored, not refused, because the
 * organizer cannot see the field a refusal would name.
 */
function normalizeForType<T extends EventFieldsInput>(fields: T): T {
  if (takesRegistrations(fields.type)) return fields;
  return keepUnsentWaitlist(fields, { ...fields, ...TURN_UP_FIELDS });
}

/**
 * The waiting list's length is written only by a caller that sent it (§350, the waiting-list
 * cap): a hidden block stores null in its place when the form posted the box, and nothing at all
 * when it did not — so a save that never mentioned the limit never lifts it.
 */
function keepUnsentWaitlist<T extends EventFieldsInput>(fields: T, normalized: T): T {
  return fields.waitlistCapacity === undefined ? { ...normalized, waitlistCapacity: undefined } : normalized;
}

/** What a turn-up type is written with, whatever the hidden block posted (§111). */
const TURN_UP_FIELDS = {
  // No programme rows on a turn-up type either (§111, §117).
  scheduleRows: [],
  registrationMode: "NONE",
  capacity: null,
  // Nothing kept on an event with no places (§914): stored 0 with the capacity's null.
  placesKeptForClub: null,
  // A turn-up event queues nobody (§350, the waiting-list cap).
  waitlistCapacity: null,
  declarationDocumentId: null,
  registrationOpensAtWallTime: "",
  registrationOpensSoon: false,
  registrationClosesAtWallTime: "",
  participantListVisibility: "HIDDEN",
  externalProvider: null,
  externalRegistrationUrl: null,
} as const;

/**
 * What the chosen registration mode hides is ignored, not refused (§350, extending §111's shape
 * to the mode): the editor's «Participare, înscrieri și regulament» box shows only the fields of the chosen
 * mode (`OnlyForMode`) and keeps the others in the document, hidden, so switching back finds what
 * was typed. A capacity left behind a switch to "Fără înscrieri" is a box the organizer can no
 * longer see — refusing the save over it would name a field that is not on the screen.
 *
 * So: not here → no capacity, no waiting-list length, no declaration, no public list; not
 * elsewhere → no organizer's name or link. The window, the confirmation days, the minimum age and
 * the bib band are kept whatever the mode, so a switch back restores them.
 * `assertCoherentRegistrationBlock` stays as the guarantee for anything that reaches the service
 * another way.
 */
export function normalizeForMode<T extends EventFieldsInput>(fields: T): T {
  return keepUnsentWaitlist(fields, { ...fields, ...hiddenByMode(fields.registrationMode) });
}

/** What "Pe site" alone shows, and what "La organizator" alone shows — as the values stored in their place. */
const INTERNAL_ONLY_FIELDS = {
  capacity: null,
  // «Locuri păstrate pentru club» (§914) goes with the capacity it is part of.
  placesKeptForClub: null,
  waitlistCapacity: null,
  declarationDocumentId: null,
  participantListVisibility: "HIDDEN",
  // «Se deschid în curând» (§451) holds the site's own door shut; there is no such door elsewhere.
  registrationOpensSoon: false,
} as const;
const EXTERNAL_ONLY_FIELDS = { externalProvider: null, externalRegistrationUrl: null } as const;
const NO_RSVP_FIELDS = { rsvpEnabled: false } as const;

function hiddenByMode(mode: "NONE" | "INTERNAL" | "EXTERNAL") {
  return {
    ...(mode === "INTERNAL" ? {} : INTERNAL_ONLY_FIELDS),
    ...(mode === "EXTERNAL" ? {} : EXTERNAL_ONLY_FIELDS),
    // «Vin!» (§811) belongs to an event that asks for no registration: with a registration of either kind the tick is not shown, and is written off.
    ...(mode === "NONE" ? {} : NO_RSVP_FIELDS),
  };
}

/**
 * The same two rules on the form **as posted**, before the schema reads it (§350, found by
 * review). Applied only after parsing, "ignored, not refused" held for what was left blank and not
 * for what was left wrong: a link typed as `www.club.ro` under "La organizator" and then hidden by
 * a switch to "Pe site" still reached `httpsUrl`, and the refusal named a box that was not on the
 * screen — the exact case the rules exist for. So a box the chosen type or mode hides is replaced
 * by the value it would be stored as before anything checks it; what it held is never read.
 *
 * Only keys the caller sent are replaced, so a strict schema is never handed one it did not ask
 * for, and an unknown type or mode is left alone for the schema to name. What both modes keep —
 * the window's two days, the minimum age, the bib band — is checked as typed, because it is
 * stored as typed; a refusal over one of those is brought on screen by the form (`OnlyForMode`).
 */
export function ignoreHiddenFields(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return raw;
  const posted = raw as Record<string, unknown>;
  const turnUp = (EVENT_TYPES as readonly unknown[]).includes(posted.type) && !takesRegistrations(posted.type as EventType);
  const mode = posted.registrationMode;
  const hidden: Record<string, unknown> = turnUp
    ? TURN_UP_FIELDS
    : mode === "NONE" || mode === "INTERNAL" || mode === "EXTERNAL"
      ? hiddenByMode(mode)
      : {};
  const replaced = { ...posted };
  /*
    «Lista de așteptare» (§633): the answer in words decides the length, and the number box shows
    only under «Limitată», so what it holds under the other two is never read — the same rule as a
    box the mode hides. «Limitată» with an empty box or a 0 is the limit taken away: unlimited, never
    "no list". An answer that is none of the three is left for the schema to refuse by name. Before
    the mode's rule below, which still stores no length on an event that takes no registrations here.
  */
  if (isWaitlistChoice(posted.waitlistMode)) replaced.waitlistCapacity = waitlistLengthPosted(posted.waitlistMode, posted.waitlistCapacity);
  for (const [key, value] of Object.entries(hidden)) if (key in replaced) replaced[key] = value;
  /*
    The place behind "Locația se anunță mai târziu" (§328; §350, the editor's boxes, found by
    re-review): hidden with the switch on, and kept — a venue and a map link typed before the
    switch went on are saved as typed, never published. But a map link that is not one cannot be
    stored, and refusing the save over it names a box the switch hides: it is written as no link,
    exactly as a blank box would be. Switched off, the box is on screen and checked as typed.
  */
  if (posted.locationToBeAnnounced === true && "mapUrl" in replaced && !eventFieldsSchema.shape.mapUrl.safeParse(replaced.mapUrl).success) {
    replaced.mapUrl = "";
  }
  // «Coordonate» (§416) hide with the map link, and are written as none by the same rule.
  if (
    posted.locationToBeAnnounced === true &&
    "coordinates" in replaced &&
    replaced.coordinates !== undefined &&
    !eventFieldsSchema.shape.coordinates.safeParse(replaced.coordinates).success
  ) {
    replaced.coordinates = "";
  }
  return replaced;
}

function parseOrThrow<Out>(schema: z.ZodType<Out>, value: unknown): Out {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new DomainError(
      "VALIDATION_ERROR",
      parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "),
      // The paths, so the form can name the boxes (§47, §315) — names, never values.
      [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")).filter((path) => path !== ""))],
    );
  }
  return parsed.data;
}

/**
 * A part's refusal, naming its boxes the way the one form that carries it posts them (§315).
 *
 * `translationFieldsSchema` speaks for one language, so its paths are bare (`title`); the editor
 * carries both languages in one form, as `translations.<locale>.title`. Without the language the
 * summary could not say which tab to open, and `form-names.ts` would read a bare `title` as an
 * event column. The same for the repeat rule on the create form: `repeatEvent` names `until`, and
 * the form posts `repeat.until`. Only the field names change — the code and the message are the
 * refusal's own.
 */
async function namedUnder<R>(prefix: string, save: () => Promise<R>): Promise<R> {
  try {
    return await save();
  } catch (error) {
    if (isDomainError(error) && error.fields.length > 0) {
      throw new DomainError(error.code, error.message, error.fields.map((field) => `${prefix}.${field}`));
    }
    throw error;
  }
}

// --- The place's name in each language (§362) -----------------------------------------------

/**
 * Each language's text for the place as one save of the event's fields leaves it — the name (§362) or
 * the short place (migration `0181`); a language absent here is not being edited.
 */
type PlaceNames = Partial<Record<Locale, string | null>>;

/** One box per language, read off the event's fields: the languages the caller posted, as posted. */
function languageTextsFrom<F extends PlaceNameField | PlaceShortField>(fields: Partial<Pick<EventFieldsInput, F>>, field: Record<Locale, F>): PlaceNames {
  const texts: PlaceNames = {};
  for (const locale of routing.locales) {
    const text = fields[field[locale]];
    if (text !== undefined) texts[locale] = text;
  }
  return texts;
}

/**
 * The Locul box's names, by language (§362; the owner: "There is some redundance on this meeting
 * spot location"). The place is asked once per language, and the Romanian box is also the event's
 * own meeting point, so it is always part of the event's fields; the English one only when the
 * caller posted it — absent, the English row keeps what it holds (an older caller, a fixture).
 */
const placeNamesFrom = (fields: Pick<EventFieldsInput, PlaceNameField>): PlaceNames => languageTextsFrom(fields, PLACE_NAME_FIELD);

/**
 * «Locul, pe scurt» by language (migration `0181`), the two boxes under the names: a word or two for
 * the month's picture (§855). Both or neither (`fields.ts#shortPlaceRule`); absent is "not editing it".
 */
const placeShortsFrom = (fields: Pick<EventFieldsInput, PlaceShortField>): PlaceNames => languageTextsFrom(fields, PLACE_SHORT_FIELD);

/**
 * The names — and the short places — written to each language's row, inside the event save's
 * transaction (§362).
 *
 * Not a translation save, and deliberately so: the place is the event's — the Organizer's, who
 * sets the place and may not write the words (§207) — so this runs under the event row's version
 * guard, which the save has just checked and bumped, and the rows' own versions do not move. A
 * text save cannot write the column any more (`translationFieldsSchema` has no `locationName`),
 * so there is no second writer to race with, and a Redactor's save in the same minute, carrying
 * the row versions it was rendered with, is not refused over a place it never touched.
 */
async function writePlaceNames<T extends Record<string, unknown>>(tx: Transaction<T>, eventId: string, names: PlaceNames, shorts: PlaceNames = {}): Promise<void> {
  for (const locale of routing.locales) {
    const name = names[locale];
    const short = shorts[locale];
    if (name === undefined && short === undefined) continue;
    await tx
      .update(eventTranslations)
      .set({ ...(name === undefined ? {} : { locationName: name }), ...(short === undefined ? {} : { locationShort: short }) })
      .where(and(eq(eventTranslations.eventId, eventId), eq(eventTranslations.locale, locale)));
  }
}

/**
 * Clears `discountNote` on both languages' rows when the event's saved fields no longer allow
 * one (`DECISIONS.md` §394) — inside the event save's transaction, like `writePlaceNames` above,
 * because the settings save an Organizer without text rights makes never touches a translation
 * row through `applyTranslationSave`. Without this, switching the mode away from `EXTERNAL` +
 * `PAID` on the settings panel alone would leave a stale note nobody with text rights posted
 * again and nobody can read on the page any more.
 *
 * Handed the event row as the save left it, never the parsed fields: a save that omits `costType`
 * is not editing the cost, and the stored value `eventColumnsFrom` left untouched is what decides.
 */
async function clearDiscountNoteIfNotAllowed<T extends Record<string, unknown>>(
  tx: Transaction<T>,
  eventId: string,
  fields: { registrationMode: EditableEvent["registrationMode"]; costType: EditableEvent["costType"] },
): Promise<boolean> {
  if (costPaidToExternalOrganizer(fields)) return false;
  await tx.update(eventTranslations).set({ discountNote: null }).where(eq(eventTranslations.eventId, eventId));
  return true;
}

/** The rows as `writePlaceNames` left them, without reading them again. */
function withPlaceNames(rows: readonly EditableTranslation[], names: PlaceNames, shorts: PlaceNames = {}): EditableTranslation[] {
  return rows.map((row) => {
    const name = names[row.locale];
    const short = shorts[row.locale];
    return { ...row, ...(name === undefined ? {} : { locationName: name }), ...(short === undefined ? {} : { locationShort: short }) };
  });
}

/** The languages whose short place differs between two readings of a date's rows (migration `0181`): what a series save carries. */
function shortPlaceMoved(before: readonly EditableTranslation[], after: readonly EditableTranslation[]): Locale[] {
  const shortIn = (rows: readonly EditableTranslation[], locale: Locale) => rows.find((row) => row.locale === locale)?.locationShort ?? null;
  return routing.locales.filter((locale) => shortIn(before, locale) !== shortIn(after, locale));
}

/** The place each language's page shows (§362), the street address folded in: what a series edit compares. */
function placesShown(event: EditableEvent, rows: readonly EditableTranslation[]): Record<Locale, string> {
  return Object.fromEntries(
    routing.locales.map((locale) => [locale, placeShown(event, rows.find((row) => row.locale === locale)?.locationName)]),
  ) as Record<Locale, string>;
}

/**
 * The names one save writes, an older event's English following its Romanian (§362, found by
 * review; `place.ts#englishNameAfterSave`). Without it, an older event whose organizer moved only
 * the Romanian box stored the old place as its English name — and a series save carried the new
 * Romanian to every other date, whose English pages follow it, while this date's English page
 * kept the old meeting point. `rows` are this date's languages as loaded, before the save.
 */
function namesAfterSave(before: EditableEvent, rows: readonly EditableTranslation[], names: PlaceNames): PlaceNames {
  if (names.ro === undefined || names.en === undefined) return names;
  const own = (locale: Locale) => rows.find((row) => row.locale === locale)?.locationName;
  return { ...names, en: englishNameAfterSave(before, { ro: own("ro"), en: own("en") }, { ro: names.ro, en: names.en }) };
}

// --- Translations ---------------------------------------------------------------------------

function assertMayEdit(actor: Actor, event: EditableEvent, translation: EditableTranslation): void {
  if (
    !canEditTranslation(
      actor.role,
      { editorialStatus: event.editorialStatus, authorStaffUserId: translation.authorStaffUserId },
      actor.id,
    )
  ) {
    throw new DomainError(
      "FORBIDDEN",
      `role ${actor.role} may not edit the text of a ${event.editorialStatus} event`,
    );
  }
}

export type SaveTranslationInput = {
  actor: Actor;
  translationId: string;
  expectedVersion: number;
  fields: unknown;
  /**
   * BR-REQ-051-01 criterion 4. The form warns before a save that changes what the public can
   * read right now, and the server refuses the save unless the warning was answered — a
   * warning nothing checks is decoration.
   */
  acknowledgeLiveEdit?: boolean;
  now?: Date;
  /** Only for tests: a `fetch` stand-in for the YouTube poster fetches, never a live default. */
  fetchImpl?: typeof fetch;
};

/**
 * One translation's checks and its guarded write, against whatever database handle the caller
 * holds — a transaction, when the whole-event save is running.
 *
 * Extracted so the single-translation entry point and the one-form save cannot drift: the slug
 * rule, the live-edit acknowledgement and the authorship rule are written once and both paths
 * run them.
 */
async function applyTranslationSave<T extends Record<string, unknown>>(
  db: Database<T>,
  input: {
    actor: Actor;
    event: EditableEvent;
    current: EditableTranslation;
    expectedVersion: number;
    fields: unknown;
    acknowledgeLiveEdit?: boolean;
    /** The type the event has after this save — the form's, when the settings are saved too. */
    eventType: EditableEvent["type"];
    /**
     * Whether `discountNote` may be written after this save (`DECISIONS.md` §394) — the mode and
     * cost type the event has after it, the same discipline `eventType` follows above.
     */
    registrationMode: EditableEvent["registrationMode"];
    costType: EditableEvent["costType"];
    now: Date;
  },
): Promise<EditableTranslation> {
  assertMayEdit(input.actor, input.event, input.current);

  if (isLiveContent(input.event.editorialStatus) && input.acknowledgeLiveEdit !== true) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "this event is published; confirm the warning before saving live content",
    );
  }

  // No poster fetch here, ever (`DECISIONS.md` §403): this runs inside the whole-event save's
  // transaction, behind `lockEventForCapacity`. Every caller attaches the posters to what it
  // posts first, with `attachPostersToPostedTexts`, before any transaction opens; a film whose
  // fetch failed there stays without a poster until the next save.
  const fields = parseOrThrow(translationFieldsSchema, input.fields);

  /**
   * AGENTS.md §11.5: a slug is editable before first publication and stable afterwards.
   *
   * Keyed on the event's `published_at`, which is set once and never cleared, rather than on
   * the current status — unpublishing must not hand back an editable slug for a URL people have
   * already followed and search engines have already indexed. §11.5 allows an Administrator an
   * exceptional change with a redirect plan; there are no redirects yet, so there is no
   * exception yet either.
   */
  if (input.event.publishedAt !== null && fields.slug !== input.current.slug) {
    throw new DomainError(
      "FORBIDDEN",
      "the slug of a published translation cannot be changed; it is a public URL",
    );
  }

  return updateTranslationWithVersionGuard(
    db,
    input.current.id,
    input.expectedVersion,
    {
      ...translationColumnsFrom(fields, input.eventType, costPaidToExternalOrganizer(input)),
      // A row nobody has claimed becomes the saver's — the seeded rows have no author, and
      // "their own drafts" needs one for the rule to mean anything. An existing author is
      // never overwritten: an Editor fixing a typo does not take the piece.
      authorStaffUserId: input.current.authorStaffUserId ?? input.actor.id,
    },
    input.now,
  );
}

/**
 * The summary's own words, as the plain `excerpt`: Google's description and a share's. A picture in the summary (§73) adds nothing to
 * them — its description is for whoever cannot see it, and it used to end the sentence Google showed (§1144). A summary that is a
 * picture alone is still told by the picture's words, so the publish check reads it as before.
 */
function excerptWords(doc: RichTextDoc): string | null {
  const flat = (part: RichTextDoc) => richTextToPlainText(part).replace(/\s+/g, " ").trim().slice(0, 500);
  return flat({ ...doc, content: doc.content?.filter((block) => block.type !== "image") }) || flat(doc) || null;
}

/**
 * The columns of `event_translations` one language's fields write, in one place, so the create
 * and the save cannot drift — `eventColumnsFrom`'s sibling for the words. The create form
 * renders the editor's own language panel now, so what it posts is what a save posts, and
 * "the excerpt is the summary's words" has to be true from the first insert rather than from
 * the first save.
 *
 * The rich excerpt, when the editor posted one, and its words as the plain `excerpt` — the
 * listing card, the meta description and the publish check all read the plain column
 * (`DECISIONS.md` §73). An editor that posted nothing leaves the plain text as typed. A field
 * the caller did not post at all is `undefined` here, which a save leaves as it is and an
 * insert leaves at the column's default.
 */
export function translationColumnsFrom(fields: TranslationFields, eventType: EditableEvent["type"], discountAllowed: boolean) {
  const { body, rules, schedule, routeDescription, excerptBody, ...columns } = fields;
  const excerptJson = hasRichTextContent(excerptBody) ? excerptBody : null;
  return {
    ...columns,
    excerpt: excerptJson ? excerptWords(excerptJson) : columns.excerpt,
    excerptJson,
    bodyJson: body,
    rulesJson: hasRichTextContent(rules) ? rules : null,
    // A group run has no programme (§111): the editor hides the field, and this is what
    // holds when the type changed in the same save or the hidden field still posted text.
    scheduleJson: hasProgramme(eventType) && hasRichTextContent(schedule) ? schedule : null,
    // The route / training description (§387): on every type — a group run has a route too.
    routeDescriptionJson: hasRichTextContent(routeDescription) ? routeDescription : null,
    // The club's discount on an external event's own fee (`DECISIONS.md` §394): kept only while
    // `EXTERNAL` + `PAID` still needs it, whatever a stale or hidden box still posted for it.
    ...(discountAllowed ? {} : { discountNote: null }),
  };
}

/** The five rich-text boxes of one language — every one of them may carry a film. */
const RICH_TEXT_BOXES = ["body", "rules", "schedule", "routeDescription", "excerptBody"] as const;

type PosterOptions = { now?: Date; fetchImpl?: typeof fetch };

/**
 * Every film in one language's posted boxes gets the club's own poster (`DECISIONS.md` §403),
 * before any transaction opens: `attachYoutubePosters` may make up to three sequential requests
 * to `i.ytimg.com` per film, a `sharp` encode and an R2 put, and none of that belongs behind
 * `lockEventForCapacity`, the lock every registration waits on.
 *
 * Works on the posted shape — each box a JSON string, as the editor sends it and
 * `translationFieldsSchema` reads it — so the one real validation still runs, unchanged, in
 * `applyTranslationSave`. A box that is not a valid document is left exactly as posted, for that
 * validation to refuse; a box with no film to attach is left byte for byte. Best effort: a film
 * whose fetch fails keeps `poster: null` and the page shows the text facade — never a refusal.
 */
async function attachPostersToPostedTexts<T extends Record<string, unknown>>(
  db: Database<T>,
  posted: unknown,
  options: PosterOptions,
): Promise<unknown> {
  if (!posted || typeof posted !== "object" || Array.isArray(posted)) return posted;
  const boxes = posted as Record<string, unknown>;
  const withPosters = { ...boxes };
  for (const key of RICH_TEXT_BOXES) {
    const raw = boxes[key];
    if (typeof raw !== "string" || raw.trim() === "") continue;
    let doc: RichTextDoc;
    try {
      doc = parseRichText(JSON.parse(raw));
    } catch {
      continue;
    }
    const attached = await attachYoutubePosters(db, doc, options);
    if (attached !== doc) withPosters[key] = JSON.stringify(attached);
  }
  return withPosters;
}

/** The same for a language already parsed — the create form's, where `newEventSchema` ran first. */
async function attachPostersToParsedTexts<T extends Record<string, unknown>>(
  db: Database<T>,
  fields: TranslationFields,
  options: PosterOptions,
): Promise<TranslationFields> {
  const withPosters = { ...fields };
  for (const key of RICH_TEXT_BOXES) {
    withPosters[key] = await attachYoutubePosters(db, fields[key], options);
  }
  return withPosters;
}

/** The optional texts of one language, as the row will hold them — the columns, not the posted boxes. */
type OptionalTextColumns = {
  bodyJson?: unknown;
  rulesJson?: unknown;
  scheduleJson?: unknown;
  routeDescriptionJson?: unknown;
  checklist?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  discountNote?: string | null;
  weatherNote?: string | null;
  pausedNote?: string | null;
};

/**
 * Whether each optional text of one language says something, keyed by the name its box posts.
 * A rich text is read by the rule the editor's "· incomplet" marks use (`isBlankValue`, §350), so
 * a tab the page marks unfinished and a text the save refuses are always the same text.
 */
function writtenOptionalTexts(row: OptionalTextColumns, weatherMode: WeatherMode) {
  const writtenDoc = (doc: unknown) => doc !== null && doc !== undefined && !isBlankValue(JSON.stringify(doc));
  return {
    body: writtenDoc(row.bodyJson),
    rules: writtenDoc(row.rulesJson),
    schedule: writtenDoc(row.scheduleJson),
    routeDescription: writtenDoc(row.routeDescriptionJson),
    checklist: isWrittenText(row.checklist),
    seoTitle: isWrittenText(row.seoTitle),
    seoDescription: isWrittenText(row.seoDescription),
    // Nulled by `translationColumnsFrom` outside `EXTERNAL` + `PAID`, so this can never fire
    // there — the same "a hidden box never blocks the save" rule the others follow.
    discountNote: isWrittenText(row.discountNote),
    // The club's own weather text (§666) is kept whatever «Vremea» says, but asked in both languages
    // only while the choice saved is «Text scris de club»: under the forecast or «Fără vreme» its box
    // is hidden and the text shows nowhere, and a hidden box never blocks the save (§350). The save
    // that switches back to the club's text is the one that asks for both languages.
    weatherNote: weatherMode === "custom" && isWrittenText(row.weatherNote),
    // «Mesaj cât înscrierile pe site sunt oprite» (§948): its strip stands beside the tick whatever the tick says,
    // so it is asked in both languages whenever one is written — a visitor never reads the other language's (§28).
    pausedNote: isWrittenText(row.pausedNote),
  };
}

/**
 * Both languages or neither, for the event's optional texts (§352; the owner: "I want
 * multi-lingual, always"): the description, the rules, the programme's notes, what to bring, and
 * the two search-engine overrides. Each is optional; none may be written in one language and left
 * empty in the other. Refused on the empty side's box (`translations.<locale>.<field>`), so the
 * summary links to the language still owed and brings its tab forward.
 *
 * Read on the columns as they will be stored, after `translationColumnsFrom`: a programme note on
 * a group run is not stored (§111) and so cannot be refused, which is "a hidden box never blocks
 * the save" (§350) for this rule too.
 *
 * Three texts are deliberately not here. The title and the page address are required in both
 * languages at every save already (`translationFieldsSchema`). The summary is required in both
 * before publication (§28) and may be half-written in a draft, the way a title may not. And the
 * place's name is required in both languages by the event's own schema since §362 (`placeRule`),
 * where the switch that excuses it (§328) is known.
 */
function assertOptionalTextsInBothLanguages(rows: Readonly<Record<Locale, OptionalTextColumns>>, weatherMode: unknown): void {
  const missing = textsOwedInOneLanguage(rows, weatherMode);
  if (missing.length > 0) {
    throw new DomainError("VALIDATION_ERROR", `${missing.join(", ")}: written in the other language only; write both languages or neither`, missing);
  }
}

export async function saveEventTranslation<T extends Record<string, unknown>>(
  db: Database<T>,
  input: SaveTranslationInput,
): Promise<EditableTranslation> {
  const now = input.now ?? new Date();

  const record = await findTranslationWithEventById(db, input.translationId);
  if (!record) throw new DomainError("NOT_FOUND", "no such event translation");
  // Who may write this text is asked before a single poster is fetched on their behalf.
  assertMayEdit(input.actor, record.event, record.translation);
  const fields = await attachPostersToPostedTexts(db, input.fields, { now, fetchImpl: input.fetchImpl });

  const saved = await applyTranslationSave(db, {
    actor: input.actor,
    event: record.event,
    current: record.translation,
    expectedVersion: input.expectedVersion,
    fields,
    acknowledgeLiveEdit: input.acknowledgeLiveEdit,
    eventType: record.event.type,
    registrationMode: record.event.registrationMode,
    costType: record.event.costType,
    now,
  });
  // The public pages read events from a cache (§333); every write below says so the same way.
  revalidatePublicContent("events");
  return saved;
}

// --- Publication ----------------------------------------------------------------------------

/**
 * What PUBLISHED requires, and why it cannot be a database constraint.
 *
 * Every locale the site serves must have a translation row, and each of those rows must carry
 * every field a public page renders in that language (`fields.ts`
 * `REQUIRED_PUBLIC_TRANSLATION_FIELDS`). A CHECK sees one row; this sees the set, which is
 * exactly the thing being asserted — so it is asserted here, and the CHECKs assert the halves
 * they can see honestly: a published event has a publication date, and a translation's required
 * fields are not blank strings.
 */
/**
 * What the *event* itself is missing before it can be published (`DECISIONS.md` §36, §362): a
 * meeting point in every language, named by the Locul box that asks for it (`locationName` for
 * Romanian, `locationNameEn` for English) — a missing English place is refused like any other
 * missing translation.
 *
 * A language's place is what its page would show (`placeNameIn`): its own name, else the event's.
 * Every save through the editor writes both; the fallback speaks for an event nobody has saved
 * since §362, whose English page has always shown the event's name — so such an event is not
 * refused for an English name it never needed, and a row with no meeting point at all (written
 * before the column existed) is refused in both languages. Without the rows, the event's own
 * column answers for every language.
 *
 * An event whose place is to be announced (§328) is complete without one: every public surface
 * says "Locația se anunță în curând" instead, which is a whole answer to "where", and publishing
 * the race before the venue is settled is exactly what the switch is for.
 */
export function missingPublicEventFields(
  event: Pick<EditableEvent, "locationName" | "locationToBeAnnounced">,
  translations: readonly Pick<EditableTranslation, "locale" | "locationName">[] = [],
): PlaceNameField[] {
  if (event.locationToBeAnnounced) return [];
  return routing.locales
    .filter((locale) => placeNameIn(event, translations.find((row) => row.locale === locale)?.locationName) === null)
    .map((locale) => PLACE_NAME_FIELD[locale]);
}

export function describeIncompleteLocales(
  translations: readonly EditableTranslation[],
): Array<{ locale: string; missing: string[] }> {
  return routing.locales
    .map((locale) => {
      const translation = translations.find((row) => row.locale === locale);
      if (!translation) return { locale, missing: ["translation"] };
      return { locale, missing: missingPublicFields(translation) as string[] };
    })
    .filter((entry) => entry.missing.length > 0);
}

export type TransitionEventInput = {
  actor: Actor;
  eventId: string;
  expectedVersion: number;
  to: EditorialStatus;
  now?: Date;
};

/**
 * Move one event through the editorial workflow (AGENTS.md §11.2, as amended by
 * `DECISIONS.md` §28).
 *
 * Publication is per event, not per locale: this acts on the `events` row, so Romanian and
 * English go live in the same moment and neither language can be serving a stub while the other
 * is public — the state BR-REQ-040-02's old wording had to describe.
 *
 * A transition carries a version too. Publishing what you think is a reviewed draft, when a
 * colleague has rewritten it since you opened the page, is the same failure as overwriting it.
 */
export async function transitionEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  input: TransitionEventInput,
): Promise<EditableEvent> {
  const now = input.now ?? new Date();

  const [current] = await db.select().from(events).where(eq(events.id, input.eventId)).limit(1);
  if (!current) throw new DomainError("NOT_FOUND", "no such event");

  const translations = await listTranslationsForEvent(db, input.eventId);
  // An Author may submit their own draft. The event carries no author of its own, so "own" is
  // read the only way it can be: every translation that has an author names this one.
  const authored = translations.filter((row) => row.authorStaffUserId !== null);
  const isOwnDraft =
    authored.length > 0 && authored.every((row) => row.authorStaffUserId === input.actor.id);

  if (!canTransitionEvent(input.actor.role, current.editorialStatus, input.to, isOwnDraft)) {
    throw new DomainError(
      "FORBIDDEN",
      `role ${input.actor.role} may not move an event from ${current.editorialStatus} to ${input.to}`,
    );
  }

  const changes: Partial<typeof events.$inferInsert> = {
    editorialStatus: input.to,
    updatedByStaffUserId: input.actor.id,
  };

  if (input.to === "PUBLISHED") {
    const missingOnEvent = missingPublicEventFields(current, translations);
    if (missingOnEvent.length > 0) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `the event is missing ${missingOnEvent.join(", ")} and cannot be published`,
      );
    }

    const incomplete = describeIncompleteLocales(translations);
    if (incomplete.length > 0) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `every language must be complete before publishing: ${incomplete
          .map((entry) => `${entry.locale} is missing ${entry.missing.join(", ")}`)
          .join("; ")}`,
      );
    }

    // First publication stamps the date. Later ones do not touch it: it is what slug stability
    // and the sitemap's `lastModified` both read, and re-stamping would claim the page is new
    // every time a typo is fixed.
    if (current.publishedAt === null) changes.publishedAt = now;
  }

  /*
    A series goes live with its source (§920; the owner, 2026-11-05, of a date the series had made
    as a draft: «astea nu se publicau automat?» — «Da mă da»): publishing the date that holds the
    rule turns «Publică datele noi automat» on when it was off, so every date the job makes from
    now on goes live as it is made. The dates already made keep their state — the list's line
    names them and «Publică» publishes exactly them (§351). Audited as the switch itself is, with
    the cause; the switch stays the organizer's to turn off afterwards (`setRepeatPublish`).
  */
  const rule = input.to === "PUBLISHED" ? readRepeatRule(current.repeatRule) : null;
  const switchOn = rule !== null && !rule.publish;
  if (switchOn) changes.repeatRule = { ...rule, publish: true };

  const moved = switchOn
    ? await db.transaction(async (tx) => {
        const row = await updateEventWithVersionGuard(tx, input.eventId, input.expectedVersion, changes, now);
        await recordAuditEvent(tx, {
          actorStaffUserId: input.actor.id,
          action: "event.repeat_publish_changed",
          entityType: "event",
          entityId: input.eventId,
          metadata: { from: false, to: true, cause: "published" },
          now,
        });
        return row;
      })
    : await updateEventWithVersionGuard(db, input.eventId, input.expectedVersion, changes, now);
  // Published, unpublished, archived: the listing, the page, the calendar and the feeds change.
  revalidatePublicContent("events");
  // And the announcements of §146 wait on publication, so the maintenance job looks again at its
  // next ping (§334).
  wakeJobs("registration-maintenance");
  return moved;
}

export type PublishEventInput = Omit<TransitionEventInput, "to"> & {
  /**
   * The publication's answer, «… și anunță abonații» or «… fără anunț» (the design «telling the owner about every email a
   * staff press sends», slice 4, §976):
   * false, the event is marked seen for the new-event alert in the publication's own transaction (`skipNewEventAlert`),
   * so the job never announces it. Absent or true, the job announces it as ever.
   */
  announce?: boolean;
};

/**
 * «Publică» on the editor, from a draft as from a submission (§423) — the one press
 * «Creează și publică» (§315), the list's «Publică» on a series' drafts (§351) and the bulk
 * publish already give a draft, now on the draft's own page too. The owner: "I am missing the
 * create and publish for some new events… this should be consistent!" (§406): an event created
 * as a draft, a copy, or a date a series made could only be sent for review from its editor,
 * and published a second press later.
 *
 * It walks the table's own two moves, DRAFT → IN_REVIEW → PUBLISHED, through `transitionEvent`,
 * so every guard is publication's own: the version the page was loaded with (a colleague's save
 * in between is a CONFLICT), both languages complete, the meeting point. The two moves are one
 * transaction — a refused publication leaves the draft a draft, never a submission nobody asked
 * for. A role that may not publish is refused before anything moves; a Redactor still has
 * "Trimite spre verificare", which is a different verb. From any other state it is the plain
 * transition.
 */
export async function publishEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  input: PublishEventInput,
): Promise<EditableEvent> {
  const now = input.now ?? new Date();
  if (!canTransitionEvent(input.actor.role, "IN_REVIEW", "PUBLISHED", false)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not publish an event`);
  }

  return db.transaction(async (tx) => {
    const [current] = await tx.select({ status: events.editorialStatus }).from(events).where(eq(events.id, input.eventId)).limit(1);
    if (!current) throw new DomainError("NOT_FOUND", "no such event");
    let expectedVersion = input.expectedVersion;
    if (current.status === "DRAFT") {
      const reviewed = await transitionEvent(tx, { actor: input.actor, eventId: input.eventId, expectedVersion, to: "IN_REVIEW", now });
      expectedVersion = reviewed.version;
    }
    const published = await transitionEvent(tx, { actor: input.actor, eventId: input.eventId, expectedVersion, to: "PUBLISHED", now });
    if (input.announce === false) await skipNewEventAlert(tx, { actorStaffUserId: input.actor.id, eventId: input.eventId, now });
    return published;
  });
}

// --- Telling the participants (§331) --------------------------------------------------------

/**
 * One of the organizer's texts as the form posts it: a box per language (§354, bilingual
 * everywhere), either of which may be missing from a caller that did not draw it.
 */
export type EventNoticeTextInput = { ro?: string | null; en?: string | null };

/** "Anunță participanții despre schimbare", as the editor's save posts it: the box, and the optional note in both languages. */
export type EventNoticeRequest = { notify: boolean; note?: EventNoticeTextInput | null };

/** Why the event is being cancelled, in both languages, and whether its participants are told (the box starts ticked). */
export type EventCancellationRequest = { reason: EventNoticeTextInput; notify: boolean };

/**
 * What the save told the participants, for the banner that follows it. Absent when the save was
 * asked for nothing: the box unticked, and the event not cancelled by it.
 *
 * - `update` — "details updated" queued for this many real registrations (test ones are told but
 *   never counted, `AGENTS.md` §12.6), across every date the save reached.
 * - `nothingToTell` — the box was ticked, but nothing a runner plans by changed and no note was
 *   written, so nothing was sent; the banner says so rather than letting the tick look ignored.
 * - `cancelled` — the save cancelled the event (or dates of its series); `queued` messages when
 *   the organizer left "tell them" ticked, none when they did not.
 * - `cancelledNobodyToTell` — the save cancelled an event that takes no registrations here (a
 *   group run, or the organizer's own page), so the editor drew no "tell them" box and nobody was
 *   written to. Said apart so the banner does not blame a box that was never on the page.
 */
export type EventNoticeOutcome =
  | { kind: "update"; queued: number; changes: EventChangeKind[] }
  | { kind: "nothingToTell" }
  | { kind: "cancelled"; queued: number; notified: boolean }
  | { kind: "cancelledNobodyToTell" };

type NoticeRequest = {
  notify: boolean;
  note: BilingualText | null;
  cancellation: { reason: BilingualText; notify: boolean } | null;
};

/** The posted box of each language: `notice.noteRo`, `cancel.reasonEn`. */
const noticeBox = (prefix: "notice.note" | "cancel.reason", language: TextLanguage) => `${prefix}${language === "ro" ? "Ro" : "En"}`;

/**
 * One of the organizer's texts, each language read by the notice rule on its own (plain text, at
 * most five hundred characters). A language over the ceiling is refused on its own box; the two
 * are returned as read, `""` for a box left empty.
 */
function readNoticeTexts(prefix: "notice.note" | "cancel.reason", posted: EventNoticeTextInput | null | undefined): Record<TextLanguage, string> {
  const read = {} as Record<TextLanguage, string>;
  const tooLong: string[] = [];
  for (const language of ["ro", "en"] as const) {
    const parsed = eventNoticeTextSchema.safeParse(posted?.[language] ?? "");
    if (parsed.success) read[language] = parsed.data;
    else tooLong.push(noticeBox(prefix, language));
  }
  if (tooLong.length > 0) throw new DomainError("VALIDATION_ERROR", `${tooLong.join(", ")}: at most ${EVENT_NOTICE_TEXT_MAX} characters`, tooLong);
  return read;
}

/**
 * The notice and the cancellation, checked before any row is locked (§331).
 *
 * **Both languages** (§354, bilingual everywhere; the owner: "I want multi-lingual, always").
 * Every registrant is written to in their own language, so the note and the reason are typed
 * twice, Română and English side by side. The note is optional in both at once: written in both,
 * or in neither — one side only is refused on the empty box, the rest of the form kept (§315). The
 * reason was required, so it is required in both: each empty box is named.
 *
 * **Cancelling asks why.** A save that moves the event to `CANCELLED` must carry a reason: it
 * goes to the participants when they are told, and into the audit trail whether or not they are
 * — the owner reads "who cancelled the race, and why" there months later. Refused with the box
 * named, so the form comes back with everything else still typed (§315).
 *
 * **Only whoever may save the event row may tell its participants** (BR-REQ-060-01): the same
 * gate as the settings (`canEditEventFields`). A Redactor, who writes the words and not the
 * facts, sees no box; one who posts it anyway is refused here, whatever the page drew.
 */
function readNoticeRequest(
  actor: Actor,
  current: EditableEvent,
  nextStatus: EditableEvent["eventStatus"] | undefined,
  notice: EventNoticeRequest | undefined,
  cancellation: EventCancellationRequest | undefined,
): NoticeRequest {
  const cancelling = nextStatus === "CANCELLED" && current.eventStatus !== "CANCELLED";
  const notify = notice?.notify === true;
  if ((cancelling || notify) && !canEditEventFields(actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not tell an event's participants about it`);
  }

  // Only a note somebody asked to send is read: unticked, the boxes are ignored, as before.
  let note: BilingualText | null = null;
  if (notify && notice?.note) {
    const texts = readNoticeTexts("notice.note", notice.note);
    const missing = missingLanguage(texts, isWrittenText);
    if (missing) {
      const box = noticeBox("notice.note", missing);
      throw new DomainError("VALIDATION_ERROR", `${box}: the note is written in one language only; write both languages or neither`, [box]);
    }
    note = isWrittenText(texts.ro) ? { ro: texts.ro, en: texts.en } : null;
  }

  let cancelled: NoticeRequest["cancellation"] = null;
  if (cancelling) {
    const texts = readNoticeTexts("cancel.reason", cancellation?.reason);
    const empty = (["ro", "en"] as const).filter((language) => !isWrittenText(texts[language])).map((language) => noticeBox("cancel.reason", language));
    if (empty.length > 0) {
      throw new DomainError("VALIDATION_ERROR", `${empty.join(", ")}: say why the event is cancelled, in both languages`, empty);
    }
    cancelled = { reason: { ro: texts.ro, en: texts.en }, notify: cancellation?.notify === true };
  }
  return { notify, note, cancellation: cancelled };
}

/** One date of the save, as it was and as it was written. */
type SavedDate = {
  before: EditableEvent;
  after: EditableEvent;
  translationsBefore: readonly EditableTranslation[];
  translationsAfter: readonly EditableTranslation[];
};

/** Each language's own name for the place, as the change comparison reads it (§362). */
const placeLanguagesOf = (rows: readonly EditableTranslation[]) => rows.map((row) => ({ locale: row.locale, locationName: row.locationName }));

/**
 * The calendar invitation's number moves with what it says (§672): every date of the save whose
 * start, place or status moved (`calendarSequenceMoves`) gets `calendar_sequence + 1`, in the save's
 * transaction — whether or not anybody is told, because the next invitation that date sends (the
 * reminder, a confirmation) must outrank the one a runner's calendar already holds. Neither the
 * version nor `updatedAt` moves: the save already moved both, and nothing on a page reads this.
 */
async function bumpCalendarSequences<T extends Record<string, unknown>>(tx: Transaction<T>, dates: readonly SavedDate[]): Promise<void> {
  const moved = dates
    .filter((date) => calendarSequenceMoves(date.before, date.after, placeLanguagesOf(date.translationsBefore), placeLanguagesOf(date.translationsAfter)))
    .map((date) => date.after.id);
  if (moved.length === 0) return;
  await tx
    .update(events)
    .set({ calendarSequence: sql`${events.calendarSequence} + 1` })
    .where(inArray(events.id, moved));
}

/**
 * Tell one date's participants what the save did to it, inside the save's transaction (§331).
 *
 * A date the save cancelled gets `EVENT_CANCELLED` — when the organizer left the box ticked —
 * and an audit row naming who and why either way. A date that is still on and whose place, start
 * or programme moved, or that is on again, gets `EVENT_UPDATE_NOTICE` when the box was ticked;
 * with nothing of that kind changed it still goes when the organizer wrote a note, because a
 * note is a thing they chose to say. A date that is cancelled or over is not told about an edit:
 * it is not happening.
 *
 * Registrations are not touched. A cancelled event's registrations keep their status as the
 * record of who had entered; nothing is cancelled on the runner's behalf, and a reinstated event
 * finds its queue where it left it.
 *
 * `alreadyStarted` is a date of the series other than the one being edited that had begun before
 * the save (`announceSave`): nobody is written to about it, but a cancellation of it is still
 * recorded — who, why, marked as told to nobody — because the audit trail is one row per date
 * the save cancelled, whatever the date.
 */
async function announceSavedDate<T extends Record<string, unknown>>(
  tx: Transaction<T>,
  input: SavedDate & { actor: Actor; request: NoticeRequest; saveKey: string; alreadyStarted: boolean; now: Date },
): Promise<EventNoticeOutcome | null> {
  const { before, after, request, actor, now } = input;

  if (before.eventStatus !== "CANCELLED" && after.eventStatus === "CANCELLED") {
    if (!request.cancellation) return null;
    const tell = request.cancellation.notify && !input.alreadyStarted;
    const queued = tell
      ? await queueEventCancelledNotices(tx, { eventId: after.id, saveKey: input.saveKey, reason: request.cancellation.reason, actorStaffUserId: actor.id, now })
      : 0;
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action: "event.cancelled",
      entityType: "event",
      entityId: after.id,
      // Who, why, and whether the participants were told — the count, never who they are (§12.12).
      metadata: {
        reason: request.cancellation.reason,
        notified: tell,
        recipients: queued,
        version: after.version,
        ...(input.alreadyStarted ? { alreadyStarted: true } : {}),
      },
      now,
    });
    /*
      An event that takes no registrations here had no "tell them" box on the page (the editor
      draws it for `INTERNAL` only), so "not told because the box was unticked" would name a box
      nobody saw. Judged on the mode the page was drawn from, and only when nothing was queued:
      a row left from an earlier mode that was written to is reported as told.
    */
    if (before.registrationMode !== "INTERNAL" && queued === 0) return { kind: "cancelledNobodyToTell" };
    return { kind: "cancelled", queued, notified: tell };
  }

  if (!request.notify || after.eventStatus !== "SCHEDULED" || input.alreadyStarted) return null;
  const changes = eventChangesToAnnounce(before, after, placeLanguagesOf(input.translationsBefore), placeLanguagesOf(input.translationsAfter));
  if (changes.length === 0 && !request.note) return { kind: "nothingToTell" };

  const queued = await queueEventUpdateNotices(tx, {
    eventId: after.id,
    saveKey: input.saveKey,
    changes,
    note: request.note,
    actorStaffUserId: actor.id,
    now,
  });
  await recordAuditEvent(tx, {
    actorStaffUserId: actor.id,
    action: "event.update_notice_sent",
    entityType: "event",
    entityId: after.id,
    metadata: { changes, note: request.note, recipients: queued, version: after.version },
    now,
  });
  return { kind: "update", queued, changes };
}

/**
 * Every date's answer as the one the banner gives: a cancellation first (one with a box before
 * one without), then messages sent, then "nothing to tell".
 */
function combineNoticeOutcomes(outcomes: readonly (EventNoticeOutcome | null)[]): EventNoticeOutcome | undefined {
  const cancelled = outcomes.filter((outcome): outcome is Extract<EventNoticeOutcome, { kind: "cancelled" }> => outcome?.kind === "cancelled");
  if (cancelled.length > 0) {
    return { kind: "cancelled", queued: cancelled.reduce((sum, outcome) => sum + outcome.queued, 0), notified: cancelled.some((outcome) => outcome.notified) };
  }
  if (outcomes.some((outcome) => outcome?.kind === "cancelledNobodyToTell")) return { kind: "cancelledNobodyToTell" };
  const updates = outcomes.filter((outcome): outcome is Extract<EventNoticeOutcome, { kind: "update" }> => outcome?.kind === "update");
  if (updates.length > 0) {
    return {
      kind: "update",
      queued: updates.reduce((sum, outcome) => sum + outcome.queued, 0),
      changes: [...new Set(updates.flatMap((outcome) => outcome.changes))],
    };
  }
  return outcomes.some((outcome) => outcome?.kind === "nothingToTell") ? { kind: "nothingToTell" } : undefined;
}

/**
 * Tell every date the save reached (§331): this one, then each date of the series it carried
 * the change to — each date's own registrants once, about their own date. The save is named by
 * the event that was saved and the version it now has, so a retried press queues nothing twice.
 *
 * Another date of the series that has already begun is not told anything: "every date" reaches
 * last month's too (§130), and a runner who ran it is owed no "details updated" and no "it is
 * cancelled" about a morning that is over. Its cancellation is still audited, and it is left out
 * of the banner's count, which is of messages. The date being edited is always told when asked —
 * the organizer is looking at it, and a race called off at the start line is still news.
 */
async function announceSave<T extends Record<string, unknown>>(
  tx: Transaction<T>,
  input: { actor: Actor; request: NoticeRequest; saved: EditableEvent; dates: readonly SavedDate[]; now: Date },
): Promise<EventNoticeOutcome | undefined> {
  if (!input.request.notify && !input.request.cancellation) return undefined;
  const saveKey = `${input.saved.id}:v${input.saved.version}`;
  const outcomes: (EventNoticeOutcome | null)[] = [];
  for (const [index, date] of input.dates.entries()) {
    const alreadyStarted = index > 0 && date.before.startsAt.getTime() <= input.now.getTime();
    const outcome = await announceSavedDate(tx, { ...date, actor: input.actor, request: input.request, saveKey, alreadyStarted, now: input.now });
    if (!alreadyStarted) outcomes.push(outcome);
  }
  return combineNoticeOutcomes(outcomes);
}

// --- The event row --------------------------------------------------------------------------

export type SaveEventFieldsInput = {
  actor: Actor;
  eventId: string;
  expectedVersion: number;
  fields: unknown;
  /** Tell the participants what changed (§331); absent or unticked sends nothing. */
  notice?: EventNoticeRequest;
  /** Required when the save moves the event to CANCELLED (§331). */
  cancellation?: EventCancellationRequest;
  /** «De ce schimbi locurile? (opțional)» (§914): kept on the history row when the places move. */
  placesChangeReason?: string | null;
  now?: Date;
};

/**
 * The places a save leaves on the row (§914): the capacity posted, and «Locuri păstrate pentru club» as
 * `eventColumnsFrom` writes it — 0 on an uncapped event, the number posted (an empty box is 0), or the row's own when
 * the box was not posted. What the history compares and the refusal judges.
 */
function placesAfterSave(
  fields: { capacity: number | null; placesKeptForClub?: number | null },
  current: { placesKeptForClub: number } | null,
): { capacity: number | null; placesKeptForClub: number } {
  if (fields.capacity === null) return { capacity: null, placesKeptForClub: 0 };
  return { capacity: fields.capacity, placesKeptForClub: fields.placesKeptForClub === undefined ? (current?.placesKeptForClub ?? 0) : (fields.placesKeptForClub ?? 0) };
}

/**
 * Every column an organizer owns: the type and the surface, the status, the times and the
 * timezone, the map link and the route link, the distance and the climb, the featured flag, and
 * the whole registration block.
 *
 * Editorial control of what the club advertises, so an Author is refused (§10.2). The times
 * arrive as wall-clock strings and are interpreted in the event's own timezone — never the
 * server's, which is UTC on Vercel and something else on the organizer's laptop.
 */
export async function saveEventFields<T extends Record<string, unknown>>(
  db: Database<T>,
  input: SaveEventFieldsInput,
): Promise<EditableEvent> {
  const now = input.now ?? new Date();

  if (!canEditEventFields(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not edit event details`);
  }

  const [current] = await db.select().from(events).where(eq(events.id, input.eventId)).limit(1);
  if (!current) throw new DomainError("NOT_FOUND", "no such event");

  const fields = normalizeForMode(normalizeForType(parseOrThrow(eventFieldsSchema, ignoreHiddenFields(input.fields))));
  await assertCoherentRegistrationBlock(db, fields, now);
  await assertDateToBeAnnouncedAllowed(db, fields, current);
  await assertStoredCover(db, fields, current);
  // «Locuri păstrate pentru club» (§914) within the places, the row's own number when the box was not posted.
  const places = placesAfterSave(fields, current);
  assertPlacesKeptWithin(fields.capacity, places.placesKeptForClub);
  const times = resolveTimes(fields, switchesAfterSave(fields, current));
  // The same rule as the editor's save (§331): a cancellation says why, and tells whom it was asked to.
  const request = readNoticeRequest(input.actor, current, fields.eventStatus, input.notice, input.cancellation);

  /**
   * Lowering capacity below the places already taken is refused (AGENTS.md §10.6,
   * BR-REQ-034-02 criterion 3). Counted here rather than trusted from a cached figure, behind
   * the event row's lock — the serialization point every allocation takes — so a confirmation
   * landing between the count and the write waits rather than slipping past it.
   */
  const hiddenListNumbers = hiddenListNumbersToJudge(fields, current);
  // The club's hold minutes, the floor of a moved hold (§665), read before the event row is locked (§377).
  const deadlines = await currentDeadlines(db);
  let holdsQueued = 0;
  const saved = await db.transaction(async (tx) => {
    // Under the event lock, on an uncapped event too, so the spares it reads are the ones in force (§647).
    if (hiddenListNumbers) assertHiddenListNumbers(hiddenListNumbers, await lockEventForCapacity(tx, input.eventId));
    await assertNobodyRegisteredForUndated(tx, fields, current);
    await assertReplacement(tx, fields, input.eventId);
    // Refused with the allocator's own counts (§914), and counted whenever the places move, for the history.
    let occupied = 0;
    if (fields.capacity !== null || placesMoved(current, places)) {
      await lockEventForCapacity(tx, input.eventId);
      const counts = await countOccupied(tx, input.eventId, now);
      occupied = computeOccupied(counts);
      if (fields.capacity !== null && fields.capacity < occupied) throw new CapacityBelowTakenError(fields.capacity, counts);
    }

    if (fields.featured) await clearFeaturedExcept(tx, input.eventId, now);

    const saved = await updateEventWithVersionGuard(
      tx,
      input.eventId,
      input.expectedVersion,
      // A new N forgets what the alert said for the old one (§906).
      { ...eventColumnsFrom(fields, times), ...placesAlertRearmed(fields.placesAlertAt, current.placesAlertAt), updatedByStaffUserId: input.actor.id },
      now,
    );
    await auditWaitlistAutoOffer(tx, input.actor, current, saved, now);
    // The registration controls (§906): each one that moved, from → to — the saved row carries all three.
    await auditRegistrationControls(tx, input.actor, current, saved, now);
    await auditWaitlistCountPublic(tx, input.actor, current, saved, now);
    await auditHiddenList(tx, input.actor, current, saved, now);
    await auditPublicListClub(tx, input.actor, current, saved, now);
    await auditCover(tx, input.actor, current, saved, now);
    // «Istoric capacitate» (§914): this path makes no offers, so none are counted.
    await auditPlacesChange(tx, { actorStaffUserId: input.actor.id, before: current, after: saved, via: "editor", occupied, offered: 0, reason: input.placesChangeReason, now });
    // The holds the window gave follow it (§665): under the event lock, in this transaction.
    holdsQueued = (await moveWindowHolds(tx, { actorStaffUserId: input.actor.id, before: current, after: saved, now, deadlines })).queued;
    // The place's name in each language is the event's (§362): written with the row, under its version.
    // An older event's English name follows its Romanian one when only the Romanian moved, which
    // needs the rows as they were (`namesAfterSave`) — the notice compares the same rows.
    const announcing = request.notify || request.cancellation !== null;
    const translationsBefore = await listTranslationsForEvent(tx, input.eventId);
    const names = namesAfterSave(current, translationsBefore, placeNamesFrom(fields));
    const shorts = placeShortsFrom(fields);
    await writePlaceNames(tx, input.eventId, names, shorts);
    await clearDiscountNoteIfNotAllowed(tx, input.eventId, saved);
    // No words are saved here; only the place's names moved, and the notice compares those.
    const dates: SavedDate[] = [{ before: current, after: saved, translationsBefore, translationsAfter: withPlaceNames(translationsBefore, names, shorts) }];
    // The calendar invitation's number (§672), told or not: the next invitation must outrank the last.
    await bumpCalendarSequences(tx, dates);
    if (announcing) await announceSave(tx, { actor: input.actor, request, saved, dates, now });
    return saved;
  });
  // Every column here is on a public page, the capacity included (the free places are expired
  // with the events: `public-cache/reads.ts` files them under both).
  revalidatePublicContent("events");
  // As in `saveEventAndTranslations`: the event's instants are the maintenance job's (§334).
  wakeJobs("registration-maintenance");
  // The declaration emails a move inside an open window queued (§665): one drain, after the commit.
  if (holdsQueued > 0) drainOutboxAfterResponse();
  return saved;
}

export type SaveEventAndTranslationsInput = {
  actor: Actor;
  eventId: string;
  /**
   * The event row's fields, or `undefined` when the actor may not edit them.
   *
   * An Author may write the text of their own draft and may not touch the event row (§10.2), so
   * the editor renders no settings fields for them and this save writes none. `undefined` means
   * "not part of this save" and never "clear these columns".
   */
  fields?: unknown;
  /** Only needed when `fields` is present: the version the settings panel was rendered from. */
  expectedVersion?: number;
  /** One entry per language the actor may edit; a read-only language posts nothing. */
  translations: ReadonlyArray<{ translationId: string; expectedVersion: number; fields: unknown }>;
  acknowledgeLiveEdit?: boolean;
  /** Which dates of the series this save reaches (§130); "this" — the default — is the one event. */
  scope?: SeriesEditScope;
  /** "Anunță participanții despre schimbare" (§331); absent or unticked sends nothing, as before. */
  notice?: EventNoticeRequest;
  /** Required when the save moves the event to CANCELLED (§331): the reason, and whether to tell. */
  cancellation?: EventCancellationRequest;
  /**
   * The Locul box's names were typed in the editor with JavaScript running (§362, found by
   * re-review): its English box already followed the Romanian one on the screen while the two
   * agreed, and what it holds now is what the organizer left there — "Tractorul Park" put back
   * after the Romanian became "Parcul Tractorul" included, under the line that says so. Both
   * names are then kept as posted. Absent — no JavaScript, a script, a test — an older event's
   * English follows its Romanian on the server instead (`place.ts#englishNameAfterSave`).
   */
  placeNamesAsTyped?: boolean;
  /**
   * The caller writes the event's «Puncte pe traseu» itself right after this save (an import over an
   * event whose file's list differs, §751, §757), having held that list to the rules: the saved list,
   * about to be replaced, is then not held to them against the new start, end and length.
   */
  checkpointsReplaced?: boolean;
  /**
   * «De ce schimbi locurile? (opțional)» (§914): the reason typed under the places, kept on the history row of every
   * date whose capacity or «Locuri păstrate pentru club» this save moves — and nowhere else. Never a name.
   */
  placesChangeReason?: string | null;
  /** Which save this is, for «Istoric capacitate» (§914): an event file's import says so; the editor's otherwise. */
  via?: "import";
  /**
   * «Trimite din nou „Semnează declarația”» beside «Fereastra de confirmare» (the design «telling the owner about every
   * email a staff press sends», slice 4): false keeps back the window move's email where `windowEmailSkippable` allows —
   * a deadline moved later, under the move's own key — on this date and every date the save reaches. Absent: true.
   */
  windowSendEmail?: boolean;
  now?: Date;
  /** Only for tests: a `fetch` stand-in for the YouTube poster fetches, never a live default. */
  fetchImpl?: typeof fetch;
};

/** As Google Calendar asks: this date, this and the following ones, or every date of the series. */
export const SERIES_EDIT_SCOPES = ["this", "following", "all"] as const;
/**
 * Which other dates a save reaches (§130): one of the three words, or the dates ticked by
 * hand in the editor's header (§134) — ids outside the series are ignored, none is "this".
 */
export type SeriesEditScope = (typeof SERIES_EDIT_SCOPES)[number] | { ids: readonly string[] };

/** The row's columns a series edit carries to its other dates — every one an organizer sets, minus the ones below. */
const SERIES_COLUMNS = [
  "type",
  "surface",
  "eventStatus",
  "timezone",
  "mapUrl",
  // «Coordonate» travel with the map link they stand in for (§416).
  "latitude",
  "longitude",
  "routeUrl",
  // The links are the route's kin (§332): the GPX and the rules do not change from one
  // Wednesday to the next, so a series edit carries them like the route.
  "links",
  // «Traseul»'s maps and GPX (§718), like the route they show: the Wednesday run is drawn on the
  // same map every Wednesday, and "from this date" carries a new one.
  "routeMaps",
  "routeGpx",
  // Whether the page draws the GPX's profile (§802, §805) travels with the file it draws.
  "showRouteProfile",
  // Whether the weekly run takes «Vin!» answers (§811) is a property of the series: every date of it does, or none.
  "rsvpEnabled",
  // Whether the weekly run's day-before question is sent (§823) is the series' too: every date asks, or none.
  "rsvpAskEnabled",
  "coHosts",
  // Not `locationName` and `locationAddress`: the place travels by what each language's page
  // shows (`placesShown`, §362), in `applyToSeries` below, with the names on each language's row.
  // Whether the place is announced travels with the place (§328): a series moved to a venue
  // not yet settled is moved on every date it reaches, and announced on them all at once.
  "locationToBeAnnounced",
  // The level (§526), and the retired column's best-effort word written beside it.
  "difficulty",
  "difficultyLevel",
  "costType",
  "costAmount",
  "costUrl",
  "distanceMeters",
  "elevationGainMeters",
  // Whether the distance is approximate (§598) travels with the distance it qualifies.
  "distanceEstimated",
  // Whether the climb is a guess (§585) travels with the climb it qualifies.
  "elevationGainEstimated",
  // The night override, a fact of the route like the two above (§382, §394). "Automat" carried to
  // every date is what makes a weekly run follow the season by itself: each date asks its own sunset.
  "nightOverride",
  // «Vremea» (§666), like the night override: a fact of where the run goes — "from this date" gives
  // every later date the forecast, the club's text (`weatherNote` below) or none.
  "weatherMode",
  // The self-declaration offered on the run's page (§394), like the night override: "from this
  // date" carries it to every later Tâmpa run of the series.
  "offersGroupRunDeclaration",
  // Who sees the event (§552): "from this date" makes a weekly run the members' on every later date.
  "membersOnly",
  // «Cine se poate oferi» (§820): the club's standing rule for who helps. The «Voluntari» card saves it on its own, so no event save changes it
  // today; listed so that a save which ever does carries it like the other rules of a series, and so that every date a repeat makes starts with it
  // (`copiedEventValues`).
  "volunteersAccess",
  // «Lista voluntarilor e publică pe pagina evenimentului» (§821): the club's standing rule for the list, saved by the «Voluntari» card on its own like the
  // choice above, listed for the same reason. It travels with a copy because each volunteer ticks «Vreau să apar» on the copy themselves (AGENTS.md §10.10).
  "volunteersListPublic",
  // «Arată butonul „Vreau să fiu voluntar" pe pagina evenimentului» (§835): the club's standing rule for what the public site advertises, saved by the «Voluntari» card on
  // its own like the two above, listed for the same reason: every date a repeat makes starts with the source's tick.
  "volunteersButtonShown",
  // «Copertă» (§709), like the route (§49): the Wednesday run wears one cover every Wednesday, and
  // "from this date" or "all" carries a new one — the picture and its crop together.
  "coverMediaAssetId",
  "coverCrop",
  "registrationMode",
  // «Se deschid în curând» (§451) travels with the opening date it stands in for, which the
  // series carries as a time column below.
  "registrationOpensSoon",
  "capacity",
  // «Locuri păstrate pentru club» (§914), like the places it is part of: «from this date» keeps the same number for the
  // club on every later date — judged against each date's own capacity, a date it would not fit refusing the save.
  "placesKeptForClub",
  // The waiting list's length, like the places (§348). No lock and no allocation when it moves:
  // raising it offers nobody anything, and lowering it removes nobody already waiting.
  "waitlistCapacity",
  // Who hands out a freed place (§615), like the places themselves: "from this date" makes every later
  // date of the series offer its places on its own, or leave them to the organizer. No lock and no
  // offer when it moves — switching it on offers nothing until a place is next freed or added.
  "waitlistAutoOffer",
  // Who a free place is for, the public door, and the places alert (§906), like the places themselves: «from this
  // date» gives every later date the same control. The alert's memory (`placesAlertSent`) is each date's own.
  "freePlacesByOfferOnly",
  "publicRegistrationOpen",
  "placesAlertAt",
  // Never «Eliberează singur locurile nesemnate la termen» (§914): each date ticks its own, since each release emails
  // everybody unsigned and every Administrator — a series save must not arm it on dates nobody looked at.
  // The race kit (§554), like the headlamp once did (§382): "from this date" gives every later date
  // of the series the same T-shirt question.
  "kitShirt",
  // The health note (§557), like the kit: "from this date" asks it, or stops asking it, on every
  // later date of the series.
  "askHealthNote",
  // One race, one band: a series is the same event on several dates (§173, §177).
  "bibStartNumber",
  "bibColour",
  "bibDesign",
  "confirmationOpensDaysBefore",
  "confirmationDeadlineDaysBefore",
  // One race, one age rule: every date of a series takes the same people (§329).
  "minAge",
  // One reminder rule, like the confirmation window beside it (§377): "as usual", a lead, or none.
  "reminderHoursBefore",
  "declarationDocumentId",
  "participantListVisibility",
  // Whether the published list also shows the waiting list (§628) travels with the list it qualifies.
  "waitlistPublic",
  // Whether the waiting list's count is public (§634) travels like the line's own settings above.
  "waitlistCountPublic",
  // «Lista ascunsă» (§647): one race, one hidden list — the switch, its series beside the race's own
  // band, and the two ticks over the public counts (one of them, «Arată public numărătoarea», acting on
  // every event) travel together.
  "hiddenListEnabled",
  "hiddenListBibStart",
  "participantCountPublic",
  "hiddenListCounted",
  "hiddenListPublic",
  // «Clubul pe lista publică» (§753) travels with the list it qualifies, like the waiting list's switch above.
  "publicListClub",
  "externalProvider",
  "externalRegistrationUrl",
  // A recurring Strava club event and a Facebook event with several dates each keep one address
  // for every occurrence, so the series' links are the series' (§300): change them on one date
  // and "the following" or "all" carry them, like the place.
  "stravaEventUrl",
  "facebookEventUrl",
] as const;
/** The instants: carried at the same wall-clock time on each date's own day. */
const SERIES_TIME_COLUMNS = ["startsAt", "endsAt", "raceStartsAt", "registrationOpensAt", "registrationClosesAt"] as const;
/** A translation's words; never the slug, which is a public address carrying its own date. */
const SERIES_TRANSLATION_COLUMNS = [
  "title",
  "excerpt",
  "excerptJson",
  "bodyJson",
  "rulesJson",
  "scheduleJson",
  // The route / training description (§387): the same course on every date of a weekly run.
  "routeDescriptionJson",
  "checklist",
  "coverAltText",
  // Not `locationName`: the place's name in each language is the event's since §362 and travels
  // with the place (`placesShown`), whoever saved — the Organizer posts no words at all.
  "seoTitle",
  "seoDescription",
  // The discount belongs to the race, like `costType` above (`DECISIONS.md` §394): a series
  // edit's discount note carries the way its cost does.
  "discountNote",
  // The club's weather text travels with «Vremea» above (§666): the icy trail is icy on every date.
  "weatherNote",
  // The club's sentence for a shut door travels with «Înscrieri publice deschise» above (§948, §906).
  "pausedNote",
] as const;

/** Equal as stored: dates by their instant, JSON by its text, null by null. */
const sameValue = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The calendar day of an instant on the wall clock of `zone`, as a UTC midnight, for counting days between two. */
function wallDay(date: Date, zone: string): number {
  const wall = toWallTimeInput(date, zone);
  return Date.UTC(Number(wall.slice(0, 4)), Number(wall.slice(5, 7)) - 1, Number(wall.slice(8, 10)));
}

/**
 * The series edit (`DECISIONS.md` §130): what this save *changed* on one date, applied to the
 * other dates of its series — the following ones or all of them — the way Google Calendar's
 * "this and following events" does. Only the difference travels: a date moved to another place
 * on its own keeps that place unless the place is what was edited; a cancelled date stays
 * cancelled unless the status is what was edited. An instant lands at the same wall-clock time
 * on each date's own day (the run moved to 18:50 is at 18:50 every Wednesday), the programme's
 * rows shifted by the same days as when the date was made; a partner is the series' and
 * travels with it (§168); the featured flag, **the special mark** — the owner: "some dates can
 * be special events where we overlap with, say, Brașov Marathon on the same Wednesday" — the
 * rule and the publication state are one date's own and never travel (a film is a figure in the
 * description since §481, so it travels exactly when the description's words do); the Strava and
 * Facebook event links do travel since §300, because both platforms give a recurring event one
 * address for all its dates; a slug is a public address and never changes. Capacity is checked against each date's own places
 * taken, and one date too full refuses the whole save, naming its day. Every touched row takes
 * a new version, in the caller's transaction.
 */
async function applyToSeries<T extends Record<string, unknown>>(
  tx: Transaction<T>,
  input: {
    actor: Actor;
    scope: SeriesEditScope;
    before: EditableEvent;
    after: EditableEvent;
    translationsBefore: readonly EditableTranslation[];
    translationsAfter: readonly EditableTranslation[];
    /** Hand back each touched date as it was and as it was written, for its participants' notice (§331). */
    collect?: boolean;
    now: Date;
    /** The club's deadlines, read before the transaction, for the offers a raised capacity makes (§377). */
    deadlines: Deadlines;
    /**
     * `clearDiscountNoteIfNotAllowed`'s result on the saved date (`DECISIONS.md` §394): the
     * mode or cost moved off `EXTERNAL` + `PAID`, so no date in scope may keep a note — reached
     * here regardless of what `translationChanges` below found, because a saved date whose own
     * note was already `null` shows no *change* to carry, yet a sibling's stale note still has
     * to go. One `UPDATE` for every member in scope, silent like the rest of this clearing (the
     * box is not on screen, so nothing is refused and nobody is told).
     */
    discountNoteCleared?: boolean;
    /** Each written date's saved «Puncte pe traseu» held to the rules against the date as written (§757). */
    checkpointsHold?: (member: EditableEvent, date: string) => Promise<void>;
    /** «De ce schimbi locurile?» (§914): the reason typed on the saved date, on each date's own history row. */
    placesChangeReason?: string | null;
    /** The save's «Trimite din nou „Semnează declarația”» (`SaveEventAndTranslationsInput.windowSendEmail`). */
    windowSendEmail?: boolean;
  },
): Promise<{
  applied: number;
  offered: number;
  dates: SavedDate[];
  holds: WindowHoldsMoved[];
  /** The GPX keys this save overwrote on the other dates (§718), for the store to let go of once nothing names them. */
  gpxReplaced?: string[];
}> {
  const { before, after, now } = input;
  const dates: SavedDate[] = [];
  // What the window's move did on each date this save wrote (§665).
  const holds: WindowHoldsMoved[] = [];
  const sourceId = before.repeatOf ?? (before.repeatRule ? before.id : null);
  if (!sourceId) return { applied: 0, offered: 0, dates, holds };
  if (!canEditEventFields(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not edit a series`);
  }

  const rowChanges: Partial<Record<(typeof SERIES_COLUMNS)[number], unknown>> = {};
  for (const column of SERIES_COLUMNS) {
    // The partners are compared by what the row *means*, not by what the column holds
    // (§169). A row nobody has saved since the list existed holds `null` where a saved one
    // holds `[]`, and both mean "no partners" — comparing the raw columns would make the
    // first series save of every legacy event report and apply a change nobody made, on a
    // save that changed nothing. `readCoHosts` is the one place that decides what a row
    // means, so it is the one place this may ask.
    const differs =
      column === "coHosts"
        ? !sameValue(readCoHosts(before), readCoHosts(after))
        : !sameValue(before[column], after[column]);
    if (differs) rowChanges[column] = after[column];
  }
  // The cover's crop is a window on its picture (§709): the two travel together, so a crop moved on
  // this date never lands on another date's own picture, nor on a date with none (the CHECK refuses that).
  if ("coverMediaAssetId" in rowChanges || "coverCrop" in rowChanges) {
    rowChanges.coverMediaAssetId = after.coverMediaAssetId;
    rowChanges.coverCrop = after.coverCrop;
  }
  const timeChanges = SERIES_TIME_COLUMNS.filter((column) => !sameValue(before[column], after[column]));
  const scheduleChanged = !sameValue(before.scheduleItems, after.scheduleItems);
  const translationChanges = input.translationsAfter.flatMap((saved) => {
    const was = input.translationsBefore.find((row) => row.id === saved.id);
    if (!was) return [];
    const changes: Partial<Record<(typeof SERIES_TRANSLATION_COLUMNS)[number], unknown>> = {};
    for (const column of SERIES_TRANSLATION_COLUMNS) {
      if (!sameValue(was[column], saved[column])) changes[column] = saved[column];
    }
    return Object.keys(changes).length > 0 ? [{ locale: saved.locale, changes }] : [];
  });
  /*
    The place (§362), compared by what each language's page shows — its own name, else the event's,
    the address folded in — and not column by column. The first save of an older event writes the
    event's name onto both rows and folds its address into the name: the columns change, the place
    does not, and nothing travels, so a date moved to another place on its own keeps it. A language
    whose place did move sends its name to every date the save reaches; the Romanian one takes the
    event's own meeting point with it (`events.location_name`, the address now folded in).
  */
  const shownBefore = placesShown(before, input.translationsBefore);
  const shownAfter = placesShown(after, input.translationsAfter);
  const placeMoved = routing.locales.filter((locale) => shownBefore[locale] !== shownAfter[locale]);
  const movedNames: PlaceNames = Object.fromEntries(
    placeMoved.map((locale) => [locale, input.translationsAfter.find((row) => row.locale === locale)?.locationName ?? null]),
  );
  // «Locul, pe scurt» (migration `0181`) travels the same way: a language whose short place changed sends it to every date.
  const shortMoved = shortPlaceMoved(input.translationsBefore, input.translationsAfter);
  const movedShorts: PlaceNames = Object.fromEntries(
    shortMoved.map((locale) => [locale, input.translationsAfter.find((row) => row.locale === locale)?.locationShort ?? null]),
  );
  if (
    Object.keys(rowChanges).length === 0 &&
    timeChanges.length === 0 &&
    !scheduleChanged &&
    translationChanges.length === 0 &&
    placeMoved.length === 0 &&
    shortMoved.length === 0 &&
    !input.discountNoteCleared
  ) {
    return { applied: 0, offered: 0, dates, holds };
  }

  // The series is the source and every date made from it; "following" is by the day this
  // date had before the save, so moving it does not change which dates follow; ticked dates
  // are those and no other, whatever else the list carried.
  const chosen = typeof input.scope === "object" ? input.scope.ids.filter((id) => id !== before.id) : null;
  if (chosen && chosen.length === 0) return { applied: 0, offered: 0, dates, holds };
  const members = await tx
    .select()
    .from(events)
    .where(
      and(
        or(eq(events.id, sourceId), eq(events.repeatOf, sourceId)),
        ne(events.id, before.id),
        input.scope === "following" ? gt(events.startsAt, before.startsAt) : undefined,
        chosen ? inArray(events.id, chosen) : undefined,
      ),
    );

  /*
    Only members whose own post-propagation state is not `EXTERNAL` + `PAID` lose the note
    (`DECISIONS.md` §395) — `input.discountNoteCleared` says the *saved* date moved off that
    combination, not every sibling: a sibling that is `EXTERNAL` + `PAID` on its own and whose
    mode/cost this save never touches keeps its note. Ahead of the per-member loop below, so a
    date whose only change is this one still reads correctly if that loop later touches it too.
  */
  if (input.discountNoteCleared && members.length > 0) {
    const toClear = members.filter(
      (member) =>
        !costPaidToExternalOrganizer({
          registrationMode: (rowChanges.registrationMode as EditableEvent["registrationMode"] | undefined) ?? member.registrationMode,
          costType: (rowChanges.costType as EditableEvent["costType"] | undefined) ?? member.costType,
        }),
    );
    if (toClear.length > 0) {
      await tx.update(eventTranslations).set({ discountNote: null }).where(
        inArray(
          eventTranslations.eventId,
          toClear.map((member) => member.id),
        ),
      );
    }
  }

  const zone = after.timezone;
  let applied = 0;
  let offered = 0;
  const gpxReplaced: string[] = [];
  for (const member of members) {
    const days = Math.round((wallDay(member.startsAt, zone) - wallDay(before.startsAt, zone)) / 86_400_000);
    const shift = (date: Date | null) => (date ? addWallClockInterval(date, zone, { days }) : null);
    const changes: Partial<typeof events.$inferInsert> = { ...(rowChanges as Partial<typeof events.$inferInsert>) };
    for (const column of timeChanges) {
      if (column === "startsAt") changes.startsAt = addWallClockInterval(after.startsAt, zone, { days });
      else changes[column] = shift(after[column]);
    }
    if (scheduleChanged) {
      changes.scheduleItems = after.scheduleItems ? shiftScheduleItems(readScheduleItems(after.scheduleItems), zone, { days }) : null;
    }
    if (movedNames.ro !== undefined) {
      changes.locationName = after.locationName;
      changes.locationAddress = after.locationAddress;
    }

    /*
      «Numerele listei ascunse încep de la» on this date (§647): the saved date's judgement is not this
      one's — a date may hold its own places (a supplementary one, §642) or its own spares (§444). So a
      save that carries the switch, the start, the first number or the places is judged against this
      date's row as the save leaves it, by the same rule (moved, or not judged), the spares read under
      this date's lock; a refusal names the date and, thrown in the save's transaction, writes nothing.
    */
    if (HIDDEN_LIST_NUMBER_KEYS.some((key) => changes[key] !== undefined)) {
      const judged = hiddenListNumbersToJudge(
        {
          hiddenListEnabled: changes.hiddenListEnabled ?? member.hiddenListEnabled,
          hiddenListBibStart: changes.hiddenListBibStart === undefined ? member.hiddenListBibStart : changes.hiddenListBibStart,
          bibStartNumber: changes.bibStartNumber ?? member.bibStartNumber,
          capacity: changes.capacity === undefined ? member.capacity : changes.capacity,
        },
        member,
      );
      if (judged) {
        assertHiddenListNumbers(judged, await lockEventForCapacity(tx, member.id), { date: toWallTimeInput(member.startsAt, zone).slice(0, 10), named: true });
      }
    }

    /*
      This date's places (§914): a cap lifted here keeps nothing for the club, and the places kept are judged against
      this date's own capacity as the save leaves it — a date they would not fit refuses the save, named. The count
      under this date's lock is the one the refusal and the history read.
    */
    const memberDate = toWallTimeInput(member.startsAt, zone).slice(0, 10);
    // Nothing is kept on a date without places, whichever of the two numbers this save carries there.
    const memberCapacity = changes.capacity === undefined ? member.capacity : changes.capacity;
    if (memberCapacity === null && (changes.capacity === null || "placesKeptForClub" in changes)) changes.placesKeptForClub = 0;
    const placesChange = "capacity" in changes || "placesKeptForClub" in changes;
    const memberPlaces = {
      capacity: changes.capacity === undefined ? member.capacity : changes.capacity,
      placesKeptForClub: changes.placesKeptForClub ?? member.placesKeptForClub,
    };
    if (placesChange) assertPlacesKeptWithin(memberPlaces.capacity, memberPlaces.placesKeptForClub, memberDate);
    let memberOccupied = 0;
    if (typeof changes.capacity === "number" || (placesChange && placesMoved(member, memberPlaces))) {
      await lockEventForCapacity(tx, member.id);
      const counts = await countOccupied(tx, member.id, now);
      memberOccupied = computeOccupied(counts);
      if (typeof changes.capacity === "number" && changes.capacity < memberOccupied) {
        throw new CapacityBelowTakenError(changes.capacity, counts, memberDate);
      }
    }

    // A date that held a GPX of its own loses the file this save writes over it (§718): its key is
    // handed back, so the store lets it go once no date names it any more.
    if ("routeGpx" in changes) {
      const replaced = routeGpxKeyOf(member.routeGpx);
      if (replaced !== null && replaced !== routeGpxKeyOf(changes.routeGpx)) gpxReplaced.push(replaced);
    }
    // Read before anything is written to this date, only when a notice needs to compare (§331).
    const memberTranslationsBefore = input.collect ? await listTranslationsForEvent(tx, member.id) : [];
    let touched = false;
    // A place moved in one language only still takes the date's version: the names are the
    // event's, guarded by the event row's version (`writePlaceNames`); the short place too.
    if (Object.keys(changes).length > 0 || placeMoved.length > 0 || shortMoved.length > 0) {
      const [rewritten] = await tx
        .update(events)
        .set({
          ...changes,
          // This date's own memory of the alert goes with its old N (§906), as on the saved date.
          ...placesAlertRearmed(changes.placesAlertAt, member.placesAlertAt),
          version: sql`${events.version} + 1`,
          updatedAt: now,
          updatedByStaffUserId: input.actor.id,
        })
        .where(eq(events.id, member.id))
        .returning({ version: events.version });
      touched = true;
      if (input.checkpointsHold) {
        const written = { ...member, ...changes, id: member.id } as EditableEvent;
        await input.checkpointsHold(written, toWallTimeInput(written.startsAt, zone).slice(0, 10));
      }
      if (changes.waitlistAutoOffer !== undefined) {
        await auditWaitlistAutoOffer(tx, input.actor, member, { id: member.id, waitlistAutoOffer: changes.waitlistAutoOffer }, now);
      }
      // The registration controls (§906): each change on the trail, from → to, who and when.
      await auditRegistrationControls(tx, input.actor, member, changes, now);
      if (changes.waitlistCountPublic !== undefined) {
        await auditWaitlistCountPublic(tx, input.actor, member, { id: member.id, waitlistCountPublic: changes.waitlistCountPublic }, now);
      }
      await auditHiddenList(tx, input.actor, member, { ...hiddenListOf(member), ...hiddenListChanges(changes), id: member.id }, now);
      if (changes.publicListClub !== undefined) {
        await auditPublicListClub(tx, input.actor, member, { id: member.id, publicListClub: changes.publicListClub }, now);
      }
      if (changes.coverMediaAssetId !== undefined) {
        await auditCover(tx, input.actor, member, { id: member.id, coverMediaAssetId: changes.coverMediaAssetId, coverCrop: changes.coverCrop ?? null }, now);
      }
      // This date's holds follow its own window and start as the save leaves them (§665).
      holds.push(
        await moveWindowHolds(tx, {
          actorStaffUserId: input.actor.id,
          before: member,
          after: { ...member, ...changes, id: member.id },
          now,
          deadlines: input.deadlines,
          sendEmail: input.windowSendEmail,
        }),
      );
      // Each date has its own queue, checked against its own places (§147): the new capacity
      // is the source's, the raise is measured against what this date had, and the status is
      // this date's as it now stands — a cancelled date offers nothing.
      // The site's places grow by the places kept for the club too, when fewer are kept (§914).
      const memberOffered =
        placesChange &&
        capacityRaised(member, {
          eventStatus: changes.eventStatus ?? member.eventStatus,
          registrationMode: changes.registrationMode ?? member.registrationMode,
          ...memberPlaces,
        })
          ? await offerRaisedCapacity(tx, member.id, now, input.deadlines)
          : 0;
      offered += memberOffered;
      // «Istoric capacitate» (§914): this date's own row, from what it had, after its own offers.
      if (placesChange) {
        await auditPlacesChange(tx, {
          actorStaffUserId: input.actor.id,
          before: member,
          after: { id: member.id, ...memberPlaces, version: rewritten?.version ?? member.version + 1 },
          via: "series",
          occupied: memberOccupied,
          offered: memberOffered,
          reason: input.placesChangeReason,
          now,
        });
      }
    }
    if (translationChanges.length > 0) {
      const memberTranslations = await listTranslationsForEvent(tx, member.id);
      for (const { locale, changes: words } of translationChanges) {
        const target = memberTranslations.find((row) => row.locale === locale);
        if (!target) continue;
        await tx
          .update(eventTranslations)
          .set({ ...(words as Partial<typeof eventTranslations.$inferInsert>), version: sql`${eventTranslations.version} + 1`, updatedAt: now })
          .where(eq(eventTranslations.id, target.id));
        touched = true;
      }
    }
    if (placeMoved.length > 0 || shortMoved.length > 0) {
      await writePlaceNames(tx, member.id, movedNames, movedShorts);
      touched = true;
    }
    if (touched) {
      applied += 1;
      if (input.collect) {
        const [written] = await tx.select().from(events).where(eq(events.id, member.id)).limit(1);
        if (written) {
          dates.push({
            before: member,
            after: written,
            translationsBefore: memberTranslationsBefore,
            translationsAfter: await listTranslationsForEvent(tx, member.id),
          });
        }
      }
    }
  }
  return { applied, offered, dates, holds, gpxReplaced };
}

/**
 * The trail of «Locurile din lista de așteptare se alocă automat» (§615): who switched it, on which
 * date, from and to — written in the save's transaction, only when the value moved. Switching the
 * offers on offers nothing by itself: the next place freed or added goes to the line.
 */
async function auditWaitlistAutoOffer<T extends Record<string, unknown>>(
  tx: Database<T> | Transaction<T>,
  actor: Actor,
  before: { id: string; waitlistAutoOffer: boolean },
  after: { id: string; waitlistAutoOffer: boolean },
  now: Date,
): Promise<void> {
  if (before.waitlistAutoOffer === after.waitlistAutoOffer) return;
  await recordAuditEvent(tx, {
    actorStaffUserId: actor.id,
    action: "event.waitlist_auto_offer_changed",
    entityType: "event",
    entityId: after.id,
    metadata: { from: before.waitlistAutoOffer, to: after.waitlistAutoOffer },
    now,
  });
}

/**
 * The trail of the registration controls (§906): «Înscrieri publice deschise», «Locurile libere le dau doar eu» and
 * «Anunță-mă când rămân N locuri» — who changed which, on which date, from and to, in the save's transaction, only
 * for a value that moved. Each decides who may enter or who is told, so the trail says who decided it.
 */
async function auditRegistrationControls<T extends Record<string, unknown>>(
  tx: Database<T> | Transaction<T>,
  actor: Actor,
  before: { id: string; publicRegistrationOpen: boolean; freePlacesByOfferOnly: boolean; placesAlertAt: number | null; releaseUnsignedAtDeadline?: boolean },
  changes: { publicRegistrationOpen?: boolean; freePlacesByOfferOnly?: boolean; placesAlertAt?: number | null; releaseUnsignedAtDeadline?: boolean },
  now: Date,
): Promise<void> {
  const moved = [
    { action: "event.public_registration_changed" as const, from: before.publicRegistrationOpen, to: changes.publicRegistrationOpen },
    { action: "event.free_places_by_offer_only_changed" as const, from: before.freePlacesByOfferOnly, to: changes.freePlacesByOfferOnly },
    { action: "event.places_alert_changed" as const, from: before.placesAlertAt, to: changes.placesAlertAt },
    // «Eliberează singur locurile nesemnate la termen» (§914): who switched the deadline's release, and when.
    { action: "event.release_unsigned_changed" as const, from: before.releaseUnsignedAtDeadline ?? false, to: changes.releaseUnsignedAtDeadline },
  ];
  for (const { action, from, to } of moved) {
    if (to === undefined || to === from) continue;
    await recordAuditEvent(tx, { actorStaffUserId: actor.id, action, entityType: "event", entityId: before.id, metadata: { from, to }, now });
  }
}

/**
 * «Anunță-mă când rămân N locuri» moved (§906): what the alert already said belongs to the old N, so a new N starts
 * a fresh crossing — a raised N is told at the next allocator write that finds the free places at or under it, and
 * not only after they climb back above the old one. Only a value that moved: a save that posts the same N keeps the
 * memory, so saving the editor never sends the same alert twice. Every save path writes it with the N, in the same row.
 */
function placesAlertRearmed(posted: number | null | undefined, stored: number | null): { placesAlertSent?: null } {
  return posted === undefined || posted === stored ? {} : { placesAlertSent: null };
}

/**
 * The trail of «Arată public câți așteaptă» (§634): who switched it, on which date, from and to — in the
 * save's transaction, only when the value moved. A display switch, but one over what the public is told
 * about the line, so the trail says who decided it.
 */
async function auditWaitlistCountPublic<T extends Record<string, unknown>>(
  tx: Database<T> | Transaction<T>,
  actor: Actor,
  before: { id: string; waitlistCountPublic: boolean },
  after: { id: string; waitlistCountPublic: boolean },
  now: Date,
): Promise<void> {
  if (before.waitlistCountPublic === after.waitlistCountPublic) return;
  await recordAuditEvent(tx, {
    actorStaffUserId: actor.id,
    action: "event.waitlist_count_public_changed",
    entityType: "event",
    entityId: after.id,
    metadata: { from: before.waitlistCountPublic, to: after.waitlistCountPublic },
    now,
  });
}

/**
 * The trail of «Clubul pe lista publică» (§753): who changed what the public list's «Club» column says, on
 * which date, from and to — in the save's transaction, only when the value moved. A display setting, but
 * one over what the public is told about a person, so the trail says who decided it.
 */
async function auditPublicListClub<T extends Record<string, unknown>>(
  tx: Database<T> | Transaction<T>,
  actor: Actor,
  before: { id: string; publicListClub: PublicListClub },
  after: { id: string; publicListClub: PublicListClub },
  now: Date,
): Promise<void> {
  if (before.publicListClub === after.publicListClub) return;
  await recordAuditEvent(tx, {
    actorStaffUserId: actor.id,
    action: "event.public_list_club_changed",
    entityType: "event",
    entityId: after.id,
    metadata: { from: before.publicListClub, to: after.publicListClub },
    now,
  });
}

/**
 * The trail of «Copertă» (the facelift's phase 2, §709): who set, changed or removed an event's cover,
 * on which date, from which picture to which (ids, never a file name), and whether the new one is
 * cropped — in the save's transaction, only when the picture or its crop moved. A cover is the face of
 * the event on every card, so the trail says who chose it; a picture stays where the pictures page
 * shows it, «folosită la» the event.
 */
async function auditCover<T extends Record<string, unknown>>(
  tx: Database<T> | Transaction<T>,
  actor: Actor,
  before: { coverMediaAssetId: string | null; coverCrop: unknown } | null,
  after: { id: string; coverMediaAssetId: string | null; coverCrop: unknown },
  now: Date,
): Promise<void> {
  const from = before?.coverMediaAssetId ?? null;
  if (from === after.coverMediaAssetId && sameValue(before?.coverCrop ?? null, after.coverCrop ?? null)) return;
  await recordAuditEvent(tx, {
    actorStaffUserId: actor.id,
    action: "event.cover_changed",
    entityType: "event",
    entityId: after.id,
    metadata: { from, to: after.coverMediaAssetId, cropped: after.coverCrop !== null && after.coverCrop !== undefined },
    now,
  });
}

/**
 * A cover's id must name a stored picture, never a film's poster (§485) — the shop's rule (§705),
 * asked only when the save moves the picture: an unchanged cover is not read again. Before the
 * transaction, like every other refusal of a save.
 */
async function assertStoredCover<T extends Record<string, unknown>>(
  db: Database<T>,
  fields: Pick<EventFieldsInput, "coverAssetId" | "coverCrop">,
  current: { coverMediaAssetId: string | null } | null,
): Promise<void> {
  const posted = postedCover(fields);
  if (!posted?.coverMediaAssetId || posted.coverMediaAssetId === current?.coverMediaAssetId) return;
  if (!(await findCoverPicture(db, posted.coverMediaAssetId))) {
    throw new DomainError("VALIDATION_ERROR", "the cover: the picture is not a stored picture", ["coverAssetId"]);
  }
}

/**
 * A GPX of «Traseul» (§718) posted with a save must be this environment's — a key another
 * environment's upload wrote is a file this site cannot serve. Asked only when the save moves the
 * file: an unchanged one is not read again.
 */
function assertRouteGpxOfThisEnvironment(fields: Pick<EventFieldsInput, "routeGpx">, current: { routeGpx: unknown } | null): void {
  const posted = fields.routeGpx;
  if (!posted || posted.key === routeGpxKeyOf(current?.routeGpx)) return;
  if (readPostedRouteGpx(JSON.stringify(posted), env.APP_ENV) === undefined) {
    throw new DomainError("VALIDATION_ERROR", "the GPX file: upload it again", ["routeGpx"]);
  }
}

/**
 * The GPX objects a committed save or erase let go of (§718), deleted when no event row names them
 * any more. Best effort and after the commit: a store having a bad minute leaves a file nobody
 * links to, never a page linking to a file that is gone; and a store that is not configured has
 * nothing to delete.
 */
async function releaseRouteGpxAfterCommit<T extends Record<string, unknown>>(db: Database<T>, keys: readonly (string | null)[]): Promise<void> {
  if (!isStorageConfigured() || keys.every((key) => key === null)) return;
  await releaseRouteGpx(db, getStorage(), keys).catch(() => undefined);
}

/** The four «Lista ascunsă» columns of a row (§647), as the trail compares them. */
type HiddenListColumns = {
  hiddenListEnabled: boolean;
  hiddenListBibStart: number | null;
  participantCountPublic: boolean;
  hiddenListCounted: boolean;
  hiddenListPublic: boolean;
};

function hiddenListOf(row: HiddenListColumns): HiddenListColumns {
  return {
    hiddenListEnabled: row.hiddenListEnabled,
    hiddenListBibStart: row.hiddenListBibStart,
    participantCountPublic: row.participantCountPublic,
    hiddenListCounted: row.hiddenListCounted,
    hiddenListPublic: row.hiddenListPublic,
  };
}

/** Of a scoped save's changes, the «Lista ascunsă» columns it carries to a date (§647). */
function hiddenListChanges(changes: Partial<HiddenListColumns>): Partial<HiddenListColumns> {
  const out: Partial<HiddenListColumns> = {};
  if (changes.hiddenListEnabled !== undefined) out.hiddenListEnabled = changes.hiddenListEnabled;
  if (changes.hiddenListBibStart !== undefined) out.hiddenListBibStart = changes.hiddenListBibStart;
  if (changes.participantCountPublic !== undefined) out.participantCountPublic = changes.participantCountPublic;
  if (changes.hiddenListCounted !== undefined) out.hiddenListCounted = changes.hiddenListCounted;
  if (changes.hiddenListPublic !== undefined) out.hiddenListPublic = changes.hiddenListPublic;
  return out;
}

/**
 * The «Lista ascunsă» group's three columns (§647), audited as `event.hidden_list_changed`; «Arată public
 * numărătoarea» acts on every event, so it has its own action, `event.participant_count_public_changed`,
 * and an event that never uses the hidden list does not read in its trail as if the hidden list had moved.
 */
const HIDDEN_LIST_GROUP: ReadonlyArray<keyof HiddenListColumns> = ["hiddenListEnabled", "hiddenListBibStart", "hiddenListCounted", "hiddenListPublic"];

/**
 * The trail of «Lista ascunsă» and «Arată public numărătoarea» (§647): who changed the event's switch, the
 * hidden list's first number, «Numără și lista ascunsă» or the public count's tick, on which date, from
 * and to — one row per action for a save that moved any of its columns, in the save's transaction. The
 * switch decides who may be seated beyond the announced places, and the ticks what the public is told,
 * so the trail says who decided them.
 */
async function auditHiddenList<T extends Record<string, unknown>>(
  tx: Database<T> | Transaction<T>,
  actor: Actor,
  before: HiddenListColumns & { id: string },
  after: HiddenListColumns & { id: string },
  now: Date,
): Promise<void> {
  const from = hiddenListOf(before);
  const to = hiddenListOf(after);
  const trails = [
    { action: "event.hidden_list_changed" as const, keys: HIDDEN_LIST_GROUP },
    { action: "event.participant_count_public_changed" as const, keys: ["participantCountPublic"] as ReadonlyArray<keyof HiddenListColumns> },
  ];
  for (const { action, keys } of trails) {
    const moved = keys.filter((key) => from[key] !== to[key]);
    if (moved.length === 0) continue;
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action,
      entityType: "event",
      entityId: after.id,
      metadata: {
        from: Object.fromEntries(moved.map((key) => [key, from[key]])),
        to: Object.fromEntries(moved.map((key) => [key, to[key]])),
      },
      now,
    });
  }
}

/** The columns whose change a series' other dates are judged on (§647, `applyToSeries`). */
const HIDDEN_LIST_NUMBER_KEYS = ["hiddenListEnabled", "hiddenListBibStart", "bibStartNumber", "capacity"] as const;

/** The event's columns «Numerele listei ascunse încep de la» is judged against (§647). */
type HiddenListNumbersRow = {
  hiddenListEnabled: boolean;
  hiddenListBibStart: number | null;
  bibStartNumber: number;
  capacity: number | null;
};

/**
 * The hidden list's series as this save leaves it — each column as posted, or as stored when the
 * caller did not post the group — and whether the save moves anything it is judged on (§647): the
 * hidden start, the switch turned on, the race's first number or its places. A save that moves none
 * of them is not judged: «Trimite-i oferta» adds a place without a save (§642) and can carry the
 * race's series up to a hidden start set just above it, and the event's every later save must not be
 * refused for a start nobody touched. A new event (`before` null) is always judged.
 */
function hiddenListNumbersToJudge(
  fields: Pick<EventFieldsInput, "hiddenListEnabled" | "hiddenListBibStart" | "bibStartNumber" | "capacity">,
  before: HiddenListNumbersRow | null,
): HiddenListNumbersRow | null {
  const after: HiddenListNumbersRow = {
    hiddenListEnabled: fields.hiddenListEnabled ?? before?.hiddenListEnabled ?? false,
    hiddenListBibStart: fields.hiddenListBibStart === undefined ? (before?.hiddenListBibStart ?? null) : fields.hiddenListBibStart,
    bibStartNumber: fields.bibStartNumber,
    capacity: fields.capacity,
  };
  if (!after.hiddenListEnabled || after.hiddenListBibStart === null) return null;
  if (before === null) return after;
  const moved =
    !before.hiddenListEnabled ||
    before.hiddenListBibStart !== after.hiddenListBibStart ||
    before.bibStartNumber !== after.bibStartNumber ||
    before.capacity !== after.capacity;
  return moved ? after : null;
}

/**
 * «Numerele listei ascunse încep de la» (§647), judged only when `hiddenListNumbersToJudge` says the
 * save moves it: a start inside the race's series (`fields.ts#hiddenListBandIssue`), or a series that
 * would hold any of the desk's reserved spares (§444). The spares are the event row's, written only by
 * the print, so they are read from `locked` — the row as `lockEventForCapacity` returned it inside the
 * save's transaction, so a print committing between the editor's read and this write cannot reserve
 * numbers inside the series being saved. The series is the one the draw uses (`bibs.ts#seriesBounds`):
 * from the start up to the race's first number less one when it sits below it, otherwise up to the
 * ceiling — so a start below a spare band that sits above the race is refused too, not only one inside
 * it. Each refusal names the box, so the editor points at it rather than only «Verifică datele introduse».
 * `on` is the date judged when it is not the one saved — another date of a series a scoped save reaches
 * (`applyToSeries`), or a date a copy makes (`assertCopiedHiddenList`) — and the log names it. The
 * refusal is a `HiddenListNumbersError`, whose marker the action turns into a sentence naming the box;
 * it names the date too when `on.named` — another date of the series, whose own places or spares refused
 * it. A copy's date is not named: it is refused by the source's settings, which is where the box is.
 */
function assertHiddenListNumbers(
  series: HiddenListNumbersRow,
  locked: { walkInBibStart: number | null; walkInBibCount: number | null } | null,
  on?: { date: string; named: boolean },
): void {
  const where = on ? ` on ${on.date}` : "";
  const date = on?.named ? on.date : null;
  const band = hiddenListBandIssue(series);
  if (band !== null) throw new HiddenListNumbersError(HIDDEN_LIST_IN_RACE_SERIES, `hiddenListBibStart: ${band}${where}`, date);
  const start = series.hiddenListBibStart;
  if (start === null || !locked) return;
  if (locked.walkInBibStart === null || locked.walkInBibCount === null || locked.walkInBibCount <= 0) return;
  const first = locked.walkInBibStart;
  const last = first + locked.walkInBibCount - 1;
  const bounds = seriesBounds({ start: series.bibStartNumber, hiddenStart: start }, "hidden");
  if (bounds.from <= last && first <= bounds.to) {
    throw new HiddenListNumbersError(
      HIDDEN_LIST_ON_SPARES,
      `hiddenListBibStart: the hidden list's numbers may not run into the desk's spare numbers (${first}–${last})${where}`,
      date,
    );
  }
}

/**
 * A copy's hidden list (§647): a duplicate and every date a series makes carry the source's switch, start,
 * places and first number (`copiedEventValues`) and none of its spares, so only the band is judged — but
 * judged, since «Trimite-i oferta» can have carried the source's places up to a start set just above them
 * (§642), and a copy would then be born with a hidden series inside its race's. Refused naming the date,
 * before anything is written.
 */
function assertCopiedHiddenList(source: HiddenListNumbersRow, startsAt: Date, zone: string): void {
  const series = hiddenListNumbersToJudge(source, null);
  if (series) assertHiddenListNumbers(series, null, { date: toWallTimeInput(startsAt, zone).slice(0, 10), named: false });
}

/**
 * Whether a save gave the event more places than it had: a higher number, or the cap lifted —
 * on an event that will run. A race cancelled and widened in the same press offers nothing:
 * the offer's link would only answer that the event is cancelled (§147).
 *
 * «Locuri păstrate pentru club» (§914): the site's places grow too when fewer are kept — the waiting list's automatic
 * offers fill places up to `capacity − K` (`fillAvailableSpots`), so a lowered K hands the line what it frees, as a
 * raised capacity does. A raise that only widens the club's reserve offers nothing: the fill finds no room of the site's.
 */
function capacityRaised(
  before: { capacity: number | null; placesKeptForClub?: number },
  after: { eventStatus: EditableEvent["eventStatus"]; registrationMode: EditableEvent["registrationMode"]; capacity: number | null; placesKeptForClub?: number },
): boolean {
  if (after.eventStatus !== "SCHEDULED" || after.registrationMode !== "INTERNAL") return false;
  if (after.capacity === null) return before.capacity !== null;
  if (before.capacity === null) return false;
  return after.capacity > before.capacity || keptOf(after) < keptOf(before);
}

/**
 * The places a raised capacity adds, offered to the waiting list at once (§147, BR-REQ-034-02
 * criterion 5) — inside the save's own transaction, so the new number and the offers it makes
 * commit together or not at all, and after the event row is locked, the serialization point
 * every capacity-changing decision takes (AGENTS.md §10.6). `fillAvailableSpots` is the one
 * thing that offers; this only asks it, with the row as it now stands. Returns the offers made.
 * `deadlines` is the club's setting, read by the caller before its transaction (§377), so nothing
 * here reads `platform_settings` while the event row is locked.
 */
async function offerRaisedCapacity<T extends Record<string, unknown>>(
  tx: Transaction<T>,
  eventId: string,
  now: Date,
  deadlines: Deadlines,
): Promise<number> {
  const event = await lockEventForCapacity(tx, eventId);
  if (!event) return 0;
  return fillAvailableSpots(
    tx,
    {
      id: event.id,
      eventStatus: event.eventStatus,
      registrationMode: event.registrationMode,
      startsAt: event.startsAt,
      registrationOpensAt: event.registrationOpensAt,
      registrationOpensSoon: event.registrationOpensSoon,
      registrationClosesAt: event.registrationClosesAt,
      confirmationOpensDaysBefore: event.confirmationOpensDaysBefore,
      confirmationDeadlineDaysBefore: event.confirmationDeadlineDaysBefore,
      capacity: event.capacity,
      raceId: event.raceId,
      publishedAt: event.publishedAt,
    },
    now,
    deadlines,
  );
}

/**
 * The editor's single save: the event row and every language, in one transaction
 * (BR-REQ-051-01).
 *
 * Six forms and two save buttons were what this replaced, and the reason for the change is not
 * tidiness — it is that "save the settings, then save Romanian, then save English" is three
 * chances to lose an edit, three version guards a person has to reason about separately, and
 * two of them silently stale the moment the first one succeeds. One transaction has one answer:
 * everything is written, or a CONFLICT is raised and nothing is.
 *
 * The version guards do not change. Each row still carries the version its panel was rendered
 * from, `updateEventWithVersionGuard` and `updateTranslationWithVersionGuard` are the same two
 * statements as before, and a stale version on *any* of them throws inside the transaction —
 * which rolls back the rest. That is stricter than the old behaviour and deliberately so: half a
 * save is exactly the state criterion 5 exists to prevent.
 */
export async function saveEventAndTranslations<T extends Record<string, unknown>>(
  db: Database<T>,
  input: SaveEventAndTranslationsInput,
): Promise<{ appliedTo: number; offered: number; placeAnnounced: boolean; holdsMoved: WindowHoldsMoved; raffleChanged: boolean; notice?: EventNoticeOutcome }> {
  const now = input.now ?? new Date();

  const [current] = await db.select().from(events).where(eq(events.id, input.eventId)).limit(1);
  if (!current) throw new DomainError("NOT_FOUND", "no such event");

  const existingTranslations = await listTranslationsForEvent(db, input.eventId);

  // Parsed and checked before the transaction opens, so a malformed form never holds a row lock
  // while the organizer's browser is told what is wrong with it.
  const parsedEventFields =
    input.fields === undefined ? undefined : normalizeForMode(normalizeForType(parseOrThrow(eventFieldsSchema, ignoreHiddenFields(input.fields))));
  if (parsedEventFields) {
    if (!canEditEventFields(input.actor.role)) {
      throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not edit event details`);
    }
    await assertCoherentRegistrationBlock(db, parsedEventFields, now);
    await assertDateToBeAnnouncedAllowed(db, parsedEventFields, current);
    await assertStoredCover(db, parsedEventFields, current);
    assertRouteGpxOfThisEnvironment(parsedEventFields, current);
    // «Locuri păstrate pentru club» (§914) within the places, the row's own number when the box was not posted.
    assertPlacesKeptWithin(parsedEventFields.capacity, placesAfterSave(parsedEventFields, current).placesKeptForClub);
  }
  const times = parsedEventFields ? resolveTimes(parsedEventFields, switchesAfterSave(parsedEventFields, current)) : undefined;
  // The notice and the cancellation's reason, refused here like any other box (§331, §315).
  const request = readNoticeRequest(input.actor, current, parsedEventFields?.eventStatus, input.notice, input.cancellation);
  /*
    Every translation's YouTube posters, fetched before the transaction opens (`DECISIONS.md`
    §403): `applyTranslationSave` runs inside the transaction below, behind `lockEventForCapacity`
    — the serialization point every registration takes — and fetches nothing itself. Who may
    write each text is asked first, so nobody's save fetches a poster for a text it may not change.
  */
  for (const submitted of input.translations) {
    const existing = existingTranslations.find((row) => row.id === submitted.translationId);
    if (existing) assertMayEdit(input.actor, current, existing);
  }
  const enrichedTranslations = await Promise.all(
    input.translations.map(async (submitted) => ({
      ...submitted,
      fields: await attachPostersToPostedTexts(db, submitted.fields, { now, fetchImpl: input.fetchImpl }),
    })),
  );
  /*
    The club's deadlines the offers of a raised capacity are made with (§377), read here, before the
    transaction: inside it the event row is locked, and a stale memo would otherwise read
    `platform_settings` while that lock is held.
  */
  const deadlines = await currentDeadlines(db);
  /*
    The saved «Puncte pe traseu» are held to the card's rules again against the event as this save
    leaves it (§757) — a moved start or gun, a shorter «Timp limită», a shorter route or another GPX —
    inside the transaction. The GPX's length they are measured against when no distance is typed is
    read here, before the transaction opens and its lock is taken (§403).
  */
  const checkCheckpoints = parsedEventFields !== undefined && !input.checkpointsReplaced;
  const gpxKeyAfter = parsedEventFields?.routeGpx === undefined ? routeGpxKeyOf(current.routeGpx) : (parsedEventFields.routeGpx?.key ?? null);
  const gpxMetersAfter =
    checkCheckpoints && parsedEventFields && !hasTypedDistance(parsedEventFields) && (await listCheckpoints(db, input.eventId)).length > 0
      ? ((await loadGpxWaypoints(gpxKeyAfter))?.trackMeters ?? null)
      : null;
  // A date's GPX length is known only for the file read above; another file's leaves the kilometre rule unapplied, never guessed.
  const gpxMetersOf = (routeGpx: unknown) => (routeGpxKeyOf(routeGpx) === gpxKeyAfter ? gpxMetersAfter : null);

  // The GPX keys a series save wrote over on the other dates (§718), released after the commit.
  const seriesGpxKeys: string[] = [];
  const outcome = await db.transaction(async (tx) => {
    let savedEvent: EditableEvent = current;
    const savedTranslations: EditableTranslation[] = [];
    // The place's name in each language, when the event's fields are part of this save (§362) —
    // an older event's English following its Romanian when only the Romanian moved, unless the
    // editor's box did that on the screen already and the organizer saw what it holds.
    const posted: PlaceNames = parsedEventFields ? placeNamesFrom(parsedEventFields) : {};
    const names: PlaceNames = input.placeNamesAsTyped ? posted : namesAfterSave(current, existingTranslations, posted);
    const shorts: PlaceNames = parsedEventFields ? placeShortsFrom(parsedEventFields) : {};
    // Set true when `clearDiscountNoteIfNotAllowed` below actually nulled the note in the
    // database — read by `translationsAfter` further down, since the in-memory rows loaded
    // before this transaction do not see that write on their own.
    let discountNoteCleared = false;
    // What the window's move did to the holds of every date this save wrote (§665).
    const holdMoves: WindowHoldsMoved[] = [];
    // The places taken when this save moved the places (§914), for «Istoric capacitate».
    let occupiedAtSave = 0;
    if (parsedEventFields && times) {
      // Under the event lock, on an uncapped event too, so the spares it reads are the ones in force (§647).
      const hiddenListNumbers = hiddenListNumbersToJudge(parsedEventFields, current);
      if (hiddenListNumbers) assertHiddenListNumbers(hiddenListNumbers, await lockEventForCapacity(tx, input.eventId));
      await assertNobodyRegisteredForUndated(tx, parsedEventFields, current);
      await assertReplacement(tx, parsedEventFields, input.eventId);
      /**
       * Lowering capacity below the places already taken is refused (AGENTS.md §10.6,
       * BR-REQ-034-02 criterion 3). The event row is locked first — the serialization point
       * every allocation takes — so a confirmation landing between the count and the write
       * waits behind this save instead of slipping past it; the version guard alone would
       * only catch another *save*.
       */
      /*
        …and refused with the allocator's own counts (§914), so the editor says how many are taken and by what. Counted
        under the same lock whenever the places move — the capacity or the places kept for the club, a cap lifted
        included — for «Istoric capacitate»'s row.
      */
      if (parsedEventFields.capacity !== null || placesMoved(current, placesAfterSave(parsedEventFields, current))) {
        await lockEventForCapacity(tx, input.eventId);
        const counts = await countOccupied(tx, input.eventId, now);
        occupiedAtSave = computeOccupied(counts);
        if (parsedEventFields.capacity !== null && parsedEventFields.capacity < occupiedAtSave) {
          throw new CapacityBelowTakenError(parsedEventFields.capacity, counts);
        }
      }

      if (parsedEventFields.featured) await clearFeaturedExcept(tx, input.eventId, now);

      savedEvent = await updateEventWithVersionGuard(
        tx,
        input.eventId,
        input.expectedVersion as number,
        // A new N forgets what the alert said for the old one (§906).
        {
          ...eventColumnsFrom(parsedEventFields, times),
          ...placesAlertRearmed(parsedEventFields.placesAlertAt, current.placesAlertAt),
          updatedByStaffUserId: input.actor.id,
        },
        now,
      );
      await auditWaitlistAutoOffer(tx, input.actor, current, savedEvent, now);
      // The registration controls (§906): each one that moved, from → to — the saved row carries all three.
      await auditRegistrationControls(tx, input.actor, current, savedEvent, now);
      await auditWaitlistCountPublic(tx, input.actor, current, savedEvent, now);
      await auditHiddenList(tx, input.actor, current, savedEvent, now);
      await auditPublicListClub(tx, input.actor, current, savedEvent, now);
      await auditCover(tx, input.actor, current, savedEvent, now);
      /*
        The holds the participation window gave follow it (§665): a changed deadline, a window switched on
        or off, a moved start — or holds given under an older window than the one stored. Under the event
        lock, in this transaction; `hold_expires_at` only, nobody seated or released (AGENTS.md §10.6).
      */
      holdMoves.push(await moveWindowHolds(tx, { actorStaffUserId: input.actor.id, before: current, after: savedEvent, now, deadlines, sendEmail: input.windowSendEmail }));
      // Before the words, so each row a text save writes back already carries its new name.
      await writePlaceNames(tx, input.eventId, names, shorts);
      // Before the translations loop: a settings-only save (an Organizer without text rights)
      // never runs `applyTranslationSave`, so nothing else in this path clears a note the new
      // mode no longer allows. A no-op when the mode still allows one, or when a submitted
      // translation is about to write its own value through `translationColumnsFrom` below.
      // The boolean is read below, past the transaction's write, because `existingTranslations`
      // was loaded before this update ran and still carries the stale note in memory — without
      // it, `translationsAfter` would compare that stale value against itself, see no change,
      // and a series save (scope `following`/`all`) would leave every other date's note in
      // place (`DECISIONS.md` §394).
      discountNoteCleared = await clearDiscountNoteIfNotAllowed(tx, input.eventId, savedEvent);
      if (checkCheckpoints) await assertSavedCheckpointsHold(tx, savedEvent, gpxMetersOf(savedEvent.routeGpx));
    }

    for (const submitted of enrichedTranslations) {
      const existing = existingTranslations.find((row) => row.id === submitted.translationId);
      if (!existing) throw new DomainError("NOT_FOUND", "no such event translation");

      savedTranslations.push(
        await namedUnder(`translations.${existing.locale}`, () =>
          applyTranslationSave(tx, {
            actor: input.actor,
            event: current,
            current: existing,
            expectedVersion: submitted.expectedVersion,
            fields: submitted.fields,
            acknowledgeLiveEdit: input.acknowledgeLiveEdit,
            eventType: parsedEventFields?.type ?? current.type,
            // As saved (`savedEvent` is `current` when the fields are not part of this save), the
            // same answer the gate above read: an omitted cost is the stored one, and "not stated"
            // is null rather than the value it replaced.
            registrationMode: savedEvent.registrationMode,
            costType: savedEvent.costType,
            now,
          }),
        ),
      );
    }

    /*
      Both languages or neither (§352), on the two languages exactly as this save leaves them —
      inside the transaction, so a refusal writes nothing. Only when this save carries both: the
      editor posts both for anybody who may write both, and a save that carries one language (a
      reader who may write only that one, a script) is not refused over the other language's text,
      which it could not change.
    */
    const savedRo = savedTranslations.find((row) => row.locale === "ro");
    const savedEn = savedTranslations.find((row) => row.locale === "en");
    if (savedRo && savedEn) assertOptionalTextsInBothLanguages({ ro: savedRo, en: savedEn }, savedEvent.weatherMode);

    // More places than before: the difference goes to the waiting list at once (§147), here,
    // where the row is already locked by the guarded update and the number is not yet committed.
    let offered = capacityRaised(current, savedEvent) ? await offerRaisedCapacity(tx, savedEvent.id, now, deadlines) : 0;
    // «Istoric capacitate» (§914): a row for each of the two numbers that moved, after the offers its raise made.
    if (parsedEventFields) {
      await auditPlacesChange(tx, {
        actorStaffUserId: input.actor.id,
        before: current,
        after: savedEvent,
        via: input.via ?? "editor",
        occupied: occupiedAtSave,
        offered,
        reason: input.placesChangeReason,
        now,
      });
    }

    /*
      This date's languages as they now stand: the rows a text save wrote back (which already carry
      the place's names), and the others as loaded with the names written above — an Organizer's
      save writes no words, yet moves the place in both languages.
    */
    const translationsAfter = withPlaceNames(existingTranslations, names, shorts).map((row) => {
      const saved = savedTranslations.find((s) => s.id === row.id) ?? row;
      return discountNoteCleared ? { ...saved, discountNote: null } : saved;
    });

    // The other dates of the series, when asked (§130) — after this one, so what travels is
    // exactly what was written, and inside the transaction, so a refused date undoes it all.
    const scope = input.scope ?? "this";
    const announcing = request.notify || request.cancellation !== null;
    const thisDate: SavedDate = { before: current, after: savedEvent, translationsBefore: existingTranslations, translationsAfter };
    /*
      The calendar invitation's number (§672): a date of the series moves only by what moved on this
      one (`applyToSeries` carries this date's differences and nothing else), so the other dates are
      read back for it only when this one's start, place or status moved — or for the notice.
    */
    const calendarMoved = calendarSequenceMoves(current, savedEvent, placeLanguagesOf(existingTranslations), placeLanguagesOf(translationsAfter));
    let appliedTo = 0;
    const otherDates: SavedDate[] = [];
    if (scope !== "this") {
      const series = await applyToSeries(tx, {
        actor: input.actor,
        scope,
        before: current,
        after: savedEvent,
        translationsBefore: existingTranslations,
        translationsAfter,
        collect: announcing || calendarMoved,
        now,
        deadlines,
        discountNoteCleared,
        windowSendEmail: input.windowSendEmail,
        checkpointsHold: checkCheckpoints ? (member, date) => assertSavedCheckpointsHold(tx, member, gpxMetersOf(member.routeGpx), date) : undefined,
        placesChangeReason: input.placesChangeReason,
      });
      appliedTo = series.applied;
      holdMoves.push(...series.holds);
      seriesGpxKeys.push(...(series.gpxReplaced ?? []));
      offered += series.offered;
      otherDates.push(...series.dates);
    }
    /*
      This save announced the place (§328): the switch was on and is off now, so the place is on
      every public surface from this commit. Nobody is written to about it: a message sent as a
      side effect of a save would reach every entrant for a typo fixed the minute after, so telling
      the participants is the organizer's own, separate act, and the editor's banner says so.
    */
    const placeAnnounced = current.locationToBeAnnounced && !savedEvent.locationToBeAnnounced;

    // Told or not, every date whose start, place or status moved outranks the invitation it sent (§672).
    if (calendarMoved) await bumpCalendarSequences(tx, [thisDate, ...otherDates]);

    /*
      Telling the participants (§331), last, when every date is written and nothing is left to
      refuse: a refused save queues nothing, because the messages are rows in this transaction.
    */
    const notice = announcing
      ? await announceSave(tx, { actor: input.actor, request, saved: savedEvent, dates: [thisDate, ...otherDates], now })
      : undefined;
    const holdsMoved = combineHoldMoves(holdMoves);
    // Whether this date's raffle settings moved (§1023): the editor opens its «Tombolă» fold right after such a save. One edition's own (§984).
    const raffleChanged = raffleSettingsMoved(current, savedEvent);
    return notice ? { appliedTo, offered, placeAnnounced, holdsMoved, raffleChanged, notice } : { appliedTo, offered, placeAnnounced, holdsMoved, raffleChanged };
  });
  // The one save of the whole event (§36), cancelling included: a cancelled event must never read
  // as scheduled, so the cached rows go the moment it commits (§28, §333).
  revalidatePublicContent("events");
  // The GPX this date held before the save (§718), when the save replaced or removed it, and the ones
  // it overwrote on the series' other dates: deleted from the store once no date and no duplicate names them.
  const gpxLetGo = parsedEventFields?.routeGpx !== undefined && routeGpxKeyOf(current.routeGpx) !== (parsedEventFields.routeGpx?.key ?? null) ? [routeGpxKeyOf(current.routeGpx)] : [];
  await releaseRouteGpxAfterCommit(db, [...gpxLetGo, ...seriesGpxKeys]);
  /*
    The date, the close, the participation window, the status, the capacity: any of them moves
    what the maintenance job has to do and when (§334). Only when the event row itself was saved
    — a translation's words move nothing the job acts on.
  */
  if (parsedEventFields) wakeJobs("registration-maintenance");
  // The declaration emails a move inside an open window queued (§665): one drain, after the commit.
  if (outcome.holdsMoved.queued > 0) drainOutboxAfterResponse();
  return outcome;
}

/**
 * Every date's move as the one the banner gives (§665): the counts summed, and the instant only when
 * every moved hold went to the same one — a series' dates each have their own deadline.
 */
function combineHoldMoves(moves: readonly WindowHoldsMoved[]): WindowHoldsMoved {
  const withRows = moves.filter((move) => move.to !== null);
  const instants = new Set(withRows.map((move) => move.to?.getTime()));
  return {
    moved: moves.reduce((sum, move) => sum + move.moved, 0),
    test: moves.reduce((sum, move) => sum + move.test, 0),
    to: instants.size === 1 ? withRows[0].to : null,
    queued: moves.reduce((sum, move) => sum + move.queued, 0),
    skipped: moves.reduce((sum, move) => sum + move.skipped, 0),
  };
}

// --- The preview before saving (§579) -------------------------------------------------------

/** No row yet: the id the create page's preview draws with, which no event has. */
export const DRAFT_EVENT_ID = "00000000-0000-0000-0000-000000000000";

/**
 * The event row a create page's preview starts from: every column at the default an insert would
 * give it (`db/schema/events.ts`), before the form's columns are laid over it. Nobody reads it but
 * the preview; it is never written.
 */
function blankEventRow(now: Date): EditableEvent {
  return {
    id: DRAFT_EVENT_ID,
    raceId: null,
    type: "GROUP_RUN",
    surface: null,
    eventStatus: "SCHEDULED",
    editorialStatus: "DRAFT",
    publishedAt: null,
    thanksSentAt: null,
    version: 1,
    calendarSequence: 0,
    startsAt: now,
    endsAt: null,
    raceStartsAt: null,
    // «Start» (§986): pressed on «Cronometrare» alone, read by the results alone; no save, copy, repeat or series edit carries it.
    raceGunAt: null,
    raceGunByStaffUserId: null,
    timezone: CLUB_TIME_ZONE,
    mapUrl: null,
    latitude: null,
    longitude: null,
    routeUrl: null,
    stravaEventUrl: null,
    facebookEventUrl: null,
    coHostName: null,
    coHostUrl: null,
    coHosts: null,
    links: null,
    routeMaps: null,
    routeGpx: null,
    showRouteProfile: true,
    rsvpEnabled: false,
    rsvpAskEnabled: true,
    resultsPublished: false,
    resultsPublishedAt: null,
    resultsAllNames: false,
    resultAgeBands: null,
    awardPlaces: 3,
    awardCategories: true,
    repeatRule: null,
    repeatOf: null,
    replacedByEventId: null,
    scheduleItems: null,
    distanceMeters: null,
    distanceEstimated: false,
    elevationGainMeters: null,
    elevationGainEstimated: false,
    nightOverride: null,
    weatherMode: "forecast",
    offersGroupRunDeclaration: false,
    locationName: null,
    locationAddress: null,
    locationToBeAnnounced: false,
    dateToBeAnnounced: false,
    timeToBeAnnounced: false,
    membersOnly: false,
    // «Primește voluntari» (§754): off until the «Voluntari» card ticks it; a copy of an event never inherits it.
    acceptsVolunteers: false,
    // «Oferim tricouri voluntarilor» (§765): off the same way.
    volunteersShirts: false,
    volunteerBibStart: null,
    // «Cel mult câte roluri poate bifa o persoană» (§951): no limit until the «Voluntari» card sets one; a copy, a repeat and a series edit never carry it.
    volunteerChoicesMax: null,
    // «Arată public câți voluntari mai sunt necesari» (§773): off the same way — a public number is the club's choice, event by event.
    volunteersShowCounts: false,
    // «Lista voluntarilor e publică pe pagina evenimentului» (§821): off the same way — a name on a public page is never the default. A copy and a repeat carry the source's tick (`copiedEventValues`).
    volunteersListPublic: false,
    // «Arată butonul „Vreau să fiu voluntar" pe pagina evenimentului» (§835): shown, as every event was; a copy and a repeat carry the source's tick (`copiedEventValues`).
    volunteersButtonShown: true,
    // «Cine se poate oferi» (§820): anyone, until the club narrows it in the «Voluntari» card.
    volunteersAccess: "ANYONE",
    // The picture of «Planul voluntarilor» (§952): none — an event that does not exist yet has no plan. Named here because this
    // row is every column; nothing else in this file reads or writes it: the plan's own press does (`volunteers/plan.ts`), so no
    // save, no series scope (`SERIES_COLUMNS`), no repeat and no duplicate (`copiedEventValues`) carries one date's plan to another.
    volunteerPlanMediaAssetId: null,
    difficulty: null,
    difficultyLevel: null,
    costType: COST_TYPE_ON_CREATE,
    costAmount: null,
    costUrl: null,
    featured: false,
    isSpecial: false,
    coverMediaAssetId: null,
    coverCrop: null,
    bibStartNumber: 1,
    bibColour: null,
    walkInBibStart: null,
    walkInBibCount: null,
    bibDesign: null,
    badgeDesign: null,
    bibsSettledAt: null,
    capacity: null,
    waitlistCapacity: null,
    waitlistAutoOffer: true,
    freePlacesByOfferOnly: false,
    placesAlertAt: null,
    placesAlertSent: null,
    placesKeptForClub: 0,
    releaseUnsignedAtDeadline: false,
    unsignedReleasedFor: null,
    confirmationOpensDaysBefore: 7,
    confirmationDeadlineDaysBefore: 2,
    reminderHoursBefore: null,
    minAge: 14,
    registrationMode: "NONE",
    registrationOpensAt: null,
    registrationOpensSoon: false,
    registrationClosesAt: null,
    publicRegistrationOpen: true,
    kitShirt: false,
    hasRaffle: false,
    raffleRunners: true,
    raffleElites: true,
    raffleVolunteers: true,
    raffleSignUp: false,
    raffleSignUpOpen: false,
    askHealthNote: false,
    declarationDocumentId: null,
    externalProvider: null,
    externalRegistrationUrl: null,
    participantListVisibility: "HIDDEN",
    waitlistPublic: false,
    waitlistCountPublic: true,
    hiddenListEnabled: false,
    hiddenListBibStart: null,
    participantCountPublic: true,
    hiddenListCounted: false,
    hiddenListPublic: false,
    publicListClub: DEFAULT_PUBLIC_LIST_CLUB,
    createdByStaffUserId: null,
    updatedByStaffUserId: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** One language's row before anything is typed, as `blankEventRow` is the event's. */
function blankTranslationRow(eventId: string, locale: Locale, now: Date): EditableTranslation {
  return {
    id: DRAFT_EVENT_ID,
    eventId,
    locale,
    slug: "",
    title: "",
    excerpt: null,
    excerptJson: null,
    bodyJson: null,
    rulesJson: null,
    scheduleJson: null,
    routeDescriptionJson: null,
    checklist: null,
    coverAltText: null,
    locationName: null,
    locationShort: null,
    seoTitle: null,
    seoDescription: null,
    discountNote: null,
    weatherNote: null,
    pausedNote: null,
    authorStaffUserId: null,
    reviewedByStaffUserId: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * A set of columns without the ones a caller did not post: `undefined` is "leave the column as it
 * is" to an UPDATE (`translationColumnsFrom`'s own rule), so laid over a row in memory it must
 * leave the row's value, never blank it.
 */
function definedOnly<T extends Record<string, unknown>>(columns: T): Partial<T> {
  return Object.fromEntries(Object.entries(columns).filter(([, value]) => value !== undefined)) as Partial<T>;
}

export type DraftEventInput = {
  /** The event as stored (the editor), or null (the create page): what the form is laid over. */
  current: EditableEvent | null;
  /** Its languages as stored; none on the create page. */
  storedTranslations: readonly EditableTranslation[];
  /**
   * The event's fields as the form posts them (`form-read.ts#eventFieldsFrom`), or `undefined`
   * when the form carried none — a reader who may not change the settings posts no settings box,
   * exactly as `saveEventAndTranslations` reads it — and then the stored row stands.
   */
  fields?: unknown;
  /** Each language's words as posted (`translationInputFrom`); a language absent here keeps its stored row. */
  translations: Partial<Record<Locale, unknown>>;
  /** The Locul box ran in the browser (§362): the names as typed, as the save reads the same flag. */
  placeNamesAsTyped?: boolean;
  now?: Date;
};

/** What the save would leave, held in memory: the event row and each language's row. */
export type DraftEvent = {
  event: EditableEvent;
  translations: Record<Locale, EditableTranslation>;
  /**
   * A language whose words the save would refuse, with the boxes it names as the form posts them
   * (`translations.<locale>.<box>`, §47): that language is drawn from its stored row, and the
   * preview says why rather than drawing half a page.
   */
  refused: Partial<Record<Locale, DomainError>>;
};

/**
 * **The save without the write (§579; the owner, 2026-09-30: "vreau să pot face preview la
 * eveniment, înainte de salvare și publicare").** The form's values through the save's own steps —
 * `ignoreHiddenFields`, the schema, `normalizeForType`, `normalizeForMode`, the registration block's
 * and the start's refusals, `resolveTimes`, `eventColumnsFrom` for the row, `translationFieldsSchema`
 * and `translationColumnsFrom` for each language, the place's names as `saveEventAndTranslations`
 * writes them — laid over the stored rows in memory. So what the preview draws is what a press of
 * «Salvează» would store, and a value the save refuses is refused here with the same boxes named.
 *
 * **Nothing is written, anywhere**: no transaction, no lock, no version, no audit row, no cache
 * expiry, no job woken, no email — and no YouTube poster fetched and stored (§403), which the save
 * does before its transaction: a film in a preview shows the facade a film without a poster shows.
 * The reads are the save's own refusals' (the approved declaration, the series), nothing more.
 *
 * Deliberately not here: the capacity below the places taken (a lock the save takes, and a number
 * the preview's door reads anyway), the live-edit acknowledgement, the version guards, the
 * authorship rule, and «both languages or neither» for the optional texts (§352) — which the
 * preview reports as a mark on the language still owed instead of refusing the draw, so an
 * organizer can see the Romanian page before the English is written. A refused event row throws
 * the save's `DomainError`; a refused language is returned in `refused`.
 */
export async function draftEvent<T extends Record<string, unknown>>(db: Database<T>, input: DraftEventInput): Promise<DraftEvent> {
  const now = input.now ?? new Date();
  let event: EditableEvent = input.current ?? blankEventRow(now);
  let names: PlaceNames = {};
  let shorts: PlaceNames = {};
  if (input.fields !== undefined) {
    const parsed = normalizeForMode(normalizeForType(parseOrThrow(eventFieldsSchema, ignoreHiddenFields(input.fields))));
    await assertCoherentRegistrationBlock(db, parsed, now);
    await assertDateToBeAnnouncedAllowed(db, parsed, input.current);
    const times = resolveTimes(parsed, switchesAfterSave(parsed, input.current));
    event = { ...event, ...definedOnly(eventColumnsFrom(parsed, times, { isCreate: input.current === null })) } as EditableEvent;
    const posted = placeNamesFrom(parsed);
    names = input.placeNamesAsTyped || !input.current ? posted : namesAfterSave(input.current, input.storedTranslations, posted);
    shorts = placeShortsFrom(parsed);
  }

  const translations = {} as Record<Locale, EditableTranslation>;
  const refused: Partial<Record<Locale, DomainError>> = {};
  const discountAllowed = costPaidToExternalOrganizer(event);
  for (const locale of routing.locales) {
    let row = input.storedTranslations.find((stored) => stored.locale === locale) ?? blankTranslationRow(event.id, locale, now);
    const posted = input.translations[locale];
    if (posted !== undefined) {
      const parsed = translationFieldsSchema.safeParse(posted);
      if (parsed.success) {
        row = { ...row, ...definedOnly(translationColumnsFrom(parsed.data, event.type, discountAllowed)) } as EditableTranslation;
      } else {
        const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")).filter((path) => path !== ""))];
        refused[locale] = new DomainError("VALIDATION_ERROR", `translations.${locale}: refused`, fields.map((field) => `translations.${locale}.${field}`));
      }
    }
    // The note the saved mode and cost no longer allow is cleared, as `clearDiscountNoteIfNotAllowed` does.
    if (!discountAllowed) row = { ...row, discountNote: null };
    const name = names[locale];
    if (name !== undefined) row = { ...row, locationName: name };
    const short = shorts[locale];
    if (short !== undefined) row = { ...row, locationShort: short };
    translations[locale] = row;
  }
  return { event, translations, refused };
}

/**
 * The optional texts written in one language and not the other (§352), by the box the language
 * still owed posts — the names `assertOptionalTextsInBothLanguages` would refuse, said instead of
 * refused: the preview's «English incomplet» mark (§579). `weatherMode` is the event's «Vremea» as
 * stored after the save: the weather text is owed in both languages only under the club's text.
 */
export function textsOwedInOneLanguage(rows: Readonly<Record<Locale, OptionalTextColumns>>, weatherMode: unknown): string[] {
  const mode = readWeatherMode(weatherMode);
  const ro = writtenOptionalTexts(rows.ro, mode);
  const en = writtenOptionalTexts(rows.en, mode);
  return (Object.keys(ro) as Array<keyof typeof ro>).flatMap((field) => {
    const language = missingLanguage({ ro: ro[field], en: en[field] }, (written) => written);
    return language ? [`translations.${language}.${field}`] : [];
  });
}

export type CreateEventInput = {
  actor: Actor;
  fields: unknown;
  now?: Date;
  /** Only for tests: a `fetch` stand-in for the YouTube poster fetches, never a live default. */
  fetchImpl?: typeof fetch;
  /**
   * Why an event created already cancelled is cancelled (§448): required, in both languages,
   * when the status posted is `CANCELLED`, and ignored otherwise. Its "tell them" is ignored — a
   * new event has nobody registered to tell.
   */
  cancellation?: EventCancellationRequest;
  /** Which create this is, for «Istoric capacitate» (§914): an event file's import says so; the create form's otherwise. */
  via?: "import";
};

type PreparedEventCreate = {
  parsed: ReturnType<typeof normalizeForMode>;
  times: ReturnType<typeof resolveTimes>;
  translationColumns: { ro: ReturnType<typeof translationColumnsFrom>; en: ReturnType<typeof translationColumnsFrom> };
  names: PlaceNames;
  /** «Locul, pe scurt» per language (migration `0181`), from the two boxes under the names. */
  shorts: PlaceNames;
  /** The reason of an event created cancelled (§448), for its audit row; null for any other status. */
  cancelledBecause: BilingualText | null;
  /** The create's name in «Istoric capacitate» (§914). */
  via: "create" | "import";
};

/**
 * The status a new event is created with (§448; the owner, 2026-09-26: "ar trebui să pot crea un
 * eveniment deja anulat din start" — one copied from Facebook for the record, say).
 *
 * - `SCHEDULED` — as every new event was.
 * - `CANCELLED` — asks why, in both languages, exactly as cancelling in the editor does (§331,
 *   §354), and refused on the empty box otherwise. Only a role that may save the event row may
 *   cancel one (BR-REQ-060-01). Nobody is told: a new event has no registrations.
 * - `COMPLETED` — only for an event whose start has passed: an event cannot be over before it
 *   begins. Refused on the status select otherwise.
 */
function readCreateStatus(actor: Actor, status: EditableEvent["eventStatus"], startsAt: Date, cancellation: EventCancellationRequest | undefined, now: Date): BilingualText | null {
  if (status === "COMPLETED" && startsAt.getTime() > now.getTime()) {
    throw new DomainError("VALIDATION_ERROR", "eventStatus: an event can only be created as completed once its start has passed", ["eventStatus"]);
  }
  if (status !== "CANCELLED") return null;
  if (!canEditEventFields(actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not cancel an event`);
  }
  const texts = readNoticeTexts("cancel.reason", cancellation?.reason);
  const empty = (["ro", "en"] as const).filter((language) => !isWrittenText(texts[language])).map((language) => noticeBox("cancel.reason", language));
  if (empty.length > 0) {
    throw new DomainError("VALIDATION_ERROR", `${empty.join(", ")}: say why the event is cancelled, in both languages`, empty);
  }
  return { ro: texts.ro, en: texts.en };
}

/**
 * The status a new date of a series is made with — the create-status rule of §448 applied per
 * date, not copied from the source (§483; the review of §448: a weekly run created «Anulat» made
 * every future Monday «Anulat» too, and one created «Încheiat» made future dates «over»).
 *
 * - `CANCELLED` is one date's news, asked with its own reason in both languages: never inherited.
 * - `COMPLETED` only for a date whose start has passed — an event cannot be over before it begins.
 * - Anything else is `SCHEDULED`, as every new event is.
 */
export function seriesDateStatus(sourceStatus: EditableEvent["eventStatus"], startsAt: Date, now: Date): EditableEvent["eventStatus"] {
  return sourceStatus === "COMPLETED" && startsAt.getTime() <= now.getTime() ? "COMPLETED" : "SCHEDULED";
}

/**
 * Everything a create needs from outside the database — parsing, the two rules-based checks, and
 * every YouTube poster fetch (any film in a body — the only home of a film since §481) — run once,
 * before any transaction opens.
 *
 * Split out of `createEvent` (found by re-review, `DECISIONS.md` §403): `createEventAndPublish`
 * used to call `createEvent(tx, …)` from *inside* its own transaction, so this exact same fetch
 * work ran while that outer transaction — and, once publication runs, the event row's own lock —
 * was open. This function takes a plain, non-transactional `db` handle so a caller can never make
 * that mistake again; only `insertPreparedEvent` touches a transaction.
 */
async function prepareEventCreate<T extends Record<string, unknown>>(
  db: Database<T>,
  input: CreateEventInput,
  now: Date,
): Promise<PreparedEventCreate> {
  if (!canCreateEvent(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not create an event`);
  }

  const parsed = normalizeForMode(normalizeForType(parseOrThrow(newEventSchema, ignoreHiddenFields(input.fields))));
  await assertCoherentRegistrationBlock(db, parsed, now);
  // A new event has nobody registered and repeats only after it exists (`repeatEvent` asks then).
  await assertDateToBeAnnouncedAllowed(db, parsed, null);
  await assertStoredCover(db, parsed, null);
  // A new event has no spares yet (§444): only the race's own series is judged (§647).
  const hiddenListNumbers = hiddenListNumbersToJudge(parsed, null);
  if (hiddenListNumbers) assertHiddenListNumbers(hiddenListNumbers, null);
  const times = resolveTimes(parsed, switchesAfterSave(parsed, null));
  // «Locuri păstrate pentru club» (§914) within the places, judged before anything is written.
  assertPlacesKeptWithin(parsed.capacity, placesAfterSave(parsed, null).placesKeptForClub);
  // Created cancelled or completed (§448): judged before any fetch, like every other refusal here.
  const cancelledBecause = readCreateStatus(input.actor, parsed.eventStatus, times.startsAt, input.cancellation, now);
  // A film pasted straight into any of a new event's five rich texts, in either language, gets
  // the club's own poster too (`DECISIONS.md` §403), before any transaction opens.
  const posterOptions = { now, fetchImpl: input.fetchImpl };
  parsed.translations.ro = await attachPostersToParsedTexts(db, parsed.translations.ro, posterOptions);
  parsed.translations.en = await attachPostersToParsedTexts(db, parsed.translations.en, posterOptions);
  // Each language's columns, once: checked for both-or-neither (§352) before anything is written,
  // then inserted exactly as checked. The discount note is gated on the cost the insert stores: an
  // absent cost type is `COST_TYPE_ON_CREATE`, exactly as `eventColumnsFrom` writes it.
  const discountAllowed = costPaidToExternalOrganizer({
    registrationMode: parsed.registrationMode,
    costType: parsed.costType === undefined ? COST_TYPE_ON_CREATE : parsed.costType,
  });
  const translationColumns = {
    ro: translationColumnsFrom(parsed.translations.ro, parsed.type, discountAllowed),
    en: translationColumnsFrom(parsed.translations.en, parsed.type, discountAllowed),
  };
  // A create that posts no choice stores the column's default, the forecast.
  assertOptionalTextsInBothLanguages(translationColumns, parsed.weatherMode ?? DEFAULT_WEATHER_MODE);
  // Each language's name for the place, from the Locul box (§362); a caller that posts no English
  // name leaves the English row to the event's, as every event before it did.
  const names = placeNamesFrom(parsed);
  const shorts = placeShortsFrom(parsed);

  return { parsed, times, translationColumns, names, shorts, cancelledBecause, via: input.via ?? "create" };
}

/** The insert half of a create: no network fetch, safe to run inside any transaction or savepoint. */
async function insertPreparedEvent<T extends Record<string, unknown>>(
  tx: Transaction<T>,
  actor: Actor,
  prepared: PreparedEventCreate,
  now: Date,
): Promise<EditableEvent> {
  const { parsed, times, translationColumns, names, shorts, cancelledBecause } = prepared;
  if (parsed.featured) await clearFeaturedExcept(tx, null, now);

  const [event] = await tx
    .insert(events)
    .values({
      ...eventColumnsFrom(parsed, times, { isCreate: true }),
      editorialStatus: "DRAFT",
      createdByStaffUserId: actor.id,
      updatedByStaffUserId: actor.id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  // A new event created with its cover (§709): the trail names who chose it, as a save's would.
  await auditCover(tx, actor, null, event, now);
  // «Istoric capacitate» starts here (§914): the places it was made with, nobody registered yet.
  await auditPlacesChange(tx, { actorStaffUserId: actor.id, before: null, after: event, via: prepared.via, occupied: 0, offered: 0, now });

  // Through the same function a save writes with: the rich summary's words become the
  // plain `excerpt`, the empty documents become null, a group run gets no programme.
  await tx.insert(eventTranslations).values(
    routing.locales.map((locale) => ({
      eventId: event.id,
      locale,
      ...translationColumns[locale],
      locationName: names[locale] ?? null,
      locationShort: shorts[locale] ?? null,
      authorStaffUserId: actor.id,
      createdAt: now,
      updatedAt: now,
    })),
  );

  /*
    Created already cancelled (§448): the audit row a cancellation in the editor writes (§331) —
    who and why — marked as told to nobody, since nobody can have registered for an event that did
    not exist a moment ago. No `EVENT_CANCELLED` email is queued, ever, from a create.
  */
  if (cancelledBecause) {
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action: "event.cancelled",
      entityType: "event",
      entityId: event.id,
      metadata: { reason: cancelledBecause, notified: false, recipients: 0, version: event.version, createdCancelled: true },
      now,
    });
  }

  return event;
}

/**
 * A new event, with a translation in every locale, as a DRAFT.
 *
 * Never created published: publication is a transition an Editor makes after reading the page,
 * and an event that appeared live the instant it was saved would put an unreviewed draft on the
 * landing page. `src/db/seeds/pilot.ts` is no longer how an event is configured — this is.
 */
export async function createEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  input: CreateEventInput,
): Promise<EditableEvent> {
  const now = input.now ?? new Date();
  const prepared = await prepareEventCreate(db, input, now);
  const created = await db.transaction((tx) => insertPreparedEvent(tx, input.actor, prepared, now));
  // A draft shows nowhere — but a featured one has just taken the flag from the event the
  // listing leads with, and that one is public.
  if (prepared.parsed.featured) revalidatePublicContent("events");
  return created;
}

export type CreateAndPublishResult = {
  event: EditableEvent;
  /** Whether the event went live in the same breath. */
  published: boolean;
  /** Why it did not, when it did not — the refusal the publication guard gave, or null. */
  refusal: DomainError | null;
  /** How many dates of the series were made with it; 0 when it does not repeat. */
  repeated: number;
};

/**
 * The repeat rule the create form asks for (§64, §170). No `publish` of its own: the series goes
 * live exactly when its source does (§122), which is only known once the publication has run.
 */
export type NewEventRepeatRule = Omit<RepeatEventInput["rule"], "publish"> & { publish?: boolean };

/**
 * A new event, and — when asked — published in the same transaction (`DECISIONS.md` §315; the
 * owner: "ar trebui sa pot crea si publica dintr-un foc!").
 *
 * A new event is a draft (`createEvent`), and taking it live used to be two more presses in
 * the editor: DRAFT → IN_REVIEW → PUBLISHED (§201). This walks those same two transitions,
 * through `transitionEvent`, so every publication guard applies unchanged — the role that may
 * publish, both languages complete (`REQUIRED_PUBLIC_TRANSLATION_FIELDS`), the meeting point —
 * and nothing here knows a second way to go live.
 *
 * **The draft is never thrown away.** The create and the publication share one transaction,
 * but the publication runs in a savepoint of its own: when the guard refuses — a summary left
 * empty, a role below Administrator — the savepoint rolls back, the draft commits, and the
 * refusal comes back beside it so the editor can say "created, not published, and here is what
 * is missing" (§170's words). What the organizer typed is in the database, not lost to an
 * alert. A role that may not publish is answered before either transition is tried, so the
 * event is a draft and not a submission nobody asked for.
 *
 * **The series is made in the same transaction, and a refused rule refuses the whole create.**
 * `repeatEvent` is the only judge of a rule — the weekdays, an end on or before the event's
 * start, the date format — and it can only judge the end once the start exists. It used to run
 * after this function had committed, so an end before the start left an event behind, the
 * action had nothing left to return but a redirect, and the repeat settings the organizer had
 * chosen were gone (the review of §315). Here, a refusal rolls back the create and the
 * publication with it, and comes back naming `repeat.until` or `repeat.weekday` — the boxes the
 * create form posts — so the action returns the form with every box as it was typed.
 */
export async function createEventAndPublish<T extends Record<string, unknown>>(
  db: Database<T>,
  /** `announce`: `PublishEventInput`'s, for «Creează și publică» — false marks the new event seen for the alert, once it is published. */
  input: CreateEventInput & { publish: boolean; announce?: boolean; repeat?: NewEventRepeatRule | null },
): Promise<CreateAndPublishResult> {
  const now = input.now ?? new Date();
  // Every YouTube poster fetch, before any transaction opens (`DECISIONS.md` §403, found by
  // re-review): this used to run inside `createEvent(tx, …)`, itself called from inside this
  // function's own transaction, so the fetches ran with the transaction — and, once
  // `publishNewEvent` moves the row through its transitions, that row's own lock — already open.
  const prepared = await prepareEventCreate(db, { actor: input.actor, fields: input.fields, now, fetchImpl: input.fetchImpl, cancellation: input.cancellation }, now);

  const result = await db.transaction(async (tx) => {
    const created = await insertPreparedEvent(tx, input.actor, prepared, now);
    const { event, published, refusal } = await publishNewEvent(tx, input.actor, created, input.publish, now);
    // «… fără anunț» (slice 4, §976): the event live, and never announced.
    if (published && input.announce === false) await skipNewEventAlert(tx, { actorStaffUserId: input.actor.id, eventId: event.id, now });
    if (!input.repeat) return { event, published, refusal, repeated: 0 };

    // The series, as drafts — or live, when the source has just gone live and the rule asks for it
    // (§350): the create page's "Publică datele noi automat", ticked by default. A caller that
    // does not say keeps the old answer — live exactly when the source went live.
    const rule = { ...input.repeat, publish: input.repeat.publish ?? published };
    const series = await namedUnder("repeat", () => repeatEvent(tx, { actor: input.actor, eventId: event.id, rule, now }));
    return { event, published, refusal, repeated: series.created };
  });
  // Only once the whole create — including a repeat rule that could still have refused it — has
  // actually committed: a featured flag on an event a rolled-back savepoint undid must never
  // clear the public cache for a draft nobody is going to see. (A publish already revalidates
  // through `transitionEvent`.)
  if (prepared.parsed.featured) revalidatePublicContent("events");
  return result;
}

/** The publication half of `createEventAndPublish`: its own savepoint, so a refusal keeps the draft. */
async function publishNewEvent<T extends Record<string, unknown>>(
  tx: Database<T>,
  actor: Actor,
  event: EditableEvent,
  publish: boolean,
  now: Date,
): Promise<Omit<CreateAndPublishResult, "repeated">> {
  if (!publish) return { event, published: false, refusal: null };

  if (!canTransitionEvent(actor.role, "IN_REVIEW", "PUBLISHED", false)) {
    return {
      event,
      published: false,
      refusal: new DomainError("FORBIDDEN", `role ${actor.role} may not publish; the event was created as a draft`),
    };
  }

  try {
    const published = await tx.transaction(async (inner) => {
      const reviewed = await transitionEvent(inner, { actor, eventId: event.id, expectedVersion: event.version, to: "IN_REVIEW", now });
      return transitionEvent(inner, { actor, eventId: event.id, expectedVersion: reviewed.version, to: "PUBLISHED", now });
    });
    return { event: published, published: true, refusal: null };
  } catch (error) {
    if (!isDomainError(error)) throw error;
    // The savepoint rolled the two transitions back; the draft stands.
    return { event, published: false, refusal: error };
  }
}

export type DuplicateEventInput = {
  actor: Actor;
  eventId: string;
  now?: Date;
};

/**
 * The same event again, as a fresh draft.
 *
 * What a duplicate deliberately does not copy: publication, the first-publication date, the
 * featured flag, and the slugs. A copy that led the site the moment it was made, or that
 * claimed a URL the original already owns, is not a starting point — it is an incident. The
 * slug gets the first free `-2`, `-3`, … suffix in each locale, asked of the database rather
 * than assumed, because `UNIQUE(locale, slug)` would otherwise reject the whole copy.
 */
export async function duplicateEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  input: DuplicateEventInput,
): Promise<EditableEvent> {
  const now = input.now ?? new Date();

  if (!canCreateEvent(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not duplicate an event`);
  }

  const [source] = await db.select().from(events).where(eq(events.id, input.eventId)).limit(1);
  if (!source) throw new DomainError("NOT_FOUND", "no such event");
  // The copy keeps the source's date and its hidden list, and no spares (§647).
  assertCopiedHiddenList(source, source.startsAt, source.timezone);

  const sourceTranslations = await listTranslationsForEvent(db, input.eventId);

  const slugs = new Map<string, string>();
  for (const translation of sourceTranslations) {
    slugs.set(translation.id, await nextFreeSlug(db, translation.locale, translation.slug));
  }

  return db.transaction(async (tx) => {
    const [copy] = await tx
      .insert(events)
      .values(copiedEventValues(source, input.actor, now))
      .returning();
    // «Istoric capacitate» (§914): the copy's places, from its first row.
    await auditPlacesChange(tx, { actorStaffUserId: input.actor.id, before: null, after: copy, via: "duplicate", occupied: 0, offered: 0, now });

    await tx.insert(eventTranslations).values(
      sourceTranslations.map((translation) =>
        copiedTranslationValues(translation, copy.id, slugs.get(translation.id) as string, input.actor, now),
      ),
    );
    // The route's checkpoints go with the route (§757): its limits are minutes from the start, so they hold on the copy's date.
    await copyCheckpoints(tx, source.id, copy.id, now);

    return copy;
  });
}

type EventRow = typeof events.$inferSelect;
type TranslationRow = typeof eventTranslations.$inferSelect;

/**
 * Every column a copy inherits from its source, in one place for duplicating and repeating.
 *
 * What a copy deliberately does not inherit: publication and the first-publication date, the
 * featured flag, the special mark (§168), and the start list switch — publishing names is a decision about the people
 * who entered *that* event, and a copy has none. It starts HIDDEN like every other new event.
 */
function copiedEventValues(source: EventRow, actor: Actor, now: Date) {
  return {
    raceId: source.raceId,
    type: source.type,
    surface: source.surface,
    eventStatus: source.eventStatus,
    startsAt: source.startsAt,
    endsAt: source.endsAt,
    raceStartsAt: source.raceStartsAt,
    // The programme's rows travel with a copy at the source's dates; a repeat shifts them.
    scheduleItems: source.scheduleItems,
    timezone: source.timezone,
    mapUrl: source.mapUrl,
    latitude: source.latitude,
    longitude: source.longitude,
    routeUrl: source.routeUrl,
    // The links travel with the route (§332), to a duplicate and to every date of a repeat:
    // last year's GPX and rules are this year's starting point, and a weekly run's are the same.
    links: source.links,
    // «Traseul»'s maps and GPX (§718), like the route: one object, named by both rows, deleted
    // only when the last of them lets go of it.
    routeMaps: source.routeMaps,
    routeGpx: source.routeGpx,
    // The profile's switch travels with the file it draws (§802, §805).
    showRouteProfile: source.showRouteProfile,
    // «Acceptă răspunsuri „Vin!”» (§811) travels with the event it is the tick of; the answers themselves never do.
    rsvpEnabled: source.rsvpEnabled,
    // «Trimite emailul „Vii?” înainte de această dată» (§823) travels with the tick it hangs under: to a duplicate and to every date of a repeat.
    rsvpAskEnabled: source.rsvpAskEnabled,
    // «Lista voluntarilor e publică pe pagina evenimentului» (§821) travels with the event it is the tick of, to a duplicate and to every date of a
    // repeat, like «Cine se poate oferi»: the club's standing rule for the event's volunteers. It shows nothing by itself — no volunteer is copied,
    // and a name appears only for a confirmed volunteer who ticked, under a notice that describes the list.
    volunteersListPublic: source.volunteersListPublic,
    // «Arată butonul „Vreau să fiu voluntar" pe pagina evenimentului» (§835) travels the same way: the club's standing choice of what the public site advertises, to a
    // duplicate and to every date of a repeat. It opens nothing by itself — «Primește voluntari» stays off on a copy.
    volunteersButtonShown: source.volunteersButtonShown,
    // «Cine se poate oferi» (§820) travels to a duplicate and to every date of a repeat: it is the club's standing rule for who helps
    // (members only, by invitation), and every value but the default only narrows the door. The tick «Primește voluntari», the
    // invitations and the people never travel — a copy starts with the tick off.
    volunteersAccess: source.volunteersAccess,
    // «Copertă» (§709), like the route: every date of a repeat wears the series' cover, and a
    // duplicate starts with last year's until the club picks this year's.
    coverMediaAssetId: source.coverMediaAssetId,
    coverCrop: source.coverCrop,
    // Not carried by a *duplicate*: next year's race has its own Strava and Facebook event pages.
    // A *repeat* is different — a recurring Strava club event and a Facebook event with several
    // dates keep one address for every occurrence — so `repeatEvent` and the job put the source's
    // two links back on top of this (§300). The co-host is carried by both: a series held with a
    // partner is held with them every time. (A film is a figure in the description since §481 and
    // travels with the words; the schema has declared no film column on the event since BR-V2.10.)
    stravaEventUrl: null,
    facebookEventUrl: null,
    coHosts: source.coHosts,
    // The two columns the list replaced (§168) travel with a copy as well, so that copying a
    // row nobody has saved since the list existed does not lose the partner it still holds
    // there. Nothing reads them while `co_hosts` is a list.
    coHostName: source.coHostName,
    coHostUrl: source.coHostUrl,
    // Never the rule: a copy is one date, and only the source repeats (§122).
    repeatRule: null,
    repeatOf: null,
    locationName: source.locationName,
    locationAddress: source.locationAddress,
    // A copy of an event whose place is not announced is not announced either (§328): the
    // hidden place travels with it and stays hidden until somebody switches it on.
    locationToBeAnnounced: source.locationToBeAnnounced,
    // And one whose date is not announced keeps it held back (§533): its start is the source's
    // provisional note. `repeatEvent` refuses such a source, so only a duplicate carries this.
    dateToBeAnnounced: source.dateToBeAnnounced,
    timeToBeAnnounced: source.timeToBeAnnounced,
    difficulty: source.difficulty,
    difficultyLevel: source.difficultyLevel,
    costType: source.costType,
    costAmount: source.costAmount,
    costUrl: source.costUrl,
    distanceMeters: source.distanceMeters,
    // «Aproximativ» travels with the distance it qualifies (§598): a copy, and every date of a series.
    distanceEstimated: source.distanceEstimated,
    elevationGainMeters: source.elevationGainMeters,
    // «Estimativ» travels with the climb it qualifies (§585): a copy, and every date of a series.
    elevationGainEstimated: source.elevationGainEstimated,
    // The night override travels with the route (§382, §394): a copy, and every date a series
    // makes, keeps the organizer's "Da" or "Nu" — and "Automat" stays automatic, so each date is a
    // night event by its own sunset.
    nightOverride: source.nightOverride,
    // «Vremea» (§666) goes with the copy, the club's text with the words (`copiedTranslationValues`).
    weatherMode: source.weatherMode,
    // The self-declaration travels with the route too (§393): a copy of the trail run, and every
    // date a series makes from it, offers the same declaration.
    offersGroupRunDeclaration: source.offersGroupRunDeclaration,
    // A copy of a members' event is the members' too (§552), and so is every date its series makes:
    // nothing becomes public by being copied.
    membersOnly: source.membersOnly,
    featured: false,
    // Nor the special mark (§168): it says something about one edition — the anniversary, the
    // Wednesday another club's race passes through — and the copy is a different one.
    isSpecial: false,
    capacity: source.capacity,
    // The waiting list's length goes with the places it queues for (§348): a copy, and every
    // date of a series, queue as many as the source does.
    waitlistCapacity: source.waitlistCapacity,
    // Who hands out a freed place goes with the places (§615): a copy, and every date of a series.
    waitlistAutoOffer: source.waitlistAutoOffer,
    // The registration controls (§906) travel with the duplicate; the alert's memory starts empty.
    // «Eliberează singur locurile nesemnate la termen» (§914) does not: a copy and every date a series makes start
    // with it off and its memory empty, so no generated date emails the unsigned and the Administrators by itself.
    freePlacesByOfferOnly: source.freePlacesByOfferOnly,
    publicRegistrationOpen: source.publicRegistrationOpen,
    placesAlertAt: source.placesAlertAt,
    // «Locuri păstrate pentru club» (§914) goes with the places it is part of: a copy, and every date of a series.
    placesKeptForClub: source.placesKeptForClub,
    // The race kit goes with the race (§554): a copy, and every date of a series, give the same shirt.
    kitShirt: source.kitShirt,
    // What the race number looks like goes with the race (§560): the band's colour and the club's
    // design — its pictures and their crops included — for a copy and for every date of a series.
    // The numbers themselves are the copy's own (the start number is not carried).
    bibColour: source.bibColour,
    bibDesign: source.bibDesign,
    // And what its volunteer badges look like (§764), the bib's twin: the design travels, the roles do not
    // (§754 — a copy starts with none), so their colours stay with the source's roles.
    badgeDesign: source.badgeDesign,
    // And the health note's question (§557): a copy, and every date of a series, ask it as the source does.
    askHealthNote: source.askHealthNote,
    confirmationOpensDaysBefore: source.confirmationOpensDaysBefore,
    confirmationDeadlineDaysBefore: source.confirmationDeadlineDaysBefore,
    // Who may enter is a property of the race, not of one edition (§329): a copy and every date
    // of a series keep the source's minimum age, like its capacity — as it binds (§515): a source
    // saved under §329 with 0 or 12 gives a copy fourteen, the number the editor would have asked
    // for, never a row under the floor that no save could have written.
    minAge: effectiveMinimumAge(source.minAge),
    // And its reminder rule (§377), like the confirmation window it sits beside.
    reminderHoursBefore: source.reminderHoursBefore,
    registrationMode: source.registrationMode,
    registrationOpensAt: source.registrationOpensAt,
    registrationOpensSoon: source.registrationOpensSoon,
    registrationClosesAt: source.registrationClosesAt,
    declarationDocumentId: source.declarationDocumentId,
    participantListVisibility: "HIDDEN" as const,
    // A copy never inherits the list (AGENTS.md §10.10), so nor the waiting list's place on it (§628).
    waitlistPublic: false,
    // Whether the line's count is public (§634) goes with the line's other settings: a copy, and every
    // date of a series. It publishes no name, so the list's rule above does not bind it.
    waitlistCountPublic: source.waitlistCountPublic,
    // «Lista ascunsă» (§647): the race's settings, so a copy carries them — but nobody is on the copy's
    // hidden list, which is a registration's mark, never the event's.
    hiddenListEnabled: source.hiddenListEnabled,
    hiddenListBibStart: source.hiddenListBibStart,
    participantCountPublic: source.participantCountPublic,
    hiddenListCounted: source.hiddenListCounted,
    hiddenListPublic: source.hiddenListPublic,
    publicListClub: source.publicListClub,
    externalProvider: source.externalProvider,
    externalRegistrationUrl: source.externalRegistrationUrl,
    editorialStatus: "DRAFT" as const,
    publishedAt: null,
    createdByStaffUserId: actor.id,
    updatedByStaffUserId: actor.id,
    createdAt: now,
    updatedAt: now,
  };
}

function copiedTranslationValues(
  translation: TranslationRow,
  eventId: string,
  slug: string,
  actor: Actor,
  now: Date,
) {
  return {
    eventId,
    locale: translation.locale,
    slug,
    title: translation.title,
    excerpt: translation.excerpt,
    excerptJson: translation.excerptJson,
    bodyJson: translation.bodyJson,
    rulesJson: translation.rulesJson,
    scheduleJson: translation.scheduleJson,
    routeDescriptionJson: translation.routeDescriptionJson,
    checklist: translation.checklist,
    coverAltText: translation.coverAltText,
    // The place's name in this language goes with the copy: the same place, the same word — and its short form.
    locationName: translation.locationName,
    locationShort: translation.locationShort,
    seoTitle: translation.seoTitle,
    seoDescription: translation.seoDescription,
    // The discount travels with the mode and cost type it belongs to (`copiedEventValues`, both
    // carried unchanged): a series held at a discount is held at it every date.
    discountNote: translation.discountNote,
    // The club's weather text (§666) travels with «Vremea», which `copiedEventValues` carries.
    weatherNote: translation.weatherNote,
    // The club's sentence for a shut door (§948) travels with the door's switch, which `copiedEventValues` carries.
    pausedNote: translation.pausedNote,
    authorStaffUserId: actor.id,
    createdAt: now,
    updatedAt: now,
  };
}

export type RepeatEventInput = {
  actor: Actor;
  eventId: string;
  /** How it recurs, until when (null: for ever), and whether the occurrences go live as they are made. */
  rule: { cadence: RepeatCadence; weekdays?: readonly Weekday[]; until: string | null; publish: boolean };
  now?: Date;
};

/**
 * The same event again, every week, fortnight or month — a standing series (`DECISIONS.md`
 * §64, §122): "every Monday and Wednesday, until 20 December, or for ever".
 *
 * The rule is written on the source, and the occurrences inside the club's series horizon (§377)
 * are created at once; from then on the maintenance job creates each week as it comes into the horizon
 * (`materializeStandingRepeats`). Each occurrence is the source — once dates follow it, the date
 * `seriesPattern` picks — shifted on the wall clock in its own zone (`addWallClockInterval`),
 * everything with a time moving with it, the slug carrying the date
 * (`alergare-de-duminica-2026-10-04`), and names the source in `repeat_of`.
 *
 * Occurrences are drafts unless `publish` is asked for **and** the source is published: a
 * published source has both languages complete (`transitionEvent` asserted that), so its copies
 * can go live without re-checking. Asking to publish needs the role that publishes.
 */
export async function repeatEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  input: RepeatEventInput,
): Promise<{ created: number; published: boolean }> {
  const now = input.now ?? new Date();

  if (!canCreateEvent(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not repeat an event`);
  }

  const [source] = await db.select().from(events).where(eq(events.id, input.eventId)).limit(1);
  if (!source) throw new DomainError("NOT_FOUND", "no such event");
  // An event whose date is to be announced (§533) has no date to repeat from: its start is the
  // organizer's provisional note, and a series would publish that note on every date it made.
  if (startHeldBack(source)) {
    throw new DomainError("VALIDATION_ERROR", "repeat: an event whose date is to be announced cannot repeat", ["repeat"]);
  }
  if (source.repeatOf) {
    throw new DomainError("VALIDATION_ERROR", "this date is part of a series already; the series repeats from its first event");
  }

  if ((input.rule.weekdays ?? []).some((day) => !WEEKDAYS.includes(day))) {
    throw new DomainError("VALIDATION_ERROR", "weekdays: 1 (Monday) to 7 (Sunday)", ["weekday"]);
  }
  // The event's own day is always in the series (§128): a Sunday run with "Wednesday" ticked
  // runs on Sundays and Wednesdays — the source is the first date, not a one-off before them.
  const ownWeekday = wallClockWeekday(source.startsAt, source.timezone) as Weekday;
  const weekdays =
    input.rule.cadence === "MONTHLY" || (input.rule.weekdays ?? []).length === 0
      ? []
      : [...new Set([...(input.rule.weekdays ?? []), ownWeekday])].sort((a, b) => a - b);
  /*
    The rule stores what was **asked** — "publish the new dates by themselves" — and each date made
    goes live only while the source is live too (`materializeSeries`). It used to store the
    effective answer, so a series started from a draft with the box ticked came out "off" for good
    and made a draft every week after the source was published (§350; the create page's
    `repeat.publish` is ticked by default now, and a new event is a draft).
  */
  const publish = input.rule.publish && source.editorialStatus === "PUBLISHED";
  if (input.rule.publish && !canTransitionEvent(input.actor.role, "IN_REVIEW", "PUBLISHED", false)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not publish`);
  }
  const rule = repeatRuleSchema.safeParse({ cadence: input.rule.cadence, weekdays, until: input.rule.until, publish: input.rule.publish });
  if (!rule.success) throw new DomainError("VALIDATION_ERROR", "until: a date, or nothing for a series without an end", ["until"]);
  const end = untilEnd(rule.data, source.timezone);
  if (end && end.getTime() <= source.startsAt.getTime()) {
    throw new DomainError("VALIDATION_ERROR", "until: the end must be after this event", ["until"]);
  }
  // Every date carries the source's hidden list (§647): judged before the rule is stored, so a refused
  // series leaves no standing rule for the job to keep failing on.
  assertCopiedHiddenList(source, source.startsAt, source.timezone);

  await db.update(events).set({ repeatRule: rule.data, updatedAt: now, updatedByStaffUserId: input.actor.id }).where(eq(events.id, source.id));
  // As far ahead as the club keeps its series (§377), read as the job reads it.
  const created = await materializeSeries(db, { ...source, repeatRule: rule.data }, rule.data, input.actor, now, await currentDeadlines(db));
  // Even with every date a draft, the source's rule is public: a date of a series is not history,
  // so it leaves the listing's past events (§275).
  revalidatePublicContent("events");
  // A new standing rule is the maintenance job's to keep extending (§122); it looks at its next
  // ping rather than at the end of the quiet it last promised (§334).
  wakeJobs("registration-maintenance");
  return { created, published: publish };
}

/** How many of a series' newest dates are compared, for each of its days of the week. */
const SERIES_COMPARED = 4;

type SeriesPattern = { row: EventRow; translations: TranslationRow[] };

/**
 * All a series edit carries (§130), as text: two dates of one series are the same when it is. A time is its hour and its distance in days from the
 * date's own day. Never the status, which no new date inherits (§483).
 */
function seriesContent({ row, translations }: SeriesPattern): string {
  const zone = row.timezone;
  const days = (date: Date) => wallDay(date, zone) / 86_400_000;
  return JSON.stringify([
    SERIES_COLUMNS.map((column) => (column === "eventStatus" ? null : column === "coHosts" ? readCoHosts(row) : row[column])),
    SERIES_TIME_COLUMNS.map((column) => row[column]).map((date) => date && [days(date) - days(row.startsAt), toWallTimeInput(date, zone).slice(11)]),
    shiftScheduleItems(readScheduleItems(row.scheduleItems), zone, { days: -days(row.startsAt) }),
    placesShown(row, translations),
    translations.map((words) => [words.locale, words.locationShort, ...SERIES_TRANSLATION_COLUMNS.map((column) => words[column])]),
  ]);
}

/**
 * Which date of a series a new one is copied from (§1155): the newest that is the same as the one before it, or the newest when no two are. What was
 * saved «Această dată și următoarele» is so on every date made afterwards: it used to be the series' first date that was copied, and no such save
 * reaches that one once it has passed. A date changed on its own is unlike its neighbours, and stays the only one of its kind.
 *
 * A series on several days of the week keeps each day's own. Where new dates go live by themselves only a published one is copied, its two languages
 * having been checked; one whose start is held back (§533) never is, as `repeatEvent` refuses such a source.
 */
async function seriesPattern<T extends Record<string, unknown>>(
  db: Database<T>,
  source: EventRow,
  rule: RepeatRule,
  publish: boolean,
): Promise<(startsAt: Date) => SeriesPattern | undefined> {
  const severalDays = rule.cadence !== "MONTHLY" && rule.weekdays.length > 1;
  const rows = await db
    .select()
    .from(events)
    .where(and(or(eq(events.id, source.id), eq(events.repeatOf, source.id)), publish ? eq(events.editorialStatus, "PUBLISHED") : undefined))
    .orderBy(desc(events.startsAt))
    .limit(SERIES_COMPARED * (severalDays ? rule.weekdays.length : 1));
  const words = await db
    .select()
    .from(eventTranslations)
    .where(inArray(eventTranslations.eventId, rows.map((row) => row.id)))
    .orderBy(asc(eventTranslations.locale));
  const dates = rows
    .filter((row) => !startHeldBack(row))
    .map((row) => ({ row, translations: words.filter((translation) => translation.eventId === row.id) }))
    .map((date) => ({ ...date, content: seriesContent(date) }));
  return (startsAt) => {
    const sameDay = severalDays ? dates.filter(({ row }) => wallClockWeekday(row.startsAt, row.timezone) === wallClockWeekday(startsAt, source.timezone)) : [];
    const compared = sameDay.length > 0 ? sameDay : dates;
    return compared.find(({ content }, at) => compared[at + 1]?.content === content) ?? compared[0];
  };
}

/**
 * The occurrences a source's rule still owes inside the club's horizon (§377) — from the latest
 * one that exists (or the source itself) up to `horizonEnd` — created in one transaction. A horizon
 * shortened later deletes nothing: the dates already created stay, and the next ones wait until
 * they come inside it. Idempotent:
 * every occurrence is a whole number of periods from the source, and a date whose address
 * already exists is skipped, never duplicated. Two indexed reads and usually no write, which
 * is what lets the job run it every quarter hour.
 *
 * The source gives the days, the addresses and whether the dates go live; what is on them is the
 * series' as it is now (`seriesPattern`, §1155).
 */
async function materializeSeries<T extends Record<string, unknown>>(
  db: Database<T>,
  source: EventRow,
  rule: RepeatRule,
  actor: Actor | null,
  now: Date,
  deadlines: Pick<Deadlines, "seriesHorizonDays">,
): Promise<number> {
  const [latest] = await db
    .select({ startsAt: sql<Date | null>`max(${events.startsAt})` })
    .from(events)
    .where(eq(events.repeatOf, source.id));
  const after = latest?.startsAt ? new Date(Math.max(new Date(latest.startsAt).getTime(), source.startsAt.getTime())) : source.startsAt;
  const before = horizonEnd(rule, source.timezone, now, deadlines);
  const dates = occurrencesBetween(source, rule, after, before);
  if (dates.length === 0) return 0;

  const sourceTranslations = await listTranslationsForEvent(db, source.id);
  const publish = rule.publish && source.editorialStatus === "PUBLISHED";

  // The slugs, all of them, checked before anything is written; a taken address means that
  // date exists — made by hand, or by a series stopped and started again — and is skipped.
  const occurrences = dates.map((startsAt) => ({
    startsAt,
    slugs: new Map(
      sourceTranslations.map((translation) => [
        translation.locale,
        `${translation.slug.replace(/-\d{4}-\d{2}-\d{2}$/, "")}-${startsAt.toISOString().slice(0, 10)}`,
      ]),
    ),
  }));
  const taken = new Set<string>();
  for (const { locale } of sourceTranslations) {
    const wanted = occurrences.map((occurrence) => occurrence.slugs.get(locale) as string);
    for (const slug of await findTakenSlugs(db, locale, wanted)) taken.add(`${locale}:${slug}`);
  }
  const free = occurrences.filter((occurrence) => !sourceTranslations.some(({ locale }) => taken.has(`${locale}:${occurrence.slugs.get(locale)}`)));
  if (free.length === 0) return 0;
  const patternOf = await seriesPattern(db, source, rule, publish);
  const fresh = free.map((occurrence) => ({ ...occurrence, pattern: patternOf(occurrence.startsAt) ?? { row: source, translations: sourceTranslations } }));
  // A date whose hidden list no longer fits its places (§647, §642) is copied to none until it is saved right.
  for (const { pattern, startsAt } of fresh) assertCopiedHiddenList(pattern.row, startsAt, pattern.row.timezone);

  const by = actor?.id ?? source.createdByStaffUserId;

  await db.transaction(async (tx) => {
    for (const { startsAt: ruled, slugs, pattern } of fresh) {
      const { row, translations } = pattern;
      // The shift is on the wall clock: the same number of days for the start and for every other
      // time the date carries (§64), so an occurrence four weeks on keeps its 08:00 across the
      // clock change even though the instants differ by 27 days and 23 hours. The day is the
      // rule's, the hour the series' own as it is now.
      const days = (wallDay(ruled, source.timezone) - wallDay(row.startsAt, row.timezone)) / 86_400_000;
      const shift = (date: Date | null) => date && addWallClockInterval(date, row.timezone, { days });
      const startsAt = addWallClockInterval(row.startsAt, row.timezone, { days });
      const [copy] = await tx
        .insert(events)
        .values({
          ...copiedEventValues(row, { id: by ?? source.updatedByStaffUserId ?? "", role: "MODERATOR" }, now),
          // A series inherits its event pages (§300): a recurring Strava club event and a Facebook
          // event with several dates keep one address for every occurrence, so the address on the
          // others is the address of this date. A duplicate does not get them.
          stravaEventUrl: row.stravaEventUrl,
          facebookEventUrl: row.facebookEventUrl,
          createdByStaffUserId: by,
          updatedByStaffUserId: by,
          repeatOf: source.id,
          startsAt,
          // The date's own status, never the source's cancellation or completion (§483).
          eventStatus: seriesDateStatus(source.eventStatus, startsAt, now),
          endsAt: shift(row.endsAt),
          raceStartsAt: shift(row.raceStartsAt),
          scheduleItems: row.scheduleItems ? shiftScheduleItems(readScheduleItems(row.scheduleItems), row.timezone, { days }) : null,
          registrationOpensAt: shift(row.registrationOpensAt),
          registrationClosesAt: shift(row.registrationClosesAt),
          ...(publish ? { editorialStatus: "PUBLISHED" as const, publishedAt: now } : {}),
        })
        .returning();

      await tx.insert(eventTranslations).values(
        translations.map((translation) => ({
          ...copiedTranslationValues(translation, copy.id, slugs.get(translation.locale) as string, { id: by ?? "", role: "MODERATOR" }, now),
          authorStaffUserId: by,
        })),
      );
      // A new date carries the checkpoints (§757), like the route: the limits are minutes from the start.
      await copyCheckpoints(tx, row.id, copy.id, now);
      // «Istoric capacitate» (§914): the date's places, made by the series — by nobody when the job made it.
      await auditPlacesChange(tx, { actorStaffUserId: actor?.id ?? null, before: null, after: copy, via: "series_generated", occupied: 0, offered: 0, now });
    }
  });

  // New dates on the listing and the calendar — the maintenance job's one public write (§122).
  // Drafts show nowhere, so a run that made only drafts expires nothing.
  if (publish) revalidatePublicContent("events");
  return fresh.length;
}

/**
 * Every standing series, brought up to the horizon (§122). Run by the maintenance job: one
 * indexed read for the sources with a rule, then `materializeSeries` per source — which on
 * most runs reads twice and writes nothing. A source whose rule is past its end keeps the rule
 * (the editor shows it as ended) and creates nothing.
 */
export async function materializeStandingRepeats<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
  /** The club's deadlines, read once by the maintenance run (§377). */
  deadlines: Pick<Deadlines, "seriesHorizonDays">,
): Promise<{ sources: number; created: number; refused: string[] }> {
  const sources = await db.select().from(events).where(sql`${events.repeatRule} IS NOT NULL`);
  let created = 0;
  const refused: string[] = [];
  for (const source of sources) {
    const rule = readRepeatRule(source.repeatRule);
    if (!rule) continue;
    try {
      created += await materializeSeries(db, source, rule, null, now, deadlines);
    } catch (error) {
      /*
        One source refused for its hidden list (§647: «Trimite-i oferta» carried its places up to the
        hidden start, §642) holds back its own dates, never the other series' — and is named back to the
        run, which counts it as an error and logs it, so a series that stopped is never silent. Any other
        refusal is a bug in the series and fails the step as before.
      */
      if (!(error instanceof HiddenListNumbersError)) throw error;
      refused.push(source.id);
    }
  }
  return { sources: sources.length, created, refused };
}

/**
 * The series' first event — the one that holds the rule — from any of its dates: the date itself
 * when it is not a copy, the event it was copied from otherwise (`repeat_of`, one level deep: a
 * copy is never copied, `repeatEvent` refuses a date that is part of a series).
 */
async function seriesSourceOf<T extends Record<string, unknown>>(db: Database<T>, eventId: string) {
  const [row] = await db
    .select({ id: events.id, repeatOf: events.repeatOf })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!row) throw new DomainError("NOT_FOUND", "no such event");
  const sourceId = row.repeatOf ?? row.id;
  const [source] = await db
    .select({ id: events.id, repeatRule: events.repeatRule, editorialStatus: events.editorialStatus })
    .from(events)
    .where(eq(events.id, sourceId))
    .limit(1);
  if (!source) throw new DomainError("NOT_FOUND", "no such event");
  return source;
}

/** Stop a series: no further occurrences are made; the ones that exist stay (the bulk verbs remove them). */
export async function stopRepeat<T extends Record<string, unknown>>(
  db: Database<T>,
  input: { actor: Actor; eventId: string; now?: Date },
): Promise<void> {
  if (!canCreateEvent(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not change a series`);
  }
  // From any date of the series (§350): the rule lives on the source, and the Recurență box offers
  // "Oprește recurența" on every date, so a copied date's id is resolved to its source.
  const source = await seriesSourceOf(db, input.eventId);
  await db
    .update(events)
    .set({ repeatRule: null, updatedAt: input.now ?? new Date(), updatedByStaffUserId: input.actor.id })
    .where(eq(events.id, source.id));
  // Without its rule the source is a one-off again, and a past one-off is history (§275).
  revalidatePublicContent("events");
}

/**
 * Switch a running series' automatic publication on or off (`DECISIONS.md` §341): whether the
 * dates the job makes from now on go live as they are made, or wait as drafts.
 *
 * The rule's `publish` flag was chosen once, with the tick under "Repetă evenimentul", and never
 * again: a series started from a draft — or without the tick — made every future date a draft
 * for good, and the only way out was to stop the series and start it again. The owner met the
 * result as "Ciornă · 1 date" on the list and could not tell the site was missing a Monday.
 *
 * Only the flag changes; the cadence, the days and the end stay as they are, and the dates that
 * already exist keep their state — publishing those is the list's bulk verb or each date's own
 * editor, which pass the checks publication has. Switching it on asks for the role that
 * publishes, as the first creation did (`repeatEvent`). It does not ask for a published source:
 * on a draft source the switch is stored and waits, because the copies of an unpublished event
 * are drafts anyway (`materializeSeries`) — the dates go live as they are made once the source is
 * live, and until then the Recurență box says the series is waiting for exactly that. Publishing
 * the source turns the switch on by itself (`transitionEvent`, §920); this is the way to turn it
 * off again, or on for a series published before that.
 */
export async function setRepeatPublish<T extends Record<string, unknown>>(
  db: Database<T>,
  input: { actor: Actor; eventId: string; publish: boolean; now?: Date },
): Promise<void> {
  if (!canCreateEvent(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not change a series`);
  }
  // From any date of the series (§350): the Recurență box offers the switch on every date.
  const source = await seriesSourceOf(db, input.eventId);
  const rule = readRepeatRule(source.repeatRule);
  if (!rule) throw new DomainError("VALIDATION_ERROR", "this series does not repeat any more; start it again from its first event");
  /*
    Switching it on while the source is a draft is stored and waits (§350, amending the hints
    branch's refusal): the rule says what was asked, and the dates go live only while the source
    is live too (`materializeSeries`) — the editor says "waiting" for exactly that state, and the
    create page's own tick stores the same thing for a new draft.
  */
  if (input.publish && !canTransitionEvent(input.actor.role, "IN_REVIEW", "PUBLISHED", false)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not publish`);
  }
  // Guarded on `repeatRule` still being set, not merely on the id: a `stopRepeat` landing
  // between the read above and this write would otherwise have this `{ ...rule, publish }` — the
  // rule as it was before the stop — write the series back into existence. With the guard, that
  // race makes this update match nothing, and the stopped series stays stopped.
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    const written = await tx
      .update(events)
      .set({ repeatRule: { ...rule, publish: input.publish }, updatedAt: now, updatedByStaffUserId: input.actor.id })
      .where(and(eq(events.id, source.id), isNotNull(events.repeatRule)))
      .returning({ id: events.id });
    if (written.length === 0 || rule.publish === input.publish) return;
    await recordAuditEvent(tx, {
      actorStaffUserId: input.actor.id,
      action: "event.repeat_publish_changed",
      entityType: "event",
      entityId: source.id,
      metadata: { from: rule.publish, to: input.publish, ...(input.eventId !== source.id ? { fromDate: input.eventId } : {}) },
      now,
    });
  });
}

/** `crosul-aniversar` → `crosul-aniversar-2`, or the first suffix nobody is using. */
async function nextFreeSlug<T extends Record<string, unknown>>(
  db: Database<T>,
  locale: Locale,
  slug: string,
): Promise<string> {
  const candidates = Array.from({ length: 50 }, (_, index) => `${slug}-${index + 2}`);
  const taken = await findTakenSlugs(db, locale, candidates);
  const free = candidates.find((candidate) => !taken.has(candidate));
  if (!free) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `there are already 50 copies of "${slug}" in ${locale}; rename one before making another`,
    );
  }
  return free;
}

export type DeleteEventInput = {
  actor: Actor;
  eventId: string;
};

/**
 * Remove an event outright — Administrator only, and never one anybody has registered for.
 *
 * Archiving is the answer for an event that happened; deletion is for a row that should not
 * exist at all. A participant's registration is not tidy-up: it carries the version of the
 * privacy notice they acknowledged and, once signed, the declaration they accepted, and
 * cascading those away to remove a duplicate would destroy the evidence AGENTS.md §10.8 exists
 * to keep. Test registrations count — "Remove test registrations" is what clears those, and it
 * is what makes a demonstration repeatable.
 */
export async function deleteEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  input: DeleteEventInput,
): Promise<void> {
  if (!canDeleteEvent(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not delete an event`);
  }

  const [current] = await db.select().from(events).where(eq(events.id, input.eventId)).limit(1);
  if (!current) throw new DomainError("NOT_FOUND", "no such event");

  const registered = await countRegistrationsForEvent(db, input.eventId);
  if (registered > 0) {
    /**
     * An event whose only registrations are **test** rows takes them with it (§176; the owner:
     * "încerc să șterg un eveniment și nu merge! e destul de grav! asta o să îmi umple baza de
     * date").
     *
     * The refusal was right and its advice was a dead end: it said "archive it instead" to
     * somebody looking at an event that was **already archived**, and the rows in the way were
     * data he had created himself to rehearse with. Nothing new is permitted here — clearing
     * test rows is already a verb on the event page (`removeTestRegistrations`), already an
     * Administrator's, and already refused in production; this is those two presses in one,
     * which is what stops a QA database filling with events nobody can remove.
     *
     * A single **real** registration still blocks the delete, and that is the rule that matters:
     * it carries the privacy notice the person acknowledged and, once signed, their declaration
     * (`AGENTS.md` §10.8). Archive is the answer there, and the message says so with the count.
     */
    const test = await countTestRegistrationsForEvent(db, input.eventId);
    const real = registered - test;
    if (real > 0 || !areTestRegistrationsAvailable()) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `this event has ${real} real registration(s) and cannot be deleted; archive it instead`,
      );
    }
    await removeTestRegistrations(db, input.actor, input.eventId);
  }

  // `event_translations` cascades from the event, and so do a group run's self-declarations
  // (§393) — whose outbox rows go first, in the same transaction, since nothing could render them.
  // A declaration covers the run's other dates too (§523): while the run has one, it moves there.
  const gpxKey = await db.transaction(async (tx) => {
    await rehomeGroupRunDeclarationsOfEvent(tx, input.eventId);
    // A held declaration (§556) left on this date refuses the delete, and the transaction with it.
    await refuseHeldGroupRunDeclarationsOfEvent(tx, input.eventId);
    await deleteGroupRunDeclarationMessagesOfEvent(tx, input.eventId);
    const [gone] = await tx.delete(events).where(eq(events.id, input.eventId)).returning({ routeGpx: events.routeGpx });
    return routeGpxKeyOf(gone?.routeGpx);
  });
  revalidatePublicContent("events");
  // Its GPX (§718) goes with it, unless another date of the series or a duplicate still names it.
  if (gpxKey) await releaseRouteGpxAfterCommit(db, [gpxKey]);
}

export type HardDeleteEventInput = {
  actor: Actor;
  eventId: string;
  /** The event's title, as the person typed it. Anything else refuses. */
  typedTitle: string;
  /** Why — kept in the audit row, which is all that survives. */
  reason: string;
  now?: Date;
};

/**
 * Erase an event **and everyone registered for it** — the hard delete.
 *
 * `deleteEvent` above refuses an event that has registrations, and refusing was right for as
 * long as the only thing behind the refusal was "archive it instead". It is not the only thing:
 * the club's own data controller had an archived event carrying two registrations he had
 * entered himself, and no way at all to remove either. "We cannot delete this" is not an answer
 * a controller can be given about his own records, and the same argument that produced
 * `deleteRegistrationByStaff` (BR-REQ-037-06 — somebody exercising their right to erasure)
 * produces this: the safe verb stays the default, and the destructive one exists, named
 * differently, behind a confirmation nobody presses by accident.
 *
 * **It is allowed in production**, and that is a decision rather than an oversight. `DECISIONS.md`
 * §30 forbids *test registrations* in production because a synthetic row would corrupt the
 * club's own counts; it says nothing about erasure, and erasure is the opposite case — the
 * environment where the club's real mistakes and its real erasure requests live is production,
 * so a verb that worked only on QA would be a verb that never worked. The environment is not
 * the guard here. The guard is: a role that may already erase each of these rows one at a time,
 * a title typed by hand, a reason, an audit row per person, an audit row for the event, and no
 * bulk control anywhere that can reach it.
 *
 * **One transaction.** The audit row for the event is written first, then every registration is
 * erased through `eraseAllRegistrationsOfEvent` — the same path a single erasure takes, so each
 * one releases its place through the allocator, takes its declaration acceptance with it, and
 * leaves its own audit row — and the event row goes last. If anything fails, nothing happened:
 * `registrations.event_id` has no `ON DELETE` clause, so a half-done version of this could not
 * commit even if it wanted to.
 *
 * **What the audit rows say, and what they do not.** The event's row carries the title, the
 * date and the counts; each registration's row carries the status it was in and the reason.
 * Not one of them carries a name, an address or an identity document — §12.12, and the whole
 * reason the verb is called erasure.
 */
export async function hardDeleteEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  input: HardDeleteEventInput,
): Promise<{ registrationsErased: number }> {
  // The role first, before the screen's own inputs are even looked at: an organizer who may not
  // do this is told that, rather than being told their reason was too short (BR-REQ-060-01).
  if (!canHardDeleteEvent(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not erase an event and its registrations`);
  }

  const plan = await readEventErasurePlan(db, input.eventId);
  if (!plan) throw new DomainError("NOT_FOUND", "no such event");

  const reason = input.reason.trim();
  if (reason.length < 3) {
    // Named, so the erase form's summary points at the box that was wrong (§315) — the form
    // posts these two names, and nothing else here is typed.
    throw new DomainError("VALIDATION_ERROR", "an erasure needs a reason; it is the only thing that survives it", ["reason"]);
  }

  /**
   * The typed confirmation. Either language's title is accepted — the organizer types the one
   * on the screen in front of them — and an event with no title at all (a draft nobody has
   * named) is confirmed by its id, which is what the screen then shows. Compared trimmed and
   * exactly: a case-insensitive match would accept a title somebody half-remembered, and the
   * whole purpose of this field is to be impossible to satisfy by accident.
   */
  const accepted = plan.titles.length > 0 ? plan.titles.map((entry) => entry.title) : [plan.eventId];
  if (!accepted.some((title) => title.trim() === input.typedTitle.trim())) {
    throw new DomainError("VALIDATION_ERROR", "the typed title does not match this event's title", ["typedTitle"]);
  }

  const now = input.now ?? new Date();

  const erased = await db.transaction(async (tx) => {
    // First, inside the transaction: the row that says this happened. It outlives the event —
    // `audit_logs.entity_id` carries no foreign key — and it is written before anything is
    // destroyed so that there is no ordering in which the destruction has no record.
    await recordAuditEvent(tx, {
      actorStaffUserId: input.actor.id,
      action: "event.hard_deleted",
      entityType: "event",
      entityId: plan.eventId,
      metadata: {
        title: accepted[0].slice(0, 200),
        startsAt: plan.startsAt.toISOString(),
        registrations: plan.total,
        confirmed: plan.confirmed,
        real: plan.real,
        test: plan.test,
        reason: reason.slice(0, 500),
      },
      now,
    });

    const registrationsErased = await eraseAllRegistrationsOfEvent(tx, input.actor, plan.eventId, reason, now);

    // `event_translations` and `registration_interests` cascade; a gallery album's `event_id`
    // and a later edition's `repeat_of` are set to null. The registrations are gone above,
    // which is the only reference that would have refused this. A group run's self-declarations
    // cascade too (§393); their outbox rows carry the signer's address and could never render
    // without them, so they go first — unless the run has another date, which they cover too and
    // move to (§523): erasing one date's registrations is not erasing a runner's declaration.
    await rehomeGroupRunDeclarationsOfEvent(tx, plan.eventId);
    // A held declaration (§556) left on this date refuses the erase, and the transaction with it.
    await refuseHeldGroupRunDeclarationsOfEvent(tx, plan.eventId);
    await deleteGroupRunDeclarationMessagesOfEvent(tx, plan.eventId);
    const [gone] = await tx.delete(events).where(eq(events.id, plan.eventId)).returning({ routeGpx: events.routeGpx });

    return { registrationsErased, gpxKey: routeGpxKeyOf(gone?.routeGpx) };
  });
  // The event, and an album that pointed at it, leave the public pages (`reads.ts` files the album
  // under both kinds, so this one call reaches it).
  revalidatePublicContent("events");
  // Its GPX (§718) goes with it, unless another date of the series or a duplicate still names it.
  if (erased.gpxKey) await releaseRouteGpxAfterCommit(db, [erased.gpxKey]);
  return { registrationsErased: erased.registrationsErased };
}
