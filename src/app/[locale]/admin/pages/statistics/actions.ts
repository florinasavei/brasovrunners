"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { setStatisticsPagePublished } from "@/modules/site-visits/statistics-settings";
import { requireStaff } from "@/modules/staff-identity/session";
import { isDomainError } from "@/shared/errors/domain-error";
import { flashOutcome } from "@/shared/feedback/flash";
import type { FormOutcome } from "@/shared/forms/outcome";

/** «Publică pagina» / «Retrage de pe site» on «Statistici» (§1134). The service asserts the role again (BR-REQ-060-01); the screen only offers the button. */
export async function setStatisticsPagePublishedAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const wanted = form.get("published") === "true";
  let outcome: { error?: string; saved?: string };
  try {
    const actor = await requireStaff();
    await setStatisticsPagePublished(getDb(), { actor, published: wanted });
    outcome = { saved: wanted ? "statisticsPagePublished" : "statisticsPageUnpublished" };
  } catch (error) {
    if (!isDomainError(error)) throw error;
    outcome = { error: error.code };
  }
  await flashOutcome(outcome);
  const screen = getPathname({ locale: form.get("uiLocale") === "en" ? "en" : "ro", href: "/admin/pages/statistics" });
  redirect(outcome.error ? `${screen}?error=${outcome.error}#admin-alert` : `${screen}?saved=${outcome.saved}#statistics-switch`);
}
