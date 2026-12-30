import { catalogueOf } from "@/i18n/catalogue";

// The platform's words with the club's own laid over them (§887, `i18n/catalogue.ts`).
const en = catalogueOf("en");
const ro = catalogueOf("ro");

/**
 * The privacy notice's `{{adMeasurement}}` (§1111): the footer's own words where a visitor changes their answer, quoted —
 * „Cookie-uri și reclame” — read from the catalogue the footer reads, so the approved sentence names exactly the link on the
 * page. Outside a request, like `notifications/fallback-notice-words.ts`, for the legal pages, the declaration and the signed PDF.
 */
export function adMeasurementClause(locale: string): string {
  return locale === "en" ? `“${en.AdConsent.label}”` : `„${ro.AdConsent.label}”`;
}

/**
 * The privacy notice's `{{adGroupRunDeclaration}}` (§1117): the button that opens a group run's signing page, quoted —
 * „Semnează declarația” — read from the catalogue the event page reads, so the approved sentence names exactly the button.
 */
export function adGroupRunDeclarationClause(locale: string): string {
  return locale === "en" ? `“${en.Event.groupRunDeclaration.button}”` : `„${ro.Event.groupRunDeclaration.button}”`;
}

/** The privacy notice's `{{adRsvp}}` (§1159): the button that says one comes, quoted — „Vin și eu!” — read from the catalogue the event page reads. */
export function adRsvpClause(locale: string): string {
  return locale === "en" ? `“${en.Event.rsvp.submit}”` : `„${ro.Event.rsvp.submit}”`;
}

export function adMeasurementMergeValues(locale: string): { adMeasurement: string; adGroupRunDeclaration: string; adRsvp: string } {
  return { adMeasurement: adMeasurementClause(locale), adGroupRunDeclaration: adGroupRunDeclarationClause(locale), adRsvp: adRsvpClause(locale) };
}
