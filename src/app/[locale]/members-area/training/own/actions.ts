"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { noticeDescribesMemberWorkouts, noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { typedRunTime } from "@/modules/member-workouts/run-time-boxes";
import { addOwnWorkout, deleteOwnWorkout, logOwnWorkout, logWatchRun, saveOwnWorkout } from "@/modules/member-workouts/service";
import { askedView, viewQuery } from "@/modules/member-workouts/views";
import { TRAINING_OUTCOME_ANCHOR, type TrainingOutcome } from "@/modules/training/outcome";
import { tellWatchSoon } from "@/modules/watch/soon";
import { isDomainError } from "@/shared/errors/domain-error";
import { type FormOutcome, refused } from "@/shared/forms/outcome";
import { pressedBy } from "../pressed-by";

/** A member's presses on the workouts they put in themselves (§1171). Who presses is read from the session alone; the service asks again. */
const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** Back on the workout's day, at the workout, seen as it was (§1178); a refusal at its own sentence. */
function back(locale: Locale, form: FormData, training: TrainingOutcome, day: string | null, anchor: string = TRAINING_OUTCOME_ANCHOR): never {
  redirect(`${getPathname({ locale, href: { pathname: "/members-area/training", query: { training, ...viewQuery(askedView(form.get("view"))), ...(day ? { day } : {}) } } })}#${anchor}`);
}

const typed = (form: FormData, name: string): string => (name === "time" ? typedRunTime(form, name) : text(form, name));

function refusalOf(error: unknown): TrainingOutcome {
  if (!isDomainError(error)) throw error;
  if (error.code === "VALIDATION_ERROR") return "wrong";
  return error.code === "CONFLICT" ? "tooMany" : "gone";
}

const FIELDS = ["day", "kind", "surface", "title", "state", "km", "time", "effort", "note", "stravaLink", "steps"] as const;

/** What the notice in force describes now: the workouts themselves, and the link to Strava on one (§1176). */
async function optionsAt(now: Date) {
  const db = getDb();
  const [noticeDescribes, linkDescribed] = await Promise.all([noticeDescribesMemberWorkouts(db, now), noticeDescribesRunnerProfile(db, now)]);
  return { noticeDescribes, linkDescribed, now };
}

/** A refused save returns, so every box comes back as typed (§315). */
export async function saveOwnWorkoutAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const { locale, account } = await pressedBy(form);
  const db = getDb();
  const now = new Date();
  const workoutId = text(form, "workoutId");
  const fields = Object.fromEntries(FIELDS.map((name) => [name, typed(form, name)]));
  let saved: { id: string; day: string };
  try {
    const options = await optionsAt(now);
    saved = workoutId ? await saveOwnWorkout(db, account, workoutId, fields, options) : await addOwnWorkout(db, account, fields, options);
  } catch (error) {
    return refused(error, form);
  }
  tellWatchSoon(account.id);
  back(locale, form, "workoutSaved", saved.day, `workout-${saved.id}`);
}

/** «Cum a fost?», of a workout of theirs or of a run only their watch knows: the id the form carries is that one's. */
async function logged(form: FormData, write: typeof logOwnWorkout | typeof logWatchRun): Promise<void> {
  const { locale, account } = await pressedBy(form);
  let done: { id: string; day: string };
  try {
    done = await write(getDb(), account, text(form, "workoutId"), Object.fromEntries((["outcome", "km", "time", "effort", "note", "stravaLink"] as const).map((name) => [name, typed(form, name)])), await optionsAt(new Date()));
  } catch (error) {
    return back(locale, form, refusalOf(error), mineOf(form));
  }
  back(locale, form, "logged", done.day, `workout-${done.id}`);
}

export async function logOwnWorkoutAction(form: FormData): Promise<void> {
  await logged(form, logOwnWorkout);
}

export async function logWatchRunAction(form: FormData): Promise<void> {
  await logged(form, logWatchRun);
}

export async function deleteOwnWorkoutAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  let gone: { day: string };
  try {
    gone = await deleteOwnWorkout(getDb(), account, text(form, "workoutId"));
  } catch (error) {
    return back(locale, form, refusalOf(error), null);
  }
  tellWatchSoon(account.id);
  back(locale, form, "workoutDeleted", gone.day);
}

const mineOf = (form: FormData): string | null => (/^\d{4}-\d{2}-\d{2}$/.test(text(form, "mine")) ? text(form, "mine") : null);
