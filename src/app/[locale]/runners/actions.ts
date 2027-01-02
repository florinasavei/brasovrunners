"use server";

import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { noticeDescribesMemberPicture, noticeDescribesProfileWorkouts, noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { PROFILE_OUTCOME_ANCHOR, type ProfileOutcome } from "@/modules/runner-profile/outcome";
import { saveOwnPicture } from "@/modules/runner-profile/picture";
import { findProfile } from "@/modules/runner-profile/repository";
import { moderateProfile, saveProfile, setWorkoutsShown } from "@/modules/runner-profile/service";
import { getCurrentStaffUser } from "@/modules/staff-identity/session";
import { isDomainError } from "@/shared/errors/domain-error";
import { pressedBy } from "../members-area/training/pressed-by";

/** The presses about a member's own page (§1176): its owner's choice of who sees it and of what is on it, their picture (§1196), and an Administrator's stop. Who presses is the session's word; the service asks again. */
const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

function back(locale: Locale, address: string, profile: ProfileOutcome): never {
  redirect(getPathname({ locale, href: { pathname: "/runners/[address]", params: { address }, query: { profile } } }));
}

/** «Setări» again, at what the save did (§1191). */
function toSettings(locale: Locale, profile: ProfileOutcome): never {
  redirect(`${getPathname({ locale, href: { pathname: "/members-area/settings", query: { profile } } })}#${PROFILE_OUTCOME_ANCHOR}`);
}

/** The first save makes the page, and every save opens it: what they chose is seen where it matters. Made on «Setări», it stays there. */
export async function saveProfileAction(form: FormData): Promise<void> {
  const { locale, account } = await pressedBy(form);
  const onSettings = form.get("from") === "settings";
  const db = getDb();
  const now = new Date();
  let address: string;
  try {
    address = await saveProfile(db, account, text(form, "shownTo"), { noticeDescribes: await noticeDescribesRunnerProfile(db, now), now });
  } catch (error) {
    if (!isDomainError(error)) throw error;
    // Three radios of ours were answered with something else, or the notice was withdrawn since the page was drawn.
    if (onSettings) toSettings(locale, "wrong");
    redirect(getPathname({ locale, href: "/members-area/races" }));
  }
  if (onSettings) toSettings(locale, "saved");
  back(locale, address, "saved");
}

/** «Arată pe profilul meu și ultimele antrenamente» (§1196), where it stands: the page drawn again is the answer, as at a race's «Publică» (§1188). */
export async function setWorkoutsShownAction(form: FormData): Promise<void> {
  const { account } = await pressedBy(form);
  const db = getDb();
  const now = new Date();
  try {
    await setWorkoutsShown(db, account, form.get("on") === "on", { noticeDescribes: await noticeDescribesProfileWorkouts(db, now), now });
  } catch (error) {
    if (!isDomainError(error)) throw error;
  }
  refresh();
}

/** Whether the picture that was sent is now theirs (§1196): the one answer the field that sent it waits for. */
export async function putOwnPictureAction(form: FormData): Promise<boolean> {
  const { account } = await pressedBy(form);
  const db = getDb();
  const now = new Date();
  let kept = true;
  try {
    await saveOwnPicture(db, account, text(form, "pictureAssetId"), { noticeDescribes: await noticeDescribesMemberPicture(db, now), now });
  } catch (error) {
    if (!isDomainError(error)) throw error;
    kept = false;
  }
  refresh();
  return kept;
}

export async function takeOffOwnPictureAction(form: FormData): Promise<void> {
  const { account } = await pressedBy(form);
  await saveOwnPicture(getDb(), account, null, { noticeDescribes: true, now: new Date() });
  refresh();
}

async function moderate(form: FormData, stop: boolean): Promise<void> {
  const locale: Locale = form.get("uiLocale") === "en" ? "en" : "ro";
  const staff = await getCurrentStaffUser();
  if (!staff) notFound();
  const db = getDb();
  const address = text(form, "address");
  const profile = await findProfile(db, address);
  if (!profile) notFound();
  let outcome: ProfileOutcome = stop ? "stopped" : "restarted";
  try {
    await moderateProfile(db, staff, profile.staffUserId, stop ? { reason: text(form, "reason") } : null, new Date());
  } catch (error) {
    if (!isDomainError(error)) throw error;
    if (error.code !== "VALIDATION_ERROR") notFound();
    outcome = "wrong";
  }
  back(locale, address, outcome);
}

export async function stopProfileAction(form: FormData): Promise<void> {
  await moderate(form, true);
}

export async function restartProfileAction(form: FormData): Promise<void> {
  await moderate(form, false);
}
