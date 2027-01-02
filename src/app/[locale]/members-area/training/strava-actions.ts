"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { noticeDescribesStravaLink, noticeDescribesStravaWriting } from "@/modules/legal-documents/repository";
import { linkReturn } from "@/modules/member-connections/return";
import { WORDS_THERE_MAX } from "@/modules/strava/described";
import { sealAsk, stravaCallback, stravaClient } from "@/modules/strava/keys";
import { unlinkStrava, writeOnStrava } from "@/modules/strava/service";
import type { TrainingOutcome } from "@/modules/training/outcome";
import { isDomainError } from "@/shared/errors/domain-error";
import { backOnDay, pressedBy } from "./pressed-by";

/**
 * The presses of «Activitățile tale din Strava» (§1172): away to Strava's own page, where the person agrees — to the writing too while the
 * privacy notice in force describes it —, the end of the link, and a workout's words under its run there (§1199).
 */
export async function linkStravaAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const now = new Date();
  const strava = stravaClient();
  if (!strava || !(await noticeDescribesStravaLink(getDb(), now))) notFound();
  redirect(strava.authorizeUrl({ state: sealAsk({ who: account.id, locale }, now), callback: stravaCallback(), writing: await noticeDescribesStravaWriting(getDb(), now) }));
}

export async function unlinkStravaAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const { endedThere } = await unlinkStrava(getDb(), stravaClient(), account.id);
  redirect(linkReturn(locale, endedThere ? "stravaUnlinked" : "stravaUnlinkedHere"));
}

/** The words as their person saw them, a browser's line ends made ours. */
const shownWords = z.object({ activity: z.string().regex(/^\d{1,20}$/), words: z.string().max(2 * WORDS_THERE_MAX).transform((words) => words.replaceAll("\r\n", "\n").trim()).pipe(z.string().min(1).max(WORDS_THERE_MAX)) });

export async function writeOnStravaAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const now = new Date();
  const strava = stravaClient();
  if (!strava || !(await noticeDescribesStravaWriting(getDb(), now))) notFound();
  const shown = shownWords.safeParse({ activity: form.get("activity"), words: form.get("words") });
  let training: TrainingOutcome = "wrong";
  try {
    if (shown.success) training = (await writeOnStrava(getDb(), strava, account.id, shown.data, now)) ? "stravaWritten" : "stravaSilent";
  } catch (error) {
    if (!isDomainError(error)) throw error;
    training = "gone";
  }
  backOnDay(locale, form, training);
}
