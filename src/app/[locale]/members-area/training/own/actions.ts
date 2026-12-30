"use server";

import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { noticeDescribesMemberWorkouts } from "@/modules/legal-documents/repository";
import { addOwnWorkout, deleteOwnWorkout, logOwnWorkout, saveOwnWorkout } from "@/modules/member-workouts/service";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import { mondayOf } from "@/modules/training/domain/week";
import { TRAINING_OUTCOME_ANCHOR, type TrainingOutcome } from "@/modules/training/outcome";
import { env } from "@/shared/config/env";
import { isDomainError } from "@/shared/errors/domain-error";
import { type FormOutcome, refused } from "@/shared/forms/outcome";

/** A member's presses on the workouts they put in themselves (§1171). Who presses is read from the session alone; the service asks again. */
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

/** Back on the week the workout is in, at the workout or its day; a refusal at its own sentence. */
function back(locale: Locale, training: TrainingOutcome, day: string | null, anchor: string = TRAINING_OUTCOME_ANCHOR): never {
  redirect(`${getPathname({ locale, href: { pathname: "/members-area/training", query: { training, ...(day ? { week: mondayOf(day) } : {}) } } })}#${anchor}`);
}

function refusalOf(error: unknown): TrainingOutcome {
  if (!isDomainError(error)) throw error;
  if (error.code === "VALIDATION_ERROR") return "wrong";
  return error.code === "CONFLICT" ? "tooMany" : "gone";
}

const FIELDS = ["day", "kind", "title", "state", "km", "time", "effort", "note", "steps"] as const;

/** A refused save returns, so every box comes back as typed (§315). */
export async function saveOwnWorkoutAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const { locale, account } = await pressedBy(form);
  const db = getDb();
  const now = new Date();
  const workoutId = text(form, "workoutId");
  const fields = Object.fromEntries(FIELDS.map((name) => [name, text(form, name)]));
  let saved: { id: string; day: string };
  try {
    const options = { noticeDescribes: await noticeDescribesMemberWorkouts(db, now), now };
    saved = workoutId ? await saveOwnWorkout(db, account, workoutId, fields, options) : await addOwnWorkout(db, account, fields, options);
  } catch (error) {
    return refused(error, form);
  }
  back(locale, "workoutSaved", saved.day, `workout-${saved.id}`);
}

export async function logOwnWorkoutAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const db = getDb();
  const now = new Date();
  let done: { id: string; day: string };
  try {
    done = await logOwnWorkout(db, account, text(form, "workoutId"), Object.fromEntries((["outcome", "km", "time", "effort", "note"] as const).map((name) => [name, text(form, name)])), { noticeDescribes: await noticeDescribesMemberWorkouts(db, now), now });
  } catch (error) {
    return back(locale, refusalOf(error), mineOf(form));
  }
  back(locale, "logged", done.day, `workout-${done.id}`);
}

export async function deleteOwnWorkoutAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  let gone: { day: string };
  try {
    gone = await deleteOwnWorkout(getDb(), account, text(form, "workoutId"));
  } catch (error) {
    return back(locale, refusalOf(error), null);
  }
  back(locale, "workoutDeleted", gone.day);
}

const mineOf = (form: FormData): string | null => (/^\d{4}-\d{2}-\d{2}$/.test(text(form, "mine")) ? text(form, "mine") : null);
