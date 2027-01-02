import { and, asc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { memberConnections } from "@/db/schema/member-connections";
import { memberWatchRuns, memberWatchWorkouts } from "@/db/schema/member-watch";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { dayKey } from "@/modules/events/domain/calendar";
import { canOpenMembersZone, type StaffActor } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { type WatchAdapter, WatchError, type WatchGrants, type WatchNews } from "./adapter";
import { type Differences, differences, fingerprintOf, KEPT_OUT } from "./domain/differences";
import { signedDay } from "./domain/sign";
import { type KeptKeys, openKeys, personKey, sealKeys } from "./keys";
import { listDueWorkouts, listWorkoutsThere, watchLinkOf } from "./repository";
import { stamped } from "./signed";

/**
 * A member's own watch beside their training (§1175): linked by them, their coming workouts sent to its calendar, their runs received from
 * it, ended by them. What came from it and what went to it hang on the link (`db/schema/member-watch.ts`), so ending it deletes them.
 */
type Db<T extends Record<string, unknown>> = Database<T>;

const DAY_MS = 86_400_000;
const SOON_MS = 10 * 60_000;
/** Longer than one person's workouts may take to go (`AT_WORK_MS`) and the last request to answer. */
const HELD_MS = 120_000;
/** How long one round of sending may last: the job's caller waits for it, a page's reader does not — but at `waited`, the press that asks for it. */
export const AT_WORK_MS = { job: 10_000, press: 60_000, waited: 12_000 } as const;
export const KEYS_CHANGED_EVERY_DAYS = 7;

type Link = { id: string; personId: string; sealedKeys: string; connectedAt: Date; checkedAt: Date };
const linkColumns = {
  id: memberConnections.id,
  personId: memberConnections.staffUserId,
  sealedKeys: memberConnections.sealedKeys,
  connectedAt: memberConnections.connectedAt,
  checkedAt: memberConnections.checkedAt,
};
const allOf = and(eq(memberConnections.provider, "garmin"), ne(memberConnections.sealedKeys, ""));
const spent = (keys: KeptKeys, now: Date) => keys.expiresAt * 1000 <= now.getTime() + SOON_MS;

/** Their word given on the maker's page, changed for keys. Only while the privacy notice in force describes the link (BR-REQ-053-01). */
export async function linkWatch<T extends Record<string, unknown>>(
  db: Db<T>,
  watch: WatchAdapter,
  actor: Pick<StaffUser, "id"> & StaffActor,
  answer: Parameters<WatchAdapter["exchange"]>[0],
  { noticeDescribes, now }: { noticeDescribes: boolean; now: Date },
): Promise<void> {
  if (!canOpenMembersZone(actor)) throw new DomainError("FORBIDDEN", "only the members' zone links accounts");
  if (!noticeDescribes) throw new DomainError("FORBIDDEN", "the privacy notice in force does not describe the link with a watch");
  const keys = await watch.exchange(answer);
  const [person, grants] = await Promise.all([watch.person(keys.access), watch.grants(keys.access)]);
  if (!grants.runs && !grants.workouts) {
    await watch.revoke(keys.access);
    throw new WatchError("denied", "both boxes were left unticked");
  }
  const fresh = { sealedKeys: sealKeys({ ...keys, grants }), providerPerson: personKey(person), renewingUntil: null, connectedAt: now, checkedAt: now };
  await db.transaction(async (tx) => {
    // Somebody else's watch than the one linked before: what that one ran is not said to be this one's.
    await tx.delete(memberConnections).where(and(watchLinkOf(actor.id), sql`${memberConnections.providerPerson} IS DISTINCT FROM ${fresh.providerPerson}`));
    await tx
      .insert(memberConnections)
      .values({ ...fresh, staffUserId: actor.id, provider: "garmin" })
      .onConflictDoUpdate({ target: [memberConnections.staffUserId, memberConnections.provider], set: fresh });
  });
}

const sameWatch = (providerPerson: string) => and(eq(memberConnections.provider, "garmin"), eq(memberConnections.providerPerson, providerPerson));

/** Ours first, with its runs, whatever the maker answers: then it is asked to forget the site too. False when it did not say yes. */
export async function unlinkWatch<T extends Record<string, unknown>>(db: Db<T>, watch: WatchAdapter | null, personId: string, now: Date): Promise<{ endedThere: boolean }> {
  const [link] = await db.delete(memberConnections).where(watchLinkOf(personId)).returning({ sealedKeys: memberConnections.sealedKeys, providerPerson: memberConnections.providerPerson });
  if (!link) return { endedThere: true };
  // The same watch linked from another account of theirs: ended over there, it would end for both.
  if (link.providerPerson && (await db.select({ id: memberConnections.id }).from(memberConnections).where(sameWatch(link.providerPerson))).length > 0) return { endedThere: true };
  const keys = openKeys(link.sealedKeys);
  if (!watch || !keys) return { endedThere: false };
  try {
    await watch.revoke(spent(keys, now) ? (await watch.renew(keys.refresh)).access : keys.access);
    return { endedThere: true };
  } catch (error) {
    if (!(error instanceof WatchError)) throw error;
    return { endedThere: error.kind === "ended" };
  }
}

/** The kept keys, changed under the row's own lock: new keys and what the person allows are written by two hands that know nothing of each other. */
async function rewriteKeys<T extends Record<string, unknown>>(db: Db<T>, linkId: string, change: (kept: KeptKeys) => KeptKeys, also: { checkedAt?: Date } = {}): Promise<KeptKeys | null> {
  return db.transaction(async (tx) => {
    const [link] = await tx.select({ sealedKeys: memberConnections.sealedKeys }).from(memberConnections).where(eq(memberConnections.id, linkId)).for("update");
    const kept = link ? openKeys(link.sealedKeys) : null;
    if (!kept) return null;
    const next = change(kept);
    await tx
      .update(memberConnections)
      .set({ sealedKeys: sealKeys(next), ...also })
      .where(eq(memberConnections.id, linkId));
    return next;
  });
}

/**
 * What the maker said by itself. Written before it is answered, so that whatever was not can be brought again. Somebody the site does
 * not know — they unlinked, or their account is gone — is nobody's news.
 */
export async function receiveWatchNews<T extends Record<string, unknown>>(db: Db<T>, watch: WatchAdapter, news: readonly WatchNews[], now: Date): Promise<void> {
  for (const one of news) {
    const links = await db.select(linkColumns).from(memberConnections).where(sameWatch(personKey(one.person)));
    for (const link of links) {
      if (one.about === "run") {
        const { ref, ...run } = one.run;
        // Told again after its person renamed it there: the first name says which workout it was, and stays (§1189).
        const [kept] = await db.select({ name: memberWatchRuns.name }).from(memberWatchRuns).where(and(eq(memberWatchRuns.connectionId, link.id), eq(memberWatchRuns.providerRef, ref)));
        const fresh = { ...run, name: kept && signedDay(kept.name) && !signedDay(run.name) ? kept.name : run.name, receivedAt: now };
        await db
          .insert(memberWatchRuns)
          .values({ ...fresh, connectionId: link.id, providerRef: ref })
          .onConflictDoUpdate({ target: [memberWatchRuns.connectionId, memberWatchRuns.providerRef], set: fresh });
      } else if (one.about === "grants") {
        await rewriteKeys(db, link.id, (kept) => ({ ...kept, grants: one.grants }));
      } else if (!(await madeSince(watch, link, now))) {
        await db.delete(memberConnections).where(eq(memberConnections.id, link.id));
      }
    }
  }
}

/**
 * An end told late must not end the link its person has made since: they unlink and link again within a minute. So a link of today's is
 * asked about, and an older one is not — whoever took their word back is not kept because of an answer that may be out of date.
 */
async function madeSince(watch: WatchAdapter, { sealedKeys, connectedAt }: Link, now: Date): Promise<boolean> {
  const keys = openKeys(sealedKeys);
  if (!keys || connectedAt.getTime() < now.getTime() - DAY_MS) return false;
  try {
    const { runs, workouts } = await watch.grants(keys.access);
    return runs || workouts;
  } catch (error) {
    if (error instanceof WatchError && (error.kind === "ended" || error.kind === "denied")) return false;
    throw error;
  }
}

/** Nothing to do for this one: the calendars agree, or its person unticked the box for workouts and there is no old day to forget. */
function atRest({ sealedKeys }: Link, { send, takeBack, forget }: Differences): boolean {
  return forget.length === 0 && (send.length + takeBack.length === 0 || openKeys(sealedKeys)?.grants.workouts === false);
}

/**
 * Makes the watches' calendars say what the site does: everybody's at each run of the maintenance job (§16.2), or one person's right after
 * their press. The maker is asked for something only where the two differ — and once a week for new keys, which would otherwise die of
 * age. Answers how many links it worked on.
 */
export async function syncWatches<T extends Record<string, unknown>>(db: Db<T>, watch: WatchAdapter | null, now: Date, { personId, forMs }: { personId?: string; forMs: number }): Promise<number> {
  if (!watch) return 0;
  const today = dayKey(now, CLUB_TIME_ZONE);
  const until = Date.now() + forMs;
  let worked = 0;
  // Again after a round that did something: what was saved meanwhile found the link held, and left.
  for (let round = 0; round < 3; round += 1) {
    const links: Link[] = await db
      .select(linkColumns)
      .from(memberConnections)
      .where(and(allOf, personId ? eq(memberConnections.staffUserId, personId) : undefined))
      .orderBy(asc(memberConnections.checkedAt));
    const found = await differencesOf(db, links, today);
    let done = 0;
    for (const link of links) {
      const old = link.checkedAt.getTime() < now.getTime() - KEYS_CHANGED_EVERY_DAYS * DAY_MS;
      if (!old && atRest(link, found.get(link.id) as Differences)) continue;
      if (Date.now() > until) return worked + done;
      try {
        if (await settle(db, watch, link, { now, today, until, old })) done += 1;
      } catch (error) {
        if (!(error instanceof WatchError)) throw error;
        console.error(`[watch] ${error.kind}: ${error.message}`);
        // The rest would meet the same silence, or the same «wait»: the next run goes on.
        if (error.kind !== "refused") return worked + done;
      }
    }
    worked += done;
    if (done === 0) break;
  }
  return worked;
}

async function differencesOf<T extends Record<string, unknown>>(db: Db<T>, links: readonly Pick<Link, "id" | "personId">[], today: string): Promise<Map<string, Differences>> {
  const [due, there] = await Promise.all([
    listDueWorkouts(
      db,
      links.map((link) => link.personId),
      today,
    ),
    listWorkoutsThere(
      db,
      links.map((link) => link.id),
    ),
  ]);
  return new Map(links.map((link) => [link.id, differences(due.get(link.personId) ?? [], there.get(link.id) ?? [], today)]));
}

/** One person's calendar, by one request at a time: two would send the same workout twice. No transaction is held while the maker answers. */
async function settle<T extends Record<string, unknown>>(db: Db<T>, watch: WatchAdapter, link: Link, { now, today, until, old }: { now: Date; today: string; until: number; old: boolean }): Promise<boolean> {
  const mine = eq(memberConnections.id, link.id);
  const [held] = await db
    .update(memberConnections)
    .set({ renewingUntil: new Date(now.getTime() + HELD_MS) })
    .where(and(mine, or(isNull(memberConnections.renewingUntil), lt(memberConnections.renewingUntil, now))))
    .returning({ sealedKeys: memberConnections.sealedKeys });
  if (!held) return false;
  try {
    let keys = openKeys(held.sealedKeys);
    if (keys && (old || spent(keys, now))) {
      const fresh = await watch.renew(keys.refresh);
      keys = await rewriteKeys(db, link.id, (kept) => ({ ...kept, ...fresh }), { checkedAt: now });
    }
    if (!keys) {
      await lapse(db, link.id);
      return true;
    }
    const { send, takeBack, forget } = (await differencesOf(db, [link], today)).get(link.id) as Differences;
    if (forget.length > 0) await db.delete(memberWatchWorkouts).where(inArray(memberWatchWorkouts.id, forget.map(({ id }) => id)));
    if (!keys.grants.workouts) return true;
    const { access } = keys;
    // One that would not go must not be sent beside itself.
    const kept = new Set(takeBack.map(({ source }) => source));
    for (const { id, source, workoutRef, scheduleRef } of takeBack)
      await unlessRefused(async () => {
        await watch.takeBack(access, { workoutRef, scheduleRef });
        await noLongerThere(db, id);
        kept.delete(source);
      });
    for (const { source, workout, locale } of send.filter((one) => !kept.has(one.source))) {
      if (Date.now() > until) break;
      await unlessRefused(async () => {
        const sentAt = new Date();
        const sent = { ...(await watch.send(access, stamped(workout, locale, sentAt))), sentAt };
        await db
          .insert(memberWatchWorkouts)
          .values({ ...sent, connectionId: link.id, source, day: workout.day, fingerprint: fingerprintOf(workout) })
          // Unticked while it was on its way: the «no» stays, and learns what there is to take back.
          .onConflictDoUpdate({ target: [memberWatchWorkouts.connectionId, memberWatchWorkouts.source], set: sent });
      });
    }
    return true;
  } catch (error) {
    if (!(error instanceof WatchError) || (error.kind !== "ended" && error.kind !== "denied")) throw error;
    // Their own doing, and nobody's failure: the keys are dead, or the box for workouts is unticked now.
    if (error.kind === "ended") await lapse(db, link.id);
    else await rewriteKeys(db, link.id, (kept) => ({ ...kept, grants: { ...kept.grants, workouts: false } }));
    return true;
  } finally {
    await db.update(memberConnections).set({ renewingUntil: null }).where(mine);
  }
}

/** Taken back over there: its row goes — but for one its person unticked, meanwhile too, whose row stays as their «no» with nothing left to take back. */
async function noLongerThere<T extends Record<string, unknown>>(db: Db<T>, id: string): Promise<void> {
  const row = eq(memberWatchWorkouts.id, id);
  const stays = await db
    .update(memberWatchWorkouts)
    .set({ workoutRef: "", scheduleRef: "" })
    .where(and(row, eq(memberWatchWorkouts.fingerprint, KEPT_OUT)))
    .returning({ id: memberWatchWorkouts.id });
  if (stays.length === 0) await db.delete(memberWatchWorkouts).where(and(row, ne(memberWatchWorkouts.fingerprint, KEPT_OUT)));
}

/** One workout the maker will not take must not hold back the ones after it. */
async function unlessRefused(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof WatchError) || error.kind !== "refused") throw error;
    console.error(`[watch] a workout was refused: ${error.message}`);
  }
}

/**
 * Keys the maker refuses are thrown away and the runs stay: it may be the person's word taken back, which is told apart from this
 * (`receiveWatchNews`), or only their age. The card asks them to link it once more.
 */
async function lapse<T extends Record<string, unknown>>(db: Db<T>, linkId: string): Promise<void> {
  await db.update(memberConnections).set({ sealedKeys: "" }).where(eq(memberConnections.id, linkId));
}

/** One that goes, or may go, in the days the watch is told of: what it is called here, and its day. */
export type ComingRun = { source: string; day: string; title: string };

/**
 * The coming workouts by their `source`: `there`, the ones the watch's calendar has as they are now, `sentAt` when each went (§1199); `onTheWay`, the ones still to go;
 * `off`, the ones their person unticked, and of those `leaving`, still over there until the maker answers. `ahead`: what there is to choose
 * from in the days the watch is told of, the soonest first.
 */
export type WatchLink = { state: "none" } | { state: "lapsed" } | { state: "linked"; grants: WatchGrants; there: string[]; sentAt: ReadonlyMap<string, Date>; onTheWay: string[]; off: string[]; leaving: string[]; ahead: ComingRun[] };

export async function readWatchLink<T extends Record<string, unknown>>(db: Db<T>, personId: string, now: Date): Promise<WatchLink> {
  const [link] = await db.select(linkColumns).from(memberConnections).where(watchLinkOf(personId));
  if (!link) return { state: "none" };
  const keys = openKeys(link.sealedKeys);
  if (!keys) return { state: "lapsed" };
  const today = dayKey(now, CLUB_TIME_ZONE);
  const [dueOf, rowsOf] = await Promise.all([listDueWorkouts(db, [personId], today), listWorkoutsThere(db, [link.id])]);
  const [due, rows] = [dueOf.get(personId) ?? [], rowsOf.get(link.id) ?? []];
  const { send, takeBack, forget } = differences(due, rows, today);
  const gone = new Set([...takeBack, ...forget].map(({ id }) => id));
  const off = rows.filter(({ fingerprint }) => fingerprint === KEPT_OUT);
  const sources = (of: ReadonlyArray<{ source: string }>) => of.map(({ source }) => source);
  const there = rows.filter((row) => !gone.has(row.id) && !off.includes(row));
  return {
    state: "linked",
    grants: keys.grants,
    there: sources(there),
    sentAt: new Map(there.map(({ source, sentAt }) => [source, sentAt])),
    onTheWay: sources(send),
    off: sources(off),
    leaving: sources(off.filter(({ workoutRef }) => workoutRef !== "")),
    ahead: due
      .filter(({ open }) => open)
      .map(({ source, title, workout }) => ({ source, day: workout.day, title }))
      .toSorted((a, b) => a.day.localeCompare(b.day)),
  };
}

/**
 * Their press on one workout (§1178; the owner: «vreau un buton de sync să trimit în garmin connect»). Workouts go by themselves after every
 * save; this one goes while its person waits, and goes once more when it was sent before, for they may have deleted it over there.
 * `later`: the maker did not answer in time, and the job sends it.
 */
export async function sendToWatch<T extends Record<string, unknown>>(db: Db<T>, watch: WatchAdapter | null, personId: string, source: string, now: Date): Promise<"sent" | "later"> {
  const before = await readWatchLink(db, personId, now);
  if (!watch || before.state !== "linked" || !before.grants.workouts || ![...before.there, ...before.onTheWay].includes(source)) throw new DomainError("NOT_FOUND", "no such workout to send");
  // A digest of nothing: what is there no longer reads as ours does, so it is taken back and sent anew.
  await db
    .update(memberWatchWorkouts)
    .set({ fingerprint: "" })
    .where(and(eq(memberWatchWorkouts.source, source), inArray(memberWatchWorkouts.connectionId, db.select({ id: memberConnections.id }).from(memberConnections).where(watchLinkOf(personId)))));
  await syncWatches(db, watch, now, { personId, forMs: AT_WORK_MS.waited });
  const after = await readWatchLink(db, personId, now);
  return after.state === "linked" && after.there.includes(source) ? "sent" : "later";
}

/** How far ahead somebody may say of a run that it stays here: as far as the calendar opens. */
const CHOSEN_AHEAD_DAYS = 3660;

/**
 * Their tick on one of their coming runs (§1188; the owner: «let people choose what to sync, they can toggle individual training on and off»):
 * every one goes until they untick it. The choice is kept first, in the row that says what is over there — so a silent maker changes
 * nothing of it — and then done while they wait, or by the job.
 */
export async function chooseForWatch<T extends Record<string, unknown>>(db: Db<T>, watch: WatchAdapter | null, personId: string, source: string, goes: boolean, now: Date): Promise<void> {
  const [link] = await db.select(linkColumns).from(memberConnections).where(watchLinkOf(personId));
  const may = watch !== null && link !== undefined && openKeys(link.sealedKeys)?.grants.workouts === true;
  const one = may ? (await listDueWorkouts(db, [personId], dayKey(now, CLUB_TIME_ZONE), CHOSEN_AHEAD_DAYS)).get(personId)?.find((due) => due.open && due.source === source) : undefined;
  if (!one) throw new DomainError("NOT_FOUND", "no such workout to choose");
  const unticked = and(eq(memberWatchWorkouts.connectionId, link.id), eq(memberWatchWorkouts.source, source), eq(memberWatchWorkouts.fingerprint, KEPT_OUT));
  if (goes) {
    // With nothing of it over there it is one never sent; what has not been taken back yet reads as changed, so it is, and goes anew.
    await db.delete(memberWatchWorkouts).where(and(unticked, eq(memberWatchWorkouts.workoutRef, "")));
    await db.update(memberWatchWorkouts).set({ fingerprint: "" }).where(unticked);
  } else {
    await db
      .insert(memberWatchWorkouts)
      .values({ connectionId: link.id, source, day: one.workout.day, workoutRef: "", scheduleRef: "", fingerprint: KEPT_OUT, sentAt: now })
      .onConflictDoUpdate({ target: [memberWatchWorkouts.connectionId, memberWatchWorkouts.source], set: { fingerprint: KEPT_OUT } });
  }
  await syncWatches(db, watch, now, { personId, forMs: AT_WORK_MS.waited });
}

/** Out of the week and the record alone: the person's own copy at the maker stays theirs. */
export async function removeWatchRun<T extends Record<string, unknown>>(db: Db<T>, personId: string, runId: string): Promise<{ day: string }> {
  const [gone] = isUuid(runId)
    ? await db
        .delete(memberWatchRuns)
        .where(and(eq(memberWatchRuns.id, runId), inArray(memberWatchRuns.connectionId, db.select({ id: memberConnections.id }).from(memberConnections).where(watchLinkOf(personId)))))
        .returning({ day: memberWatchRuns.day })
    : [];
  if (!gone) throw new DomainError("NOT_FOUND", "no such run");
  return gone;
}
