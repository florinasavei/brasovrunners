"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ABOUT_PAGE_FIELDS, ABOUT_TEXTS, saveAboutPageTexts, setAboutPagePublished } from "@/modules/content/about/page-settings";
import { requireStaff } from "@/modules/staff-identity/session";
import { isDomainError } from "@/shared/errors/domain-error";
import { flashOutcome } from "@/shared/feedback/flash";
import { type FormOutcome, refused } from "@/shared/forms/outcome";

/**
 * «Despre noi» in the backoffice (§1063): the page on the site or off it, and its two texts. Each verb asserts the role again in
 * the service (BR-REQ-060-01); the screen only offers it.
 */

function toLocale(value: FormDataEntryValue | null): Locale {
  return value === "en" ? "en" : "ro";
}

function screen(form: FormData): string {
  return getPathname({ locale: toLocale(form.get("uiLocale")), href: "/admin/pages/about" });
}

async function backTo(path: string, outcome: { error?: string; saved?: string }, anchor: string): Promise<never> {
  await flashOutcome(outcome);
  const query = outcome.error ? `?error=${outcome.error}` : `?saved=${outcome.saved ?? "1"}`;
  redirect(`${path}${query}#${outcome.error ? "admin-alert" : anchor}`);
}

/** «Publică pagina» / «Retrage de pe site». */
export async function setAboutPagePublishedAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const wanted = form.get("published") === "true";
  let outcome: { error?: string; saved?: string };
  try {
    const actor = await requireStaff();
    await setAboutPagePublished(getDb(), { actor, published: wanted });
    outcome = { saved: wanted ? "aboutPagePublished" : "aboutPageUnpublished" };
  } catch (error) {
    if (!isDomainError(error)) throw error;
    outcome = { error: error.code };
  }
  return backTo(screen(form), outcome, "about-page");
}

/**
 * «Salvează textele»: the page's text and «Rădăcini», both languages, the editor's JSON as posted, against the version the form
 * was loaded with. A refusal comes back to the form as typed (§315), naming the box.
 */
export async function saveAboutPageTextsAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const posted: Record<string, unknown> = {};
  for (const text of ABOUT_TEXTS) {
    for (const name of Object.values(ABOUT_PAGE_FIELDS[text])) posted[name] = form.get(name);
  }
  try {
    const actor = await requireStaff();
    await saveAboutPageTexts(getDb(), { actor, expectedVersion: Number(form.get("expectedVersion")), posted });
  } catch (error) {
    return refused(error, form);
  }
  return backTo(screen(form), { saved: "aboutPageTexts" }, "about-texts");
}
