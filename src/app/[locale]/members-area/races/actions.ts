"use server";

import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { listUpcomingEvents } from "@/modules/events/repository";
import { noticeDescribesMemberRaces } from "@/modules/legal-documents/repository";
import { clubRacesOf } from "@/modules/member-races/club-races";
import { RACE_OUTCOME_ANCHOR, type RaceOutcome } from "@/modules/member-races/outcome";
import { addRace, deleteRace, saveRace } from "@/modules/member-races/service";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import { isDomainError } from "@/shared/errors/domain-error";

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

export async function saveRaceAction(form: FormData): Promise<void> {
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
    goalTime: text(form, "goalTime"),
    goalFinish: form.get("goalFinish") === "on",
    shown: form.get("shown") === "on",
    goalShown: form.get("goalShown") === "on",
  };
  let outcome: RaceOutcome = "saved";
  try {
    const noticeDescribes = await noticeDescribesMemberRaces(db, now);
    if (raceId) await saveRace(db, account, raceId, fields, { noticeDescribes, now });
    else {
      // The event is looked up among the ones the site lists now: an id typed into the form names nothing else.
      const club = eventId ? clubRacesOf(await listUpcomingEvents(db, "ro", now)).find((race) => race.id === eventId) : null;
      if (club === undefined) outcome = "gone";
      else await addRace(db, account, fields, { club, noticeDescribes, now });
    }
  } catch (error) {
    outcome = refusalOf(error);
  }
  back(locale, outcome);
}

export async function deleteRaceAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  let outcome: RaceOutcome = "deleted";
  try {
    await deleteRace(getDb(), account, text(form, "raceId"));
  } catch (error) {
    outcome = refusalOf(error);
  }
  back(locale, outcome);
}
