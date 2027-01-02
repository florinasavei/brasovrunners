import { and, asc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { eventTranslations, events } from "@/db/schema/events";
import { memberProfiles } from "@/db/schema/member-profiles";
import { type MemberRace, memberRaces } from "@/db/schema/member-races";
import { staffUsers } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import type { Locale } from "@/i18n/routing";
import { publicLocationName } from "@/modules/events/repository";

/**
 * The members' races' reads (§1162). `listOwnRaces` is for its owner alone. `listShownRaces` and `nextShownRaces` are for
 * everybody in the zone: only ticked rows, and a goal only where its own tick is on — the column is emptied in the query, so
 * no page has to remember.
 */
type Db<T extends Record<string, unknown>> = Database<T>;

// A club race reads its name, day and place from the event while that is published; the row's own copy otherwise. It says no
// more than the race's own page (§1167): while its date is to be announced (§533), the day the member wrote it down with; while
// its place is (§328), none.
const live = sql`${events.editorialStatus} = 'PUBLISHED' and ${eventTranslations.title} is not null`;
export const raceDay = sql<string>`case when ${live} and not ${events.dateToBeAnnounced} then to_char(${events.startsAt} at time zone ${events.timezone}, 'YYYY-MM-DD') else ${memberRaces.raceOn}::text end`;
/** What a race is, for the zone's lists and for its runner's own page (§1176); joined with `events` and `onRaceEvent`. */
export const raceFacts = {
  id: memberRaces.id,
  personId: memberRaces.staffUserId,
  eventId: memberRaces.eventId,
  name: sql<string>`case when ${live} then ${eventTranslations.title} else ${memberRaces.name} end`,
  raceOn: raceDay,
  place: sql<string | null>`case when ${live} and ${events.locationToBeAnnounced} then null when ${live} then coalesce(${publicLocationName}, ${memberRaces.place}) else ${memberRaces.place} end`,
  metres: memberRaces.metres,
  link: memberRaces.link,
  slug: sql<string | null>`case when ${live} then ${eventTranslations.slug} end`,
  cancelled: sql<boolean>`coalesce(${live} and ${events.eventStatus} = 'CANCELLED', false)`,
  shown: memberRaces.shown,
  goalShown: memberRaces.goalShown,
} as const;

export const onRaceEvent = (locale: Locale) => and(eq(eventTranslations.eventId, memberRaces.eventId), eq(eventTranslations.locale, locale));

/** Whose race may be told to this person by its name: their own, and one its writer ticked «Publică» (§1162, §1188). */
export const mayReadRace = (personId: string) => or(eq(memberRaces.staffUserId, personId), eq(memberRaces.shown, true));

export type OwnRace = {
  id: string;
  personId: string;
  eventId: string | null;
  name: string;
  raceOn: string;
  place: string | null;
  metres: number | null;
  link: string | null;
  slug: string | null;
  cancelled: boolean;
  shown: boolean;
  goalShown: boolean;
  goalFinish: boolean;
  goalSeconds: number | null;
};
/** How it went, theirs to read here; others read it on the runner's own page (§1176). */
export type RaceResult = Pick<MemberRace, "resultSeconds" | "elevationMetres" | "kind" | "paceSeconds" | "personalBest" | "stravaLink" | "pictureAssetId">;
/** `profile`: the end of their page's address, where the zone's people may open it (§1176). The climb and the kind are the race's, for that page (§1183). */
export type ShownMemberRace = OwnRace & Pick<MemberRace, "elevationMetres" | "kind"> & { personName: string; profile: string | null };

export async function listOwnRaces<T extends Record<string, unknown>>(db: Db<T>, personId: string, locale: Locale): Promise<Array<OwnRace & RaceResult & Pick<MemberRace, "createdAt" | "updatedAt">>> {
  return db
    .select({
      ...raceFacts,
      goalFinish: memberRaces.goalFinish,
      goalSeconds: memberRaces.goalSeconds,
      resultSeconds: memberRaces.resultSeconds,
      elevationMetres: memberRaces.elevationMetres,
      kind: memberRaces.kind,
      paceSeconds: memberRaces.paceSeconds,
      personalBest: memberRaces.personalBest,
      stravaLink: memberRaces.stravaLink,
      pictureAssetId: memberRaces.pictureAssetId,
      createdAt: memberRaces.createdAt,
      updatedAt: memberRaces.updatedAt,
    })
    .from(memberRaces)
    .leftJoin(events, eq(events.id, memberRaces.eventId))
    .leftJoin(eventTranslations, onRaceEvent(locale))
    .where(eq(memberRaces.staffUserId, personId))
    .orderBy(asc(raceDay), asc(memberRaces.createdAt));
}

/** The races from `today` on that somebody chose to show, by day; `of` narrows them to these people (a coach's group). */
export async function listShownRaces<T extends Record<string, unknown>>(db: Db<T>, locale: Locale, today: string, of?: readonly string[]): Promise<ShownMemberRace[]> {
  if (of && of.length === 0) return [];
  return db
    .select({
      ...raceFacts,
      goalFinish: sql<boolean>`${memberRaces.goalShown} and ${memberRaces.goalFinish}`,
      goalSeconds: sql<number | null>`case when ${memberRaces.goalShown} then ${memberRaces.goalSeconds} end`,
      elevationMetres: memberRaces.elevationMetres,
      kind: memberRaces.kind,
      personName: staffUsers.displayName,
      profile: sql<string | null>`case when ${memberProfiles.shownTo} <> 'nobody' and ${memberProfiles.stoppedAt} is null then ${memberProfiles.address} end`,
    })
    .from(memberRaces)
    .innerJoin(staffUsers, eq(staffUsers.id, memberRaces.staffUserId))
    .leftJoin(memberProfiles, eq(memberProfiles.staffUserId, memberRaces.staffUserId))
    .leftJoin(events, eq(events.id, memberRaces.eventId))
    .leftJoin(eventTranslations, onRaceEvent(locale))
    .where(and(eq(memberRaces.shown, true), gte(raceDay, today), ...(of ? [inArray(memberRaces.staffUserId, [...of])] : [])))
    .orderBy(asc(raceDay), asc(memberRaces.createdAt));
}
