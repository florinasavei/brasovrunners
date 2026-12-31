"use server";

import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { noticeDescribesGarminLink } from "@/modules/legal-documents/repository";
import { sealAsk } from "@/modules/member-connections/ask";
import { linkReturn } from "@/modules/member-connections/return";
import { mondayOf } from "@/modules/training/domain/week";
import { TRAINING_OUTCOME_ANCHOR, type TrainingOutcome } from "@/modules/training/outcome";
import { verifierOf, watchAdapter, watchCallback } from "@/modules/watch/keys";
import { removeWatchRun, unlinkWatch } from "@/modules/watch/service";
import { isDomainError } from "@/shared/errors/domain-error";
import { pressedBy } from "./pressed-by";

/** The presses of «Ceasul tău Garmin» (§1175): away to the maker's own page once they agreed to the conditions, the end of the link, and one run taken out. */
export async function linkWatchAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const now = new Date();
  const watch = watchAdapter();
  if (!watch || !(await noticeDescribesGarminLink(getDb(), now))) notFound();
  // Without the tick nobody leaves for the maker's page, so every link there is was made by somebody who agreed.
  if (form.get("agree") !== "on") redirect(linkReturn(locale, "watchTerms"));
  const state = sealAsk("watch", { who: account.id, locale }, now);
  redirect(watch.authorizeUrl({ state, verifier: verifierOf(state), callback: watchCallback() }));
}

export async function unlinkWatchAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const { endedThere } = await unlinkWatch(getDb(), watchAdapter(), account.id, new Date());
  redirect(linkReturn(locale, endedThere ? "watchUnlinked" : "watchUnlinkedHere"));
}

export async function removeWatchRunAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const runId = form.get("runId");
  let training: TrainingOutcome = "runRemoved";
  let week: { week?: string } = {};
  try {
    const { day } = await removeWatchRun(getDb(), account.id, typeof runId === "string" ? runId : "");
    week = { week: mondayOf(day) };
  } catch (error) {
    if (!isDomainError(error)) throw error;
    training = "gone";
  }
  redirect(`${getPathname({ locale, href: { pathname: "/members-area/training", query: { training, ...week } } })}#${TRAINING_OUTCOME_ANCHOR}`);
}
