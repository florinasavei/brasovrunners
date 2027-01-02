"use server";

import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { noticeDescribesOwnWorkoutsSeen, noticeDescribesTrainingPlans } from "@/modules/legal-documents/repository";
import { askedView, type TrainingView, viewQuery } from "@/modules/member-workouts/views";
import { canCoach, canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount, teamAgreementOwedFor } from "@/modules/staff-identity/session";
import { isDay } from "@/modules/training/domain/week";
import { TRAINING_OUTCOME_ANCHOR, isTrainingRefusal, type TrainingOutcome } from "@/modules/training/outcome";
import {
  copyPlan,
  createPlan,
  createWorkout,
  deletePlan,
  deleteWorkout,
  joinPlan,
  leavePlan,
  repeatWeek,
  replyToLog,
  savePlan,
  saveWorkout,
  setOwnSeen,
  setPlanPublished,
  writeLog,
} from "@/modules/training/service";
import { fillEnglish } from "@/modules/training/translate";
import { tellWatchSoon } from "@/modules/watch/soon";
import { env } from "@/shared/config/env";
import { isDomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { type FormOutcome, refused } from "@/shared/forms/outcome";

/**
 * The training plans' presses (§1162), a member's and a coach's. Who presses is read from the session and nowhere else; the
 * service asserts the right again (BR-REQ-060-01). A small press redirects back with one code (`?training=`), as the shop's
 * do; a refused save of a plan or a workout returns, so every box comes back as typed (§315).
 */
function toLocale(value: FormDataEntryValue | null): Locale {
  return value === "en" ? "en" : "ro";
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

async function accountOrSignIn(locale: Locale) {
  if (env.STAFF_AUTH_MODE === "disabled") notFound();
  const account = await getCurrentAccount();
  if (!account) redirect(getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members" } } }));
  if (!canOpenMembersZone(account)) notFound();
  return account;
}

async function coachOrNothing(locale: Locale) {
  const account = await accountOrSignIn(locale);
  if (!canCoach(account)) notFound();
  // The team's undertaking, as at every press of the backoffice (§1006, §1167): nothing is done, and the tab sends them to it.
  if (await teamAgreementOwedFor(account)) redirect(getPathname({ locale, href: "/members-area/coach" }));
  return account;
}

type Screen = { at: "plan"; planId: string; week?: number; anchor?: string } | { at: "plans"; day?: string; view?: TrainingView; anchor?: string } | { at: "coachPlan"; planId: string; week?: number; who?: string; anchor?: string } | { at: "coach"; from?: string; anchor?: string };

function back(locale: Locale, screen: Screen, outcome: TrainingOutcome): never {
  // A plan's page counts its weeks; «Antrenamente» is named by the day (§1177) and how it is looked at (§1178).
  const place = "day" in screen && screen.day ? { ...viewQuery(screen.view ?? "month"), day: screen.day } : "week" in screen && screen.week !== undefined && screen.week >= 0 ? { week: String(screen.week + 1) } : {};
  const query = { training: outcome, ...place, ...("who" in screen && screen.who ? { who: screen.who } : {}), ...("from" in screen && screen.from ? { from: screen.from } : {}) };
  const path =
    screen.at === "plans"
      ? getPathname({ locale, href: { pathname: "/members-area/training", query } })
      : screen.at === "coach"
        ? getPathname({ locale, href: { pathname: "/members-area/coach", query } })
        : screen.at === "plan"
          ? getPathname({ locale, href: { pathname: "/members-area/training/[planId]", params: { planId: screen.planId }, query } })
          : getPathname({ locale, href: { pathname: "/members-area/coach/[planId]", params: { planId: screen.planId }, query } });
  const anchor = !isTrainingRefusal(outcome) && "anchor" in screen && screen.anchor ? screen.anchor : TRAINING_OUTCOME_ANCHOR;
  redirect(`${path}#${anchor}`);
}

/** The service's refusal as the page's sentence; anything else is a real error and surfaces. */
function refusalOf(error: unknown, conflict: TrainingOutcome): TrainingOutcome {
  if (!isDomainError(error)) throw error;
  if (error.code === "VALIDATION_ERROR") return error.fields.includes("consent") ? "consentMissing" : "wrong";
  return error.code === "CONFLICT" ? conflict : "gone";
}

const weekOf = (form: FormData): number | undefined => (/^\d{1,2}$/.test(text(form, "week")) ? Number(text(form, "week")) : undefined);

// --- The member ------------------------------------------------------------------------------------------------------------

export async function joinPlanAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const account = await accountOrSignIn(locale);
  const planId = text(form, "planId");
  const db = getDb();
  const now = new Date();
  let outcome: TrainingOutcome = "joined";
  try {
    const [noticeDescribes, mayShowOwn] = await Promise.all([noticeDescribesTrainingPlans(db, now), noticeDescribesOwnWorkoutsSeen(db, now)]);
    await joinPlan(db, account, planId, { consented: form.get("consent") === "on", coachId: text(form, "coachId"), noticeDescribes, ownSeen: mayShowOwn && form.get("ownSeen") === "on" }, now);
  } catch (error) {
    outcome = refusalOf(error, "gone");
  }
  if (outcome === "joined") tellWatchSoon(account.id);
  back(locale, outcome === "gone" ? { at: "plans" } : { at: "plan", planId }, outcome);
}

/** «Antrenorul vede și ce îmi pun eu» (§1195), where it stands: the page drawn again is the answer, as at a race's «Publică» (§1188). */
export async function setOwnSeenAction(form: FormData): Promise<void> {
  const account = await accountOrSignIn(toLocale(form.get("uiLocale")));
  const db = getDb();
  const now = new Date();
  try {
    await setOwnSeen(db, account, text(form, "planId"), form.get("on") === "on", { noticeDescribes: await noticeDescribesOwnWorkoutsSeen(db, now), now });
  } catch (error) {
    if (!isDomainError(error)) throw error;
  }
  refresh();
}

export async function leavePlanAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const account = await accountOrSignIn(locale);
  let outcome: TrainingOutcome = "left";
  try {
    const erase = form.get("erase") === "on";
    const { left } = await leavePlan(getDb(), account, text(form, "planId"), erase, new Date());
    if (erase && !left) outcome = "erased";
  } catch (error) {
    outcome = refusalOf(error, "gone");
  }
  if (outcome === "left") tellWatchSoon(account.id);
  back(locale, { at: "plans" }, outcome);
}

export async function writeLogAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const account = await accountOrSignIn(locale);
  const workoutId = text(form, "workoutId");
  const day = text(form, "mine");
  let outcome: TrainingOutcome = "logged";
  try {
    await writeLog(getDb(), account, workoutId, { outcome: text(form, "outcome"), km: text(form, "km"), effort: text(form, "effort"), note: text(form, "note") }, new Date());
  } catch (error) {
    outcome = refusalOf(error, "gone");
  }
  const anchor = `workout-${workoutId}`;
  back(locale, isDay(day) ? { at: "plans", day, view: askedView(form.get("view")), anchor } : { at: "plan", planId: text(form, "planId"), week: weekOf(form), anchor }, outcome);
}

// --- The coach -------------------------------------------------------------------------------------------------------------

const planFields = (form: FormData) => ({
  titleRo: text(form, "titleRo"),
  titleEn: text(form, "titleEn"),
  descriptionRo: text(form, "descriptionRo"),
  descriptionEn: text(form, "descriptionEn"),
  startsOn: text(form, "startsOn"),
  weeks: text(form, "weeks"),
  // Without the box the plan keeps the race it has (§1199).
  ...(form.has("raceId") ? { raceId: text(form, "raceId") } : {}),
});

export async function savePlanAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const locale = toLocale(form.get("uiLocale"));
  const coach = await coachOrNothing(locale);
  const now = new Date();
  let planId = text(form, "planId");
  const isNew = planId === "";
  try {
    const fields = await fillEnglish(getDb(), coach, planFields(form), ["title", "description"], now);
    if (isNew) planId = await createPlan(getDb(), coach, fields, now);
    else await savePlan(getDb(), coach, planId, Number(text(form, "expectedVersion")), fields, now);
  } catch (error) {
    return refused(error, form);
  }
  back(locale, { at: "coachPlan", planId }, isNew ? "created" : "saved");
}

export async function setPlanPublishedAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const coach = await coachOrNothing(locale);
  const planId = text(form, "planId");
  const on = text(form, "on") === "1";
  let outcome: TrainingOutcome = on ? "published" : "hidden";
  try {
    await setPlanPublished(getDb(), coach, planId, on, new Date());
  } catch (error) {
    outcome = refusalOf(error, "wrong");
  }
  back(locale, outcome === "gone" ? { at: "coach" } : { at: "coachPlan", planId }, outcome);
}

export async function copyPlanAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const coach = await coachOrNothing(locale);
  let planId = text(form, "planId");
  let outcome: TrainingOutcome = "copied";
  try {
    planId = await copyPlan(getDb(), coach, planId, text(form, "startsOn"), new Date());
  } catch (error) {
    outcome = refusalOf(error, "wrong");
  }
  back(locale, outcome === "gone" ? { at: "coach" } : { at: "coachPlan", planId }, outcome);
}

export async function deletePlanAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const coach = await coachOrNothing(locale);
  const planId = text(form, "planId");
  let outcome: TrainingOutcome = "deleted";
  try {
    await deletePlan(getDb(), coach, planId, new Date());
  } catch (error) {
    outcome = refusalOf(error, "hasPeople");
  }
  back(locale, outcome === "hasPeople" ? { at: "coachPlan", planId } : { at: "coach" }, outcome);
}

export async function saveWorkoutAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const locale = toLocale(form.get("uiLocale"));
  const coach = await coachOrNothing(locale);
  const now = new Date();
  const planId = text(form, "planId");
  const workoutId = text(form, "workoutId");
  const day = /^\d{1,3}$/.test(text(form, "day")) ? Number(text(form, "day")) : null;
  const options = { alsoInLibrary: form.get("alsoInLibrary") === "on", now };
  try {
    const fields = await fillEnglish(
      getDb(),
      coach,
      {
        kind: text(form, "kind"),
        titleRo: text(form, "titleRo"),
        titleEn: text(form, "titleEn"),
        noteRo: text(form, "noteRo"),
        noteEn: text(form, "noteEn"),
        steps: text(form, "steps"),
        plannedKm: text(form, "plannedKm"),
        plannedMinutes: text(form, "plannedMinutes"),
        eventId: text(form, "eventId"),
      },
      ["title", "note"],
      now,
    );
    if (workoutId !== "") await saveWorkout(getDb(), coach, workoutId, day, fields, options);
    else await createWorkout(getDb(), coach, planId === "" ? "library" : { planId, day: day ?? -1 }, fields, options);
  } catch (error) {
    return refused(error, form);
  }
  back(locale, planId === "" ? { at: "coach" } : { at: "coachPlan", planId, week: day === null ? undefined : Math.floor(day / 7), anchor: day === null ? undefined : `day-${day}` }, "workoutSaved");
}

export async function deleteWorkoutAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const coach = await coachOrNothing(locale);
  const planId = text(form, "planId");
  let outcome: TrainingOutcome = "workoutDeleted";
  try {
    await deleteWorkout(getDb(), coach, text(form, "workoutId"), new Date());
  } catch (error) {
    outcome = refusalOf(error, "hasWords");
  }
  back(locale, planId === "" ? { at: "coach" } : { at: "coachPlan", planId, week: weekOf(form) }, outcome);
}

/** «Copiază în săptămâna 3» (§1194): that week opens, filled, to be changed there. */
export async function repeatWeekAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const coach = await coachOrNothing(locale);
  const planId = text(form, "planId");
  const week = weekOf(form) ?? -1;
  let outcome: TrainingOutcome = "weekRepeated";
  try {
    await repeatWeek(getDb(), coach, planId, week, new Date());
  } catch (error) {
    outcome = refusalOf(error, "wrong");
  }
  back(locale, outcome === "gone" ? { at: "coach" } : { at: "coachPlan", planId, week: isTrainingRefusal(outcome) ? week : week + 1, who: isUuid(text(form, "who")) ? text(form, "who") : undefined, anchor: "week" }, outcome);
}

export async function replyToLogAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const coach = await coachOrNothing(locale);
  const planId = text(form, "planId");
  const who = isUuid(text(form, "who")) ? text(form, "who") : undefined;
  const from = text(form, "from");
  let outcome: TrainingOutcome = "replied";
  try {
    await replyToLog(getDb(), coach, text(form, "logId"), { reply: text(form, "reply") }, new Date());
  } catch (error) {
    outcome = refusalOf(error, "gone");
  }
  // Answered from «Pe cine antrenezi» (§1194), from a person's own plan or from the group's week: back to that very place.
  back(locale, isDay(from) ? { at: "coach", from, anchor: who ? `person-${who}` : "people" } : { at: "coachPlan", planId, week: weekOf(form), who, anchor: who ? "week" : "group" }, outcome);
}
