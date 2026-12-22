import { catalogueOf } from "@/i18n/catalogue";

// The platform's words with the club's own laid over them (§887, `i18n/catalogue.ts`).
const en = catalogueOf("en");
const ro = catalogueOf("ro");

/**
 * The privacy notice's `{{siteVisits}}` (§1126): the backoffice page where the club reads how many visits the site had, quoted —
 * „Vizitatori” — from the catalogue that page reads, so the approved sentence names the page as it stands. Outside a request,
 * like `ad-measurement/notice-words.ts`, for the legal pages, the declaration and the signed PDF.
 */
export function siteVisitsClause(locale: string): string {
  return locale === "en" ? `“${en.Admin.visits.title}”` : `„${ro.Admin.visits.title}”`;
}

export function siteVisitsMergeValues(locale: string): { siteVisits: string } {
  return { siteVisits: siteVisitsClause(locale) };
}
