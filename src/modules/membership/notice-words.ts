import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/** What the privacy notice's `{{membershipRequests}}` becomes (§1165): the request page's own title, quoted, from the catalogue it reads. */
export function membershipRequestsClause(locale: string): string {
  return locale === "en" ? `“${en.Membership.title}”` : `„${ro.Membership.title}”`;
}

export function membershipRequestsMergeValues(locale: string): { membershipRequests: string } {
  return { membershipRequests: membershipRequestsClause(locale) };
}
