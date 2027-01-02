import { notFound, redirect } from "next/navigation";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { askedView, viewQuery } from "@/modules/member-workouts/views";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import { isDay } from "@/modules/training/domain/week";
import { TRAINING_OUTCOME_ANCHOR, type TrainingOutcome } from "@/modules/training/outcome";
import { env } from "@/shared/config/env";

/** Who pressed something of their own on «Antrenamente», read from the session and from nowhere else; the service asks again (BR-REQ-060-01). */
export async function pressedBy(form: FormData) {
  const locale: Locale = form.get("uiLocale") === "en" ? "en" : "ro";
  if (env.STAFF_AUTH_MODE === "disabled") notFound();
  const account = await getCurrentAccount();
  if (!account) redirect(getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members" } } }));
  if (!canOpenMembersZone(account)) notFound();
  return { locale, account };
}

/** Back on the day the press came from, or on `day`, seen as it was, at the sentence that says how it went. */
export function backOnDay(locale: Locale, form: FormData, training: TrainingOutcome, day?: string): never {
  const mine = form.get("mine");
  const at = day ?? (typeof mine === "string" && isDay(mine) ? mine : undefined);
  redirect(`${getPathname({ locale, href: { pathname: "/members-area/training", query: { training, ...viewQuery(askedView(form.get("view"))), ...(at ? { day: at } : {}) } } })}#${TRAINING_OUTCOME_ANCHOR}`);
}
