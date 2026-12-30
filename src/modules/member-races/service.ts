import { and, count, eq } from "drizzle-orm";
import type { z } from "zod";
import { memberRaces } from "@/db/schema/member-races";
import { staffUsers, type StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { canOpenMembersZone, type StaffActor } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { clubRaceFieldsSchema, raceFieldsSchema, RACES_PER_PERSON_MAX } from "./fields";

/**
 * A member's own races (§1162): written, changed and deleted by that account alone — every write names the owner in its
 * condition, so somebody else's race is «not found», never «not yours». Saved only while the privacy notice in force
 * describes them (BR-REQ-053-01). No audit row: the row is the person's own note about themselves.
 */
type Actor = Pick<StaffUser, "id"> & StaffActor;
type Db<T extends Record<string, unknown>> = Database<T>;
/** One of the club's races, as the site lists it now. */
export type ClubRace = { id: string; name: string; raceOn: string; place: string | null; metres: number | null };

function parseOrThrow<Out>(schema: z.ZodType<Out>, value: unknown): Out {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const paths = parsed.error.issues.map((issue) => String(issue.path[0] ?? ""));
  throw new DomainError("VALIDATION_ERROR", parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "), [...new Set(paths.filter(Boolean))]);
}

function assertMember(actor: Actor, noticeDescribes: boolean): void {
  if (!canOpenMembersZone(actor)) throw new DomainError("FORBIDDEN", "only the members' zone keeps races");
  if (!noticeDescribes) throw new DomainError("FORBIDDEN", "the privacy notice in force does not describe the members' races");
}

/** A time beats «s-o termin»; an unshown race shows no goal. */
function goalOf(fields: z.output<typeof clubRaceFieldsSchema>) {
  return { goalSeconds: fields.goalTime, goalFinish: fields.goalTime === null && fields.goalFinish, shown: fields.shown, goalShown: fields.shown && fields.goalShown };
}

function raceValues(input: unknown) {
  const fields = parseOrThrow(raceFieldsSchema, input);
  return { name: fields.name, raceOn: fields.raceOn, place: fields.place, metres: fields.km, link: fields.link, ...goalOf(fields) };
}

export async function addRace<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, input: unknown, options: { club: ClubRace | null; noticeDescribes: boolean; now: Date }): Promise<string> {
  assertMember(actor, options.noticeDescribes);
  const { club, now } = options;
  const values = club
    ? { eventId: club.id, name: club.name, raceOn: club.raceOn, place: club.place, metres: club.metres, link: null, ...goalOf(parseOrThrow(clubRaceFieldsSchema, input)) }
    : raceValues(input);
  return db.transaction(async (tx) => {
    // The account's row, locked: two presses at once count the same races and neither passes the bound.
    await tx.select({ id: staffUsers.id }).from(staffUsers).where(eq(staffUsers.id, actor.id)).for("update");
    const [{ total }] = await tx.select({ total: count() }).from(memberRaces).where(eq(memberRaces.staffUserId, actor.id));
    if (total >= RACES_PER_PERSON_MAX) throw new DomainError("CONFLICT", "too many races on one account");
    if (club) {
      // The same club race twice is the one row, brought up to date.
      const [had] = await tx.update(memberRaces).set({ ...values, updatedAt: now }).where(and(eq(memberRaces.staffUserId, actor.id), eq(memberRaces.eventId, club.id))).returning({ id: memberRaces.id });
      if (had) return had.id;
    }
    const [race] = await tx.insert(memberRaces).values({ ...values, staffUserId: actor.id, createdAt: now, updatedAt: now }).returning({ id: memberRaces.id });
    return race.id;
  });
}

export async function saveRace<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, raceId: string, input: unknown, options: { noticeDescribes: boolean; now: Date }): Promise<void> {
  assertMember(actor, options.noticeDescribes);
  if (!isUuid(raceId)) throw new DomainError("NOT_FOUND", "no such race");
  const own = and(eq(memberRaces.id, raceId), eq(memberRaces.staffUserId, actor.id));
  await db.transaction(async (tx) => {
    const [race] = await tx.select({ eventId: memberRaces.eventId }).from(memberRaces).where(own).for("update");
    if (!race) throw new DomainError("NOT_FOUND", "no such race");
    const values = race.eventId === null ? raceValues(input) : goalOf(parseOrThrow(clubRaceFieldsSchema, input));
    await tx.update(memberRaces).set({ ...values, updatedAt: options.now }).where(own);
  });
}

/** Always allowed, whatever the notice in force says: a person may take out what they wrote. */
export async function deleteRace<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, raceId: string): Promise<void> {
  const gone = isUuid(raceId) ? await db.delete(memberRaces).where(and(eq(memberRaces.id, raceId), eq(memberRaces.staffUserId, actor.id))).returning({ id: memberRaces.id }) : [];
  if (gone.length === 0) throw new DomainError("NOT_FOUND", "no such race");
}
