import { and, count, eq } from "drizzle-orm";
import type { z } from "zod";
import { mediaAssets } from "@/db/schema/gallery";
import { memberRaces } from "@/db/schema/member-races";
import { staffUsers, type StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { deleteAssetsNoLongerReferenced } from "@/modules/media/references";
import { deleteAssetObjects, getStorage } from "@/modules/media/storage";
import { canOpenMembersZone, type StaffActor } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { goalFrom } from "./domain/goal";
import { clubRaceFieldsSchema, raceFieldsSchema, raceResultSchema, RACES_PER_PERSON_MAX } from "./fields";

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

/** Kept as the time over the whole race (§1180); it beats «s-o termin»; an unshown race shows no goal. A pace, or a time at a road distance, says nothing of a race with no kilometres. */
function goalOf(fields: z.output<typeof clubRaceFieldsSchema>, metres: number | null) {
  const seconds = goalFrom({ time: fields.goalTime, over: fields.goalOver, pace: fields.goalPace, by: fields.goalBy }, metres);
  if (seconds === "km") throw new DomainError("VALIDATION_ERROR", "a goal by pace, or at a road distance, needs the race's kilometres", ["km"]);
  return { goalSeconds: seconds, goalFinish: seconds === null && fields.goalFinish, shown: fields.shown, goalShown: fields.shown && fields.goalShown };
}

function raceValues(input: unknown) {
  const fields = parseOrThrow(raceFieldsSchema, input);
  return { name: fields.name, raceOn: fields.raceOn, place: fields.place, metres: fields.km, link: fields.link, ...goalOf(fields, fields.km) };
}

/** How it went (§1176), or nothing to write: what the notice in force does not describe is left as it was. */
type ResultOptions = { profileDescribed?: boolean };
function resultOf(input: unknown, { profileDescribed = false }: ResultOptions) {
  if (!profileDescribed) return null;
  const { resultTime, elevation, kind, pace, personalBest, stravaLink, pictureAssetId } = parseOrThrow(raceResultSchema, input);
  return { resultSeconds: resultTime, elevationMetres: elevation, kind, paceSeconds: pace, personalBest, stravaLink, pictureAssetId };
}

/** A picture is put on a race by whoever uploaded it: an id typed into the form shows nobody else's. */
async function assertOwnPicture<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, assetId: string | null | undefined): Promise<void> {
  if (!assetId) return;
  const [own] = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.createdByStaffUserId, actor.id)));
  if (!own) throw new DomainError("VALIDATION_ERROR", "not a picture of theirs", ["pictureAssetId"]);
}

/** The picture a save took off a race: its row goes with the save, unless something else still shows it. */
async function takenOff<T extends Record<string, unknown>>(db: Db<T>, before: string | null, after: string | null | undefined): Promise<string[]> {
  return before !== null && after !== undefined && after !== before ? deleteAssetsNoLongerReferenced(db, [before]) : [];
}

/** The files of a picture taken off a race, once its row is gone. */
async function dropFiles(keyPrefixes: readonly string[]): Promise<void> {
  if (keyPrefixes.length === 0) return;
  const storage = getStorage();
  for (const prefix of keyPrefixes) await deleteAssetObjects(storage, prefix);
}

export async function addRace<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, input: unknown, options: { club: ClubRace | null; noticeDescribes: boolean; now: Date } & ResultOptions): Promise<string> {
  assertMember(actor, options.noticeDescribes);
  const { club, now } = options;
  const result = resultOf(input, options);
  await assertOwnPicture(db, actor, result?.pictureAssetId);
  const values = club
    ? { eventId: club.id, name: club.name, raceOn: club.raceOn, place: club.place, metres: club.metres, link: null, ...goalOf(parseOrThrow(clubRaceFieldsSchema, input), club.metres) }
    : raceValues(input);
  const { id, gone } = await db.transaction(async (tx) => {
    // The account's row, locked: two presses at once count the same races and neither passes the bound.
    await tx.select({ id: staffUsers.id }).from(staffUsers).where(eq(staffUsers.id, actor.id)).for("update");
    const [{ total }] = await tx.select({ total: count() }).from(memberRaces).where(eq(memberRaces.staffUserId, actor.id));
    if (total >= RACES_PER_PERSON_MAX) throw new DomainError("CONFLICT", "too many races on one account");
    if (club) {
      // The same club race twice is the one row, brought up to date; of how it went, only what was typed now.
      const [had] = await tx.select({ id: memberRaces.id, pictureAssetId: memberRaces.pictureAssetId }).from(memberRaces).where(and(eq(memberRaces.staffUserId, actor.id), eq(memberRaces.eventId, club.id)));
      if (had) {
        const typed: Partial<NonNullable<typeof result>> = Object.fromEntries(Object.entries(result ?? {}).filter(([, value]) => value !== null));
        await tx.update(memberRaces).set({ ...values, ...typed, updatedAt: now }).where(eq(memberRaces.id, had.id));
        return { id: had.id, gone: await takenOff(tx, had.pictureAssetId, typed.pictureAssetId) };
      }
    }
    const [race] = await tx.insert(memberRaces).values({ ...values, ...result, staffUserId: actor.id, createdAt: now, updatedAt: now }).returning({ id: memberRaces.id });
    return { id: race.id, gone: [] };
  });
  await dropFiles(gone);
  return id;
}

export async function saveRace<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, raceId: string, input: unknown, options: { noticeDescribes: boolean; now: Date } & ResultOptions): Promise<void> {
  assertMember(actor, options.noticeDescribes);
  if (!isUuid(raceId)) throw new DomainError("NOT_FOUND", "no such race");
  const own = and(eq(memberRaces.id, raceId), eq(memberRaces.staffUserId, actor.id));
  const result = resultOf(input, options);
  const gone = await db.transaction(async (tx) => {
    const [race] = await tx.select({ eventId: memberRaces.eventId, metres: memberRaces.metres, pictureAssetId: memberRaces.pictureAssetId }).from(memberRaces).where(own).for("update");
    if (!race) throw new DomainError("NOT_FOUND", "no such race");
    if (result?.pictureAssetId !== race.pictureAssetId) await assertOwnPicture(tx, actor, result?.pictureAssetId);
    const values = race.eventId === null ? raceValues(input) : goalOf(parseOrThrow(clubRaceFieldsSchema, input), race.metres);
    await tx.update(memberRaces).set({ ...values, ...result, updatedAt: options.now }).where(own);
    return takenOff(tx, race.pictureAssetId, result?.pictureAssetId);
  });
  await dropFiles(gone);
}

/**
 * «Publică», ticked on the race itself (§1188; the owner: «fiecare cursă trebuie să aleg dacă e publică sau nu»), or its goal's tick beside it:
 * nothing else of the race changes. Unticked, the goal is no longer shown either, and waits for its own tick again. Taken back whatever
 * the notice in force says, as a race is deleted; shown only while it describes them.
 */
export async function tickRace<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, raceId: string, { what, on }: { what: "race" | "goal"; on: boolean }, options: { noticeDescribes: boolean; now: Date }): Promise<void> {
  assertMember(actor, options.noticeDescribes || !on);
  if (!isUuid(raceId)) throw new DomainError("NOT_FOUND", "no such race");
  const ticks = what === "goal" ? { goalShown: on } : on ? { shown: true } : { shown: false, goalShown: false };
  const changed = await db
    .update(memberRaces)
    .set({ ...ticks, updatedAt: options.now })
    .where(and(eq(memberRaces.id, raceId), eq(memberRaces.staffUserId, actor.id), what === "goal" && on ? eq(memberRaces.shown, true) : undefined))
    .returning({ id: memberRaces.id });
  if (changed.length === 0) throw new DomainError("NOT_FOUND", "no such race");
}

/** Always allowed, whatever the notice in force says: a person may take out what they wrote. */
export async function deleteRace<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, raceId: string): Promise<void> {
  if (!isUuid(raceId)) throw new DomainError("NOT_FOUND", "no such race");
  const pictures = await db.transaction(async (tx) => {
    const [gone] = await tx.delete(memberRaces).where(and(eq(memberRaces.id, raceId), eq(memberRaces.staffUserId, actor.id))).returning({ pictureAssetId: memberRaces.pictureAssetId });
    if (!gone) throw new DomainError("NOT_FOUND", "no such race");
    return gone.pictureAssetId ? deleteAssetsNoLongerReferenced(tx, [gone.pictureAssetId]) : [];
  });
  await dropFiles(pictures);
}
