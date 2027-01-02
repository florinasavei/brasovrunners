import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import { type MemberConnection, memberConnections } from "@/db/schema/member-connections";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { isRun, type StravaActivity, type StravaClient, StravaError } from "@/infrastructure/strava/strava-client";
import { isDatabaseAwayError } from "@/modules/resilience/domain/database-away";
import { canOpenMembersZone, type StaffActor } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { withWords } from "./described";
import { type LinkKeys, openKeys, sealKeys } from "./keys";

/**
 * A member's Strava account beside their training (§1172): linked by them, read when they open the page, ended by them. Only the
 * keys are kept; an activity goes from Strava to its owner's page and nowhere else — Strava's agreement forbids storing it, adding it
 * up or showing it to anybody else, so «Evidența mea» never counts one. What goes the other way goes by its owner's press alone (§1199).
 */
type Db<T extends Record<string, unknown>> = Database<T>;
type Link = Pick<MemberConnection, "id" | "sealedKeys">;

/**
 * `ended`: they took their word back at Strava, and the link here is gone with it. `away`: Strava did not answer. `all`: their runs and, while
 * the privacy notice in force describes them, every other sport (§1195), as Strava orders them.
 */
export type StravaRuns = { state: "none" } | { state: "runs"; runs: StravaActivity[]; all: StravaActivity[]; /** When they were read (§1199). */ readAt: Date; /** Whether their person let the site write there. */ writes: boolean } | { state: "ended" } | { state: "away" };

/** Longer than one answer of Strava's may take (`strava-client.ts`). */
const RENEWING_MS = 20_000;
const SOON_MS = 5 * 60_000;
export const CHECKED_EVERY_DAYS = 7;
const CHECKED_AT_ONCE = 10;

const theirs = (personId: string) => and(eq(memberConnections.staffUserId, personId), eq(memberConnections.provider, "strava"));

export async function hasStravaLink<T extends Record<string, unknown>>(db: Db<T>, personId: string): Promise<boolean> {
  return (await db.select({ id: memberConnections.id }).from(memberConnections).where(theirs(personId))).length > 0;
}

/** Their word given at Strava, changed for keys. Only while the privacy notice in force describes the link (BR-REQ-053-01). */
export async function linkStrava<T extends Record<string, unknown>>(db: Db<T>, strava: StravaClient, actor: Pick<StaffUser, "id"> & StaffActor, code: string, { noticeDescribes, writes = false, now }: { noticeDescribes: boolean; /** They let the site write there too (§1199). */ writes?: boolean; now: Date }): Promise<void> {
  if (!canOpenMembersZone(actor)) throw new DomainError("FORBIDDEN", "only the members' zone links accounts");
  if (!noticeDescribes) throw new DomainError("FORBIDDEN", "the privacy notice in force does not describe the link with Strava");
  const fresh = { sealedKeys: sealKeys({ ...(await strava.exchange(code)), writes }), renewingUntil: null, connectedAt: now, checkedAt: now };
  await db
    .insert(memberConnections)
    .values({ ...fresh, staffUserId: actor.id, provider: "strava" })
    .onConflictDoUpdate({ target: [memberConnections.staffUserId, memberConnections.provider], set: fresh });
}

/** Ours first, whatever Strava answers: then it is asked to forget the site too. False when it did not say yes. */
export async function unlinkStrava<T extends Record<string, unknown>>(db: Db<T>, strava: StravaClient | null, personId: string): Promise<{ endedThere: boolean }> {
  const [link] = await db.delete(memberConnections).where(theirs(personId)).returning({ sealedKeys: memberConnections.sealedKeys });
  if (!link) return { endedThere: true };
  const keys = openKeys(link.sealedKeys);
  if (!strava || !keys) return { endedThere: false };
  try {
    await strava.revoke(keys.refresh);
    return { endedThere: true };
  } catch (error) {
    if (!(error instanceof StravaError)) throw error;
    return { endedThere: false };
  }
}

/**
 * New keys for old ones, asked by one request at a time: a refresh key dies when it is used, so a second request with the same one
 * would read its own refusal as the person's. No transaction is held while Strava answers. Null: the link is over, and deleted.
 */
async function renewKeys<T extends Record<string, unknown>>(db: Db<T>, strava: StravaClient, link: Link, now: Date): Promise<LinkKeys | null> {
  const mine = eq(memberConnections.id, link.id);
  const [claimed] = await db
    .update(memberConnections)
    .set({ renewingUntil: new Date(now.getTime() + RENEWING_MS) })
    .where(and(mine, eq(memberConnections.sealedKeys, link.sealedKeys), or(isNull(memberConnections.renewingUntil), lt(memberConnections.renewingUntil, now))))
    .returning({ id: memberConnections.id });
  if (!claimed) throw new StravaError("busy", "another request is renewing these keys");
  const old = openKeys(link.sealedKeys);
  let keys: LinkKeys | null = null;
  try {
    keys = old && { ...(await strava.renew(old.refresh)), writes: old.writes };
  } catch (error) {
    if (!(error instanceof StravaError && error.kind === "ended")) {
      await db.update(memberConnections).set({ renewingUntil: null }).where(mine);
      throw error;
    }
  }
  if (!keys) {
    await db.delete(memberConnections).where(mine);
    return null;
  }
  await db.update(memberConnections).set({ sealedKeys: sealKeys(keys), renewingUntil: null, checkedAt: now }).where(mine);
  return keys;
}

/** What Strava answers to somebody's own key, a new one where theirs is spent. Null: the link is over, and deleted. */
async function withKeys<T extends Record<string, unknown>, Out>(db: Db<T>, strava: StravaClient, link: Link, now: Date, ask: (keys: LinkKeys) => Promise<Out>): Promise<Out | null> {
  const kept = openKeys(link.sealedKeys);
  if (kept && kept.expiresAt * 1000 > now.getTime() + SOON_MS) {
    try {
      return await ask(kept);
    } catch (error) {
      // A key refused before its hour: the person ended the link at Strava, and asking for new keys says so for certain.
      if (!(error instanceof StravaError && error.kind === "ended")) throw error;
    }
  }
  const keys = await renewKeys(db, strava, link, now);
  return keys && ask(keys);
}

const linkOf = async <T extends Record<string, unknown>>(db: Db<T>, personId: string): Promise<Link | undefined> => (await db.select({ id: memberConnections.id, sealedKeys: memberConnections.sealedKeys }).from(memberConnections).where(theirs(personId)))[0];

const told = (error: unknown) => console.error("[strava]", error instanceof StravaError ? `${error.kind}: ${error.message}` : "the database did not answer");

/** The person's latest activities, asked of Strava now and kept nowhere. Whichever of the two is silent, the card says so and the page stands. */
export async function readStravaRuns<T extends Record<string, unknown>>(db: Db<T>, strava: StravaClient | null, personId: string, now: Date, { everySport = false }: { everySport?: boolean } = {}): Promise<StravaRuns> {
  try {
    const link = await linkOf(db, personId);
    if (!link) return { state: "none" };
    if (!strava) return { state: "away" };
    const read = await withKeys(db, strava, link, now, async ({ access, writes }): Promise<StravaRuns> => {
      const all = await strava.activities(access);
      const runs = all.filter(isRun);
      return { state: "runs", runs, all: everySport ? all : runs, readAt: now, writes };
    });
    return read ?? { state: "ended" };
  } catch (error) {
    if (!(error instanceof StravaError) && !isDatabaseAwayError(error)) throw error;
    told(error);
    return { state: "away" };
  }
}

/**
 * The words they were shown, into the description of a run of theirs on Strava (§1199): only at their press, and only for whoever let the site write
 * there. What they wrote there stays, so it is read first, and kept nowhere. Their key opens their own activities and no others. False when
 * Strava did not take them; pressed again, they stand there once.
 */
export async function writeOnStrava<T extends Record<string, unknown>>(db: Db<T>, strava: StravaClient, personId: string, { activity, words }: { activity: string; words: string }, now: Date): Promise<boolean> {
  const link = await linkOf(db, personId);
  if (!link || !openKeys(link.sealedKeys)?.writes) throw new DomainError("FORBIDDEN", "this account does not let the site write on Strava");
  try {
    const written = await withKeys(db, strava, link, now, async ({ access }) => {
      await strava.describe(access, activity, withWords(await strava.description(access, activity), words));
      return true;
    });
    return written === true;
  } catch (error) {
    if (!(error instanceof StravaError)) throw error;
    told(error);
    return false;
  }
}

/** The maintenance job's own look (§16.2): a link nobody opened for a week is tried, and deleted if its person ended it at Strava. */
export async function checkStravaLinks<T extends Record<string, unknown>>(db: Db<T>, strava: StravaClient | null, now: Date): Promise<number> {
  if (!strava) return 0;
  const links = await db
    .select({ id: memberConnections.id, sealedKeys: memberConnections.sealedKeys })
    .from(memberConnections)
    .where(and(eq(memberConnections.provider, "strava"), lt(memberConnections.checkedAt, new Date(now.getTime() - CHECKED_EVERY_DAYS * 86_400_000))))
    .orderBy(asc(memberConnections.checkedAt))
    .limit(CHECKED_AT_ONCE);
  let ended = 0;
  for (const link of links) {
    try {
      if ((await renewKeys(db, strava, link, now)) === null) ended += 1;
    } catch (error) {
      if (!(error instanceof StravaError)) throw error;
      // Strava is not answering: the rest would wait for the same silence, and the next run asks again.
      break;
    }
  }
  return ended;
}
