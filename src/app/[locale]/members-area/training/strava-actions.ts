"use server";

import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { noticeDescribesStravaLink } from "@/modules/legal-documents/repository";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import { sealAsk, stravaCallback, stravaClient } from "@/modules/strava/keys";
import { stravaReturn } from "@/modules/strava/return";
import { unlinkStrava } from "@/modules/strava/service";
import { env } from "@/shared/config/env";

/** The two presses of «Alergările tale din Strava» (§1172): away to Strava's own page, where the person agrees, and the end of the link. */
async function pressedBy(form: FormData) {
  const locale: Locale = form.get("uiLocale") === "en" ? "en" : "ro";
  if (env.STAFF_AUTH_MODE === "disabled") notFound();
  const account = await getCurrentAccount();
  if (!account) redirect(getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members" } } }));
  if (!canOpenMembersZone(account)) notFound();
  return { locale, account };
}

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
  redirect(stravaReturn(locale, endedThere ? "stravaUnlinked" : "stravaUnlinkedHere"));
}
