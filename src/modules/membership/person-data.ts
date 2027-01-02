import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { mediaAssets } from "@/db/schema/gallery";
import { memberConnections } from "@/db/schema/member-connections";
import { type MemberProfile, memberProfiles } from "@/db/schema/member-profiles";
import { type MemberRace, memberRaces } from "@/db/schema/member-races";
import { memberTiers } from "@/db/schema/member-tiers";
import { memberWatchRuns, memberWatchWorkouts } from "@/db/schema/member-watch";
import { type MemberWorkout, memberWorkouts } from "@/db/schema/member-workouts";
import { membershipRequests } from "@/db/schema/membership-requests";
import { shopOrders } from "@/db/schema/shop";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { trainingEnrolments, trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import type { Database } from "@/db/types";
import { getStorage, objectKey } from "@/modules/media/storage";
import { canonicalizeEmail } from "@/modules/participants/domain/canonical-email";
import { addDays } from "@/modules/training/domain/week";

/**
 * What the site holds about somebody as a person with an account (§1167; art. 15 GDPR) — a part of «Toate datele unei
 * persoane» (§322): the account, whatever its role; a membership request still waiting (§1165); and all the members' zone keeps
 * of theirs — the plans they were in, what they wrote at each workout and the answer to it (§1162), the workouts they put in
 * themselves (§1171), their races, goals and results and the page made of them (§1163, §1176), their picture (§1196), their shop orders (§683), and that
 * an account of theirs elsewhere is linked, never its keys (§1172) — with the runs their watch sent and which workouts went to it
 * (§1175). A coach is not named (art. 15(4)): the answer is their coach's, and that is what the person reads.
 *
 * The accounts keep the address lowercased and never canonical, so each is read through the canonicalizer and matched on the
 * canonical form (AGENTS.md §10.4) — a club's few hundred rows, for a request that is rare. The caller has asserted the reader.
 */
export type MembersZoneData = {
  accounts: Array<{ email: string; displayName: string; role: StaffUser["role"]; tier: string | null; preferredLocale: string; picture: string | null; invitedAt: Date; firstSignedInAt: Date | null }>;
  requests: Array<{ email: string; displayName: string; tier: string | null; about: string | null; preferredLocale: string; createdAt: Date }>;
  plans: Array<{ plan: string; consentedAt: Date; ownSeenAt: Date | null; joinedAt: Date; leftAt: Date | null }>;
  workouts: Array<{ plan: string; workout: string; day: string; outcome: string; metres: number | null; effort: number | null; note: string | null; reply: string | null; repliedAt: Date | null; createdAt: Date; updatedAt: Date }>;
  ownWorkouts: Array<Omit<MemberWorkout, "id" | "staffUserId">>;
  races: Array<Omit<MemberRace, "id" | "staffUserId" | "pictureAssetId"> & { picture: string | null }>;
  profile: Array<Omit<MemberProfile, "staffUserId">>;
  orders: Array<{ number: number; memberName: string; locale: string; product: string; variant: string | null; quantity: number; unitPriceBani: number; currency: string; note: string | null; status: string; placedBy: string; createdAt: Date; paidAt: Date | null; handedOverAt: Date | null; cancelledAt: Date | null }>;
  links: Array<{ provider: string; connectedAt: Date; checkedAt: Date }>;
  watchRuns: Array<{ day: string; name: string | null; metres: number | null; seconds: number | null; device: string | null; receivedAt: Date }>;
  watchWorkouts: Array<{ day: string; sentAt: Date }>;
};

/** Every row of it, for the trail of a file taken: how much, never what. */
export function membersZoneRows(zone: MembersZoneData): number {
  return Object.values(zone).reduce((total, rows) => total + rows.length, 0);
}

/** Where a picture of theirs is opened, from what the row keeps of it. */
const pictureAddress = (keyPrefix: string | null): string | null => keyPrefix && getStorage().publicUrl(objectKey(keyPrefix, "web"));

function isAddressOf(canonicalEmail: string) {
  return ({ email }: { email: string }) => {
    try {
      return canonicalizeEmail(email).canonicalEmail === canonicalEmail;
    } catch {
      return false;
    }
  };
}

export async function membersZoneDataOf<T extends Record<string, unknown>>(db: Database<T>, canonicalEmail: string): Promise<MembersZoneData> {
  const theirs = isAddressOf(canonicalEmail);
  const accountRows = (
    await db
      .select({
        id: staffUsers.id,
        email: staffUsers.email,
        displayName: staffUsers.displayName,
        role: staffUsers.role,
        tier: memberTiers.nameRo,
        preferredLocale: staffUsers.preferredLocale,
        picture: mediaAssets.keyPrefix,
        invitedAt: staffUsers.invitedAt,
        firstSignedInAt: staffUsers.firstSignedInAt,
      })
      .from(staffUsers)
      .leftJoin(memberTiers, eq(memberTiers.id, staffUsers.memberTierId))
      .leftJoin(mediaAssets, eq(mediaAssets.id, staffUsers.pictureAssetId))
      .orderBy(asc(staffUsers.invitedAt), asc(staffUsers.id))
  ).filter(theirs);
  const requests = (
    await db
      .select({
        email: membershipRequests.email,
        displayName: membershipRequests.displayName,
        tier: memberTiers.nameRo,
        about: membershipRequests.about,
        preferredLocale: membershipRequests.preferredLocale,
        createdAt: membershipRequests.createdAt,
      })
      .from(membershipRequests)
      .leftJoin(memberTiers, eq(memberTiers.id, membershipRequests.memberTierId))
      .orderBy(asc(membershipRequests.createdAt), asc(membershipRequests.id))
  ).filter(theirs);

  const ids = accountRows.map((account) => account.id);
  // The row's own id is the site's, not theirs: it joins the rest and stays out of the answer.
  const accounts = accountRows.map(({ email, displayName, role, tier, preferredLocale, picture, invitedAt, firstSignedInAt }) => ({ email, displayName, role, tier, preferredLocale, picture: pictureAddress(picture), invitedAt, firstSignedInAt }));
  if (ids.length === 0) return { accounts, requests, plans: [], workouts: [], ownWorkouts: [], races: [], profile: [], orders: [], links: [], watchRuns: [], watchWorkouts: [] };

  const plans = await db
    .select({ plan: trainingPlans.titleRo, consentedAt: trainingEnrolments.consentedAt, ownSeenAt: trainingEnrolments.ownSeenAt, joinedAt: trainingEnrolments.joinedAt, leftAt: trainingEnrolments.leftAt })
    .from(trainingEnrolments)
    .innerJoin(trainingPlans, eq(trainingPlans.id, trainingEnrolments.planId))
    .where(inArray(trainingEnrolments.staffUserId, ids))
    .orderBy(asc(trainingEnrolments.joinedAt), asc(trainingEnrolments.id));
  const workouts = (
    await db
      .select({
        plan: trainingPlans.titleRo,
        workout: trainingWorkouts.titleRo,
        startsOn: trainingPlans.startsOn,
        dayOfPlan: trainingWorkouts.day,
        outcome: trainingLogs.outcome,
        metres: trainingLogs.metres,
        effort: trainingLogs.effort,
        note: trainingLogs.note,
        reply: trainingLogs.reply,
        repliedAt: trainingLogs.repliedAt,
        createdAt: trainingLogs.createdAt,
        updatedAt: trainingLogs.updatedAt,
      })
      .from(trainingLogs)
      .innerJoin(trainingWorkouts, eq(trainingWorkouts.id, trainingLogs.workoutId))
      // Words are written on a plan's workout alone, never on one of the library.
      .innerJoin(trainingPlans, eq(trainingPlans.id, trainingWorkouts.planId))
      .where(inArray(trainingLogs.staffUserId, ids))
      .orderBy(asc(trainingLogs.createdAt), asc(trainingLogs.id))
  ).map(({ startsOn, dayOfPlan, plan, workout, ...log }) => ({ plan, workout, day: addDays(startsOn, dayOfPlan ?? 0), ...log }));
  const ownWorkouts = await db
    .select({
      day: memberWorkouts.day,
      kind: memberWorkouts.kind,
      surface: memberWorkouts.surface,
      title: memberWorkouts.title,
      steps: memberWorkouts.steps,
      plannedMetres: memberWorkouts.plannedMetres,
      plannedSeconds: memberWorkouts.plannedSeconds,
      outcome: memberWorkouts.outcome,
      metres: memberWorkouts.metres,
      seconds: memberWorkouts.seconds,
      effort: memberWorkouts.effort,
      note: memberWorkouts.note,
      stravaLink: memberWorkouts.stravaLink,
      createdAt: memberWorkouts.createdAt,
      updatedAt: memberWorkouts.updatedAt,
    })
    .from(memberWorkouts)
    .where(inArray(memberWorkouts.staffUserId, ids))
    .orderBy(asc(memberWorkouts.day), asc(memberWorkouts.id));
  const races = await db
    .select({
      eventId: memberRaces.eventId,
      name: memberRaces.name,
      raceOn: memberRaces.raceOn,
      place: memberRaces.place,
      metres: memberRaces.metres,
      link: memberRaces.link,
      goalFinish: memberRaces.goalFinish,
      goalSeconds: memberRaces.goalSeconds,
      resultSeconds: memberRaces.resultSeconds,
      elevationMetres: memberRaces.elevationMetres,
      kind: memberRaces.kind,
      paceSeconds: memberRaces.paceSeconds,
      personalBest: memberRaces.personalBest,
      stravaLink: memberRaces.stravaLink,
      picture: mediaAssets.keyPrefix,
      shown: memberRaces.shown,
      goalShown: memberRaces.goalShown,
      createdAt: memberRaces.createdAt,
      updatedAt: memberRaces.updatedAt,
    })
    .from(memberRaces)
    .leftJoin(mediaAssets, eq(mediaAssets.id, memberRaces.pictureAssetId))
    .where(inArray(memberRaces.staffUserId, ids))
    .orderBy(asc(memberRaces.raceOn), asc(memberRaces.id));
  const profile = await db
    .select({
      address: memberProfiles.address,
      shownTo: memberProfiles.shownTo,
      workoutsShownAt: memberProfiles.workoutsShownAt,
      stoppedAt: memberProfiles.stoppedAt,
      stoppedReason: memberProfiles.stoppedReason,
      createdAt: memberProfiles.createdAt,
      updatedAt: memberProfiles.updatedAt,
    })
    .from(memberProfiles)
    .where(inArray(memberProfiles.staffUserId, ids));
  const orders = await db
    .select({
      number: shopOrders.number,
      memberName: shopOrders.memberName,
      locale: shopOrders.locale,
      product: shopOrders.productTitleRo,
      variant: shopOrders.variantLabel,
      quantity: shopOrders.quantity,
      unitPriceBani: shopOrders.unitPriceBani,
      currency: shopOrders.currency,
      note: shopOrders.note,
      status: shopOrders.status,
      placedBy: shopOrders.placedBy,
      createdAt: shopOrders.createdAt,
      paidAt: shopOrders.paidAt,
      handedOverAt: shopOrders.handedOverAt,
      cancelledAt: shopOrders.cancelledAt,
    })
    .from(shopOrders)
    .where(inArray(shopOrders.memberStaffUserId, ids))
    .orderBy(asc(shopOrders.number));
  const links = await db
    .select({ provider: memberConnections.provider, connectedAt: memberConnections.connectedAt, checkedAt: memberConnections.checkedAt })
    .from(memberConnections)
    .where(inArray(memberConnections.staffUserId, ids))
    .orderBy(asc(memberConnections.connectedAt), asc(memberConnections.id));
  const watchRuns = await db
    .select({ day: memberWatchRuns.day, name: memberWatchRuns.name, metres: memberWatchRuns.metres, seconds: memberWatchRuns.seconds, device: memberWatchRuns.device, receivedAt: memberWatchRuns.receivedAt })
    .from(memberWatchRuns)
    .innerJoin(memberConnections, eq(memberConnections.id, memberWatchRuns.connectionId))
    .where(inArray(memberConnections.staffUserId, ids))
    .orderBy(asc(memberWatchRuns.day), asc(memberWatchRuns.id));
  const watchWorkouts = await db
    .select({ day: memberWatchWorkouts.day, sentAt: memberWatchWorkouts.sentAt })
    .from(memberWatchWorkouts)
    .innerJoin(memberConnections, eq(memberConnections.id, memberWatchWorkouts.connectionId))
    // One they unticked names nothing over there: it was not sent, or was taken back (§1188).
    .where(and(inArray(memberConnections.staffUserId, ids), ne(memberWatchWorkouts.workoutRef, "")))
    .orderBy(asc(memberWatchWorkouts.day), asc(memberWatchWorkouts.id));
  return { accounts, requests, plans, workouts, ownWorkouts, races: races.map((race) => ({ ...race, picture: pictureAddress(race.picture) })), profile, orders, links, watchRuns, watchWorkouts };
}
