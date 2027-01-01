"use server";

import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { noticeDescribesGarminLink } from "@/modules/legal-documents/repository";
import { sealAsk } from "@/modules/member-connections/ask";
import { linkReturn } from "@/modules/member-connections/return";
import { askedView, viewQuery } from "@/modules/member-workouts/views";
import { isDay } from "@/modules/training/domain/week";
import { TRAINING_OUTCOME_ANCHOR, type TrainingOutcome } from "@/modules/training/outcome";
import { verifierOf, watchAdapter, watchCallback } from "@/modules/watch/keys";
import { chooseForWatch, removeWatchRun, sendToWatch, unlinkWatch } from "@/modules/watch/service";
import type { Locale } from "@/i18n/routing";
import { isDomainError } from "@/shared/errors/domain-error";
import { pressedBy } from "./pressed-by";

/** Back on the day the press came from, seen as it was, at the sentence that says how it went. */
function back(locale: Locale, form: FormData, training: TrainingOutcome, day?: string): never {
  const mine = form.get("mine");
  const at = day ?? (typeof mine === "string" && isDay(mine) ? mine : undefined);
  redirect(`${getPathname({ locale, href: { pathname: "/members-area/training", query: { training, ...viewQuery(askedView(form.get("view"))), ...(at ? { day: at } : {}) } } })}#${TRAINING_OUTCOME_ANCHOR}`);
}

/** The presses of «Ceasul tău Garmin» (§1175): away to the maker's own page once they agreed to the conditions, the end of the link, one run taken out, and one workout sent now (§1178). */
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
  let day: string | undefined;
  try {
    ({ day } = await removeWatchRun(getDb(), account.id, typeof runId === "string" ? runId : ""));
  } catch (error) {
    if (!isDomainError(error)) throw error;
    training = "gone";
  }
  back(locale, form, training, day);
}

/** Their own workout or their plan's, by its source; the service asks whether it is one of theirs that a watch takes. */
export async function sendToWatchAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const source = form.get("source");
  let training: TrainingOutcome;
  try {
    training = (await sendToWatch(getDb(), watchAdapter(), account.id, typeof source === "string" ? source : "", new Date())) === "sent" ? "watchSent" : "watchLater";
  } catch (error) {
    if (!isDomainError(error)) throw error;
    training = "gone";
  }
  back(locale, form, training);
}

/** Their tick on one of their coming runs (§1188). The page is drawn again where it stands: the tick is the answer, and one that is no longer theirs to choose has none. */
export async function chooseForWatchAction(form: FormData): Promise<void> {
  const { account } = await pressedBy(form);
  const source = form.get("source");
  try {
    await chooseForWatch(getDb(), watchAdapter(), account.id, typeof source === "string" ? source : "", form.get("goes") === "on", new Date());
  } catch (error) {
    if (!isDomainError(error)) throw error;
  }
  refresh();
}
