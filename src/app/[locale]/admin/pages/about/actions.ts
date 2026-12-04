"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { aboutPageTitleOf, aboutRowsOf, parseAboutMove } from "@/modules/content/about/fields";
import { saveAboutPage, setAboutPagePublished } from "@/modules/content/about/page-settings";
import { aboutRoots, factsDoc } from "@/modules/content/about/roots";
import { requireStaff } from "@/modules/staff-identity/session";
import { isDomainError } from "@/shared/errors/domain-error";
import { flashOutcome } from "@/shared/feedback/flash";
import { type FormOutcome, refused } from "@/shared/forms/outcome";

/**
 * «Despre noi» in the backoffice (§1063): the page on the site or off it, and its sections saved as one (§1065), an arrow on a card
 * being the same save with a move. Each verb asserts the role again in the service (BR-REQ-060-01); the screen only offers it.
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
 * «Salvează pagina»: every section card as posted, in its order, against the version the form was loaded with; an arrow pressed on
 * a card (`move` = `"<n>:up"`) moves that card too; the page's own title (§1071). The facts' «Transformă în text la salvare»
 * (§1071) is handed what the card says now, as the page states it. A refusal comes back to the form as typed (§315), naming the box.
 */
export async function saveAboutPageAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const moved = form.get("move");
  const move = parseAboutMove(typeof moved === "string" ? moved : null);
  try {
    const actor = await requireStaff();
    await saveAboutPage(getDb(), {
      actor,
      expectedVersion: Number(form.get("expectedVersion")),
      rows: aboutRowsOf(form),
      move,
      title: aboutPageTitleOf(form) ?? undefined,
      factsText: async () => ({ ro: factsDoc("ro", await aboutRoots("ro")), en: factsDoc("en", await aboutRoots("en")) }),
    });
  } catch (error) {
    return refused(error, form);
  }
  return backTo(screen(form), { saved: "aboutPageSaved" }, move ? "about-sections" : "admin-alert");
}
