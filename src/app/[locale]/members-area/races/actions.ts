"use server";

import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { listUpcomingEvents } from "@/modules/events/repository";
import { noticeDescribesMemberRaces, noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { clubRacesOf } from "@/modules/member-races/club-races";
import { RACE_OUTCOME_ANCHOR, type RaceOutcome } from "@/modules/member-races/outcome";
import { addRace, deleteRace, saveRace, tickRace } from "@/modules/member-races/service";
import { typedRunTime } from "@/modules/member-workouts/run-time-boxes";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import { tellWatchSoon } from "@/modules/watch/soon";
import { env } from "@/shared/config/env";
import { DomainError, isDomainError } from "@/shared/errors/domain-error";
import { type FormOutcome, refused } from "@/shared/forms/outcome";

/** A member's presses on their own races (§1162). Who presses is read from the session alone; the service asks again. */
const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function pressedBy(form: FormData) {
  const locale: Locale = form.get("uiLocale") === "en" ? "en" : "ro";
  if (env.STAFF_AUTH_MODE === "disabled") notFound();
  const account = await getCurrentAccount();
  if (!account) redirect(getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members" } } }));
  if (!canOpenMembersZone(account)) notFound();
  return { locale, account };
}

function back(locale: Locale, race: RaceOutcome): never {
  redirect(`${getPathname({ locale, href: { pathname: "/members-area/races", query: { race } } })}#${RACE_OUTCOME_ANCHOR}`);
}

function refusalOf(error: unknown): RaceOutcome {
  if (!isDomainError(error)) throw error;
  if (error.code === "VALIDATION_ERROR") return "wrong";
  return error.code === "CONFLICT" ? "tooMany" : "gone";
}

/** A refused save returns, so every box comes back as typed (§315). */
export async function saveRaceAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const { locale, account } = await pressedBy(form);
  const db = getDb();
  const now = new Date();
  const raceId = text(form, "raceId");
  const eventId = text(form, "eventId");
  const fields = {
    name: text(form, "name"),
    raceOn: text(form, "raceOn"),
    place: text(form, "place"),
    km: text(form, "km"),
    link: text(form, "link"),
    goalTime: typedRunTime(form, "goalTime"),
    goalOver: text(form, "goalOver"),
    goalPace: text(form, "goalPace"),
    goalBy: text(form, "goalBy") || undefined,
    goalFinish: form.get("goalFinish") === "on",
    shown: form.get("shown") === "on",
    goalShown: form.get("goalShown") === "on",
    resultTime: typedRunTime(form, "resultTime"),
    elevation: text(form, "elevation"),
    kind: text(form, "kind"),
    pace: text(form, "pace"),
    personalBest: text(form, "personalBest"),
    stravaLink: text(form, "stravaLink"),
    pictureAssetId: text(form, "pictureAssetId"),
  };
  try {
    const [noticeDescribes, profileDescribed] = await Promise.all([noticeDescribesMemberRaces(db, now), noticeDescribesRunnerProfile(db, now)]);
    const options = { noticeDescribes, profileDescribed, now };
    if (raceId) await saveRace(db, account, raceId, fields, options);
    else {
      // The event is looked up among the ones the site lists now: an id typed into the form names nothing else.
      const club = eventId ? clubRacesOf(await listUpcomingEvents(db, "ro", now)).find((race) => race.id === eventId) : null;
      if (club === undefined) throw new DomainError("NOT_FOUND", "no such race of the club's");
      await addRace(db, account, fields, { ...options, club });
    }
  } catch (error) {
    return refused(error, form);
  }
  tellWatchSoon(account.id);
  back(locale, "saved");
}

/** «Publică», or its goal's tick, on the race itself (§1188). The page is drawn again where it stands: the tick is the answer, and a race gone meanwhile has none. */
export async function tickRaceAction(form: FormData): Promise<void> {
  const { account } = await pressedBy(form);
  const db = getDb();
  const now = new Date();
  try {
    await tickRace(db, account, text(form, "raceId"), { what: text(form, "what") === "goal" ? "goal" : "race", on: form.get("on") === "on" }, { noticeDescribes: await noticeDescribesMemberRaces(db, now), now });
  } catch (error) {
    if (!isDomainError(error)) throw error;
  }
  refresh();
}

export async function deleteRaceAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  let outcome: RaceOutcome = "deleted";
  try {
    await deleteRace(getDb(), account, text(form, "raceId"));
    tellWatchSoon(account.id);
  } catch (error) {
    outcome = refusalOf(error);
  }
  back(locale, outcome);
}
