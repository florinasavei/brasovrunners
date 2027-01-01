"use server";

import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { noticeDescribesStravaLink } from "@/modules/legal-documents/repository";
import { linkReturn } from "@/modules/member-connections/return";
import { sealAsk, stravaCallback, stravaClient } from "@/modules/strava/keys";
import { unlinkStrava } from "@/modules/strava/service";
import { pressedBy } from "./pressed-by";

/** The two presses of «Activitățile tale din Strava» (§1172): away to Strava's own page, where the person agrees, and the end of the link. */
export async function linkStravaAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const now = new Date();
  const strava = stravaClient();
  if (!strava || !(await noticeDescribesStravaLink(getDb(), now))) notFound();
  redirect(strava.authorizeUrl({ state: sealAsk({ who: account.id, locale }, now), callback: stravaCallback() }));
}

export async function unlinkStravaAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const { endedThere } = await unlinkStrava(getDb(), stravaClient(), account.id);
  redirect(linkReturn(locale, endedThere ? "stravaUnlinked" : "stravaUnlinkedHere"));
}
