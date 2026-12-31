import { notFound, redirect } from "next/navigation";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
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
