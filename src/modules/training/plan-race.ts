import { and, asc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { eventTranslations, events } from "@/db/schema/events";
import { memberRaces } from "@/db/schema/member-races";
import { type TrainingPlan, trainingPlans } from "@/db/schema/training";
import type { Database } from "@/db/types";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { commonAnchor, ownAnchor } from "@/modules/member-races/domain/common";
import { type RaceToChoose, sameRace } from "@/modules/member-races/domain/races";
import { mayReadRace, onRaceEvent, raceFacts } from "@/modules/member-races/repository";
import { inPlanNow } from "./repository";

/**
 * The race a plan leads to (§1199; the owner, 2027-01-02: «vreau să pot lega planul de antrenament de o anumită cursă»): one that somebody wrote at
 * «Curse», read from there every time, so a day or a length changed there is changed at the plan. It is told to whoever may read it there and to
 * nobody else (`mayReadRace`): of a race not ticked «Publică» the privacy notice says that its writer alone sees it (BR-REQ-053-01).
 */
type Db<T extends Record<string, unknown>> = Database<T>;

export type PlanRace = RaceToChoose & { shown: boolean };
const facts = { id: raceFacts.id, personId: raceFacts.personId, eventId: raceFacts.eventId, name: raceFacts.name, raceOn: raceFacts.raceOn, metres: raceFacts.metres, cancelled: raceFacts.cancelled, shown: raceFacts.shown } as const;

/** The races these plans lead to, by `raceId`, of those this person may read. */
export async function racesOfPlans<T extends Record<string, unknown>>(db: Db<T>, plans: readonly Pick<TrainingPlan, "raceId">[], readerId: string, locale: Locale): Promise<Map<string | null, PlanRace>> {
  const ids = [...new Set(plans.flatMap(({ raceId }) => raceId ?? []))];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select(facts)
    .from(memberRaces)
    .leftJoin(events, eq(events.id, memberRaces.eventId))
    .leftJoin(eventTranslations, onRaceEvent(locale))
    .where(and(inArray(memberRaces.id, ids), mayReadRace(readerId)));
  return new Map(rows.map((race) => [race.id, race]));
}

/** As one reader meets it at the plan: `href`, where it stands at «Curse» for them, null once it is in neither list there; `mine`, whether they have it among their own; `alone`, whether nobody else reads it. */
export type RaceAtPlan = PlanRace & { href: string | null; mine: boolean; alone: boolean };

export function raceAtPlan(race: PlanRace | undefined, own: readonly RaceToChoose[], { readerId, today, locale }: { readerId: string; today: string; locale: Locale }): RaceAtPlan | null {
  if (!race) return null;
  const written = race.personId === readerId ? race : own.find((one) => sameRace(one, race));
  const at = (query: Record<string, string>, anchor: string) => `${getPathname({ locale, href: { pathname: "/members-area/races", query } })}#${anchor}`;
  return { ...race, href: written ? at({}, ownAnchor(written)) : race.raceOn >= today ? at({ view: "all" }, commonAnchor(race)) : null, mine: written !== undefined, alone: race.personId === readerId && !race.shown };
}

export type PlanToRace = { id: string; title: string; href: string; race: PlanRace };

/** For «Curse», the plans that lead to a race: the ones shown to every member, and the ones this person leads or is in; each to the page that is theirs of it. */
export async function listPlansToRaces<T extends Record<string, unknown>>(db: Db<T>, personId: string, locale: Locale): Promise<PlanToRace[]> {
  const joined = inPlanNow(personId);
  const rows = await db
    .select({ id: trainingPlans.id, titleRo: trainingPlans.titleRo, titleEn: trainingPlans.titleEn, coachId: trainingPlans.coachStaffUserId, joined: sql<boolean>`${joined}`, race: facts })
    .from(trainingPlans)
    .innerJoin(memberRaces, eq(memberRaces.id, trainingPlans.raceId))
    .leftJoin(events, eq(events.id, memberRaces.eventId))
    .leftJoin(eventTranslations, onRaceEvent(locale))
    .where(and(mayReadRace(personId), or(isNotNull(trainingPlans.publishedAt), eq(trainingPlans.coachStaffUserId, personId), joined)))
    .orderBy(asc(trainingPlans.startsOn), asc(trainingPlans.titleRo));
  return rows.map(({ id, titleRo, titleEn, coachId, joined, race }) => ({
    id,
    title: locale === "en" ? titleEn : titleRo,
    href: getPathname({ locale, href: { pathname: coachId === personId && !joined ? "/members-area/coach/[planId]" : "/members-area/training/[planId]", params: { planId: id } } }),
    race,
  }));
}
