"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { RequestOutcome } from "@/modules/membership/fields";
import { membershipRequestsOpen } from "@/modules/membership/gate";
import { sendRequest, withdrawRequest } from "@/modules/membership/service";
import { ENTRA_PROVIDER_ID } from "@/modules/staff-identity/members-sign-in";
import { type Applicant, getCurrentApplicant } from "@/modules/staff-identity/session";
import { isDomainError } from "@/shared/errors/domain-error";

/** The presses of «Vreau să fiu membru» (§1165). Whose request it is comes from the session alone, never from the form. */
const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

const localeOf = (form: FormData): Locale => (form.get("uiLocale") === "en" ? "en" : "ro");

function back(locale: Locale, request?: RequestOutcome): never {
  redirect(getPathname({ locale, href: { pathname: "/members-area/join", query: request ? { request } : {} } }));
}

/** Nobody signed in, or somebody who became a member meanwhile: the page itself says which. */
async function pressedBy(locale: Locale): Promise<Applicant> {
  return (await getCurrentApplicant()) ?? back(locale);
}

/** «Continuă»: the members' sign-in, landing back on the request. */
export async function startRequestAction(form: FormData): Promise<void> {
  const locale = localeOf(form);
  if (!(await membershipRequestsOpen(getDb(), new Date()))) back(locale, "closed");
  await signIn(ENTRA_PROVIDER_ID, { redirectTo: getPathname({ locale, href: "/members-area/join" }) });
}

export async function sendRequestAction(form: FormData): Promise<void> {
  const locale = localeOf(form);
  const applicant = await pressedBy(locale);
  const db = getDb();
  const now = new Date();
  let outcome: RequestOutcome;
  try {
    const { changed } = await sendRequest(
      db,
      applicant,
      { displayName: text(form, "displayName"), about: text(form, "about"), tierId: text(form, "tierId"), preferredLocale: locale },
      { open: await membershipRequestsOpen(db, now), now },
    );
    outcome = changed ? "saved" : "sent";
  } catch (error) {
    if (!isDomainError(error)) throw error;
    outcome = error.code === "VALIDATION_ERROR" ? "wrong" : "closed";
  }
  back(locale, outcome);
}

export async function withdrawRequestAction(form: FormData): Promise<void> {
  const locale = localeOf(form);
  await withdrawRequest(getDb(), await pressedBy(locale));
  back(locale, "withdrawn");
}
