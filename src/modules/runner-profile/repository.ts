import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { mediaAssets } from "@/db/schema/gallery";
import { type MemberProfile, memberProfiles } from "@/db/schema/member-profiles";
import { memberRaces } from "@/db/schema/member-races";
import { eventTranslations, events } from "@/db/schema/events";
import { staffUsers } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import type { Locale } from "@/i18n/routing";
import { getStorage, objectKey } from "@/modules/media/storage";
import { listShownRaces, onRaceEvent, raceDay, raceFacts, type ShownMemberRace } from "@/modules/member-races/repository";
import { ADDRESS_SHAPE, withoutDrawnLetters } from "./domain/address";

/** A member's own page, read (§1176). Who may see what is found here is `opensFor`'s, asked by the page before it draws a word. */
type Db<T extends Record<string, unknown>> = Database<T>;

export type Profile = MemberProfile & { name: string };

/** By its address, or by the one it had on its first day (`withoutDrawnLetters`): then the profile found names another, and the page leads there. */
export async function findProfile<T extends Record<string, unknown>>(db: Db<T>, address: string): Promise<Profile | undefined> {
  if (address.length > 100 || !ADDRESS_SHAPE.test(address)) return undefined;
  const asked = [address, withoutDrawnLetters(address)].filter((one) => one !== null);
  const rows = await db.select({ profile: memberProfiles, name: staffUsers.displayName }).from(memberProfiles).innerJoin(staffUsers, eq(staffUsers.id, memberProfiles.staffUserId)).where(inArray(memberProfiles.address, asked));
  const found = rows.find(({ profile }) => profile.address === address) ?? rows[0];
  return found && { ...found.profile, name: found.name };
}

export async function findOwnProfile<T extends Record<string, unknown>>(db: Db<T>, personId: string): Promise<MemberProfile | undefined> {
  const [profile] = await db.select().from(memberProfiles).where(eq(memberProfiles.staffUserId, personId));
  return profile;
}

/**
 * Whether a page opens for whoever asks for it: its owner always reads it; while it is stopped nobody else but the Administrator who may
 * let it go; then anybody, or the zone's people, as its owner chose. A page kept to oneself is closed to the Administrators too. Closed
 * says nothing more (§1178): an address is a name, and a visitor who tries one must not learn that somebody of that name has a page here.
 */
export function opensFor(profile: Pick<MemberProfile, "staffUserId" | "shownTo" | "stoppedAt">, reader: { id: string | null; inZone: boolean; administrator: boolean }): boolean {
  if (reader.id === profile.staffUserId) return true;
  if (profile.shownTo === "nobody") return false;
  if (profile.stoppedAt !== null) return reader.administrator;
  return profile.shownTo === "anyone" || reader.inZone;
}

export type RacePicture = { keyPrefix: string; webUrl: string; width: number; height: number };
const pictureOf = (row: { keyPrefix: string | null; width: number | null; height: number | null }): RacePicture | null =>
  row.keyPrefix && row.width && row.height ? { keyPrefix: row.keyPrefix, webUrl: getStorage().publicUrl(objectKey(row.keyPrefix, "web")), width: row.width, height: row.height } : null;

export type ProfileRace = Awaited<ReturnType<typeof listProfileRaces>>[number];

/** The ticked races up to `today`, the latest first; one called off was not run. Never a goal: a race run has its time. */
export async function listProfileRaces<T extends Record<string, unknown>>(db: Db<T>, personId: string, locale: Locale, today: string) {
  const rows = await db
    .select({
      id: raceFacts.id,
      name: raceFacts.name,
      raceOn: raceFacts.raceOn,
      place: raceFacts.place,
      metres: raceFacts.metres,
      link: raceFacts.link,
      slug: raceFacts.slug,
      cancelled: raceFacts.cancelled,
      kind: memberRaces.kind,
      resultSeconds: memberRaces.resultSeconds,
      elevationMetres: memberRaces.elevationMetres,
      paceSeconds: memberRaces.paceSeconds,
      personalBest: memberRaces.personalBest,
      stravaLink: memberRaces.stravaLink,
      keyPrefix: mediaAssets.keyPrefix,
      width: mediaAssets.width,
      height: mediaAssets.height,
    })
    .from(memberRaces)
    .leftJoin(events, eq(events.id, memberRaces.eventId))
    .leftJoin(eventTranslations, onRaceEvent(locale))
    .leftJoin(mediaAssets, eq(mediaAssets.id, memberRaces.pictureAssetId))
    .where(and(eq(memberRaces.staffUserId, personId), eq(memberRaces.shown, true), lte(raceDay, today)))
    .orderBy(desc(raceDay), desc(memberRaces.createdAt));
  return rows.filter((race) => !race.cancelled && (race.raceOn < today || race.resultSeconds !== null)).map(({ keyPrefix, width, height, ...race }) => ({ ...race, picture: pictureOf({ keyPrefix, width, height }) }));
}

/** The ticked races still ahead, the nearest first (§1183), as the zone's people read them: what is wanted of one only where its own tick is on. One of today's with its time written stands among the `ran` already. */
export async function listWantedRaces<T extends Record<string, unknown>>(db: Db<T>, personId: string, locale: Locale, today: string, ran: ReadonlyArray<Pick<ProfileRace, "id">>): Promise<ShownMemberRace[]> {
  const ahead = await listShownRaces(db, locale, today, [personId]);
  return ahead.filter((race) => !race.cancelled && !ran.some(({ id }) => id === race.id));
}

/** One picture of a race of theirs, for its form. */
export async function findRacePicture<T extends Record<string, unknown>>(db: Db<T>, personId: string, raceId: string): Promise<(RacePicture & { assetId: string }) | null> {
  const [row] = await db
    .select({ assetId: mediaAssets.id, keyPrefix: mediaAssets.keyPrefix, width: mediaAssets.width, height: mediaAssets.height })
    .from(memberRaces)
    .innerJoin(mediaAssets, eq(mediaAssets.id, memberRaces.pictureAssetId))
    .where(and(eq(memberRaces.id, raceId), eq(memberRaces.staffUserId, personId)));
  const picture = row && pictureOf(row);
  return picture ? { ...picture, assetId: row.assetId } : null;
}
