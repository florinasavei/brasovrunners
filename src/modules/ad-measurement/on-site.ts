import { cachedAdGroupRunDeclarationDescribed, cachedAdMeasurementDescribed, cachedAdRsvpDescribed } from "@/modules/public-cache/reads";
import { readOrWhileAway } from "@/modules/resilience/optional-read";
import { env } from "@/shared/config/env";

export type AdTag = { tagId: string; conversionLabel: string | undefined };

/**
 * The club's Google Ads tag while it may be offered (§1111): `GOOGLE_ADS_TAG_ID` set and the privacy notice in force naming
 * `{{adMeasurement}}` in every language. Null otherwise — and with no tag set nothing is read at all, so a deployment
 * without one pays nothing. The database away counts as silent: no banner, never a broken page.
 */
export async function adTagOnSite(): Promise<AdTag | null> {
  const tagId = env.GOOGLE_ADS_TAG_ID;
  if (!tagId) return null;
  const described = await readOrWhileAway(() => cachedAdMeasurementDescribed(new Date()), false);
  return described ? { tagId, conversionLabel: env.GOOGLE_ADS_CONVERSION_LABEL } : null;
}

/**
 * The tag for a group run's signed declaration (§1117): `adTagOnSite`'s, but only while the notice in force also names
 * `{{adGroupRunDeclaration}}` in every language. Google Ad Grants wants one conversion a month, and the weekly runs' signatures
 * are the sign-ups the club has between races. Null otherwise, and nothing is read without a tag.
 */
export async function adGroupRunDeclarationTagOnSite(): Promise<AdTag | null> {
  const tagId = env.GOOGLE_ADS_TAG_ID;
  if (!tagId) return null;
  const described = await readOrWhileAway(() => cachedAdGroupRunDeclarationDescribed(new Date()), false);
  return described ? { tagId, conversionLabel: env.GOOGLE_ADS_CONVERSION_LABEL } : null;
}

/** The tag for «Vin și eu!» on an event's page (§1159): only while the notice in force also names `{{adRsvp}}` in every language. Null otherwise. */
export async function adRsvpTagOnSite(): Promise<AdTag | null> {
  const tagId = env.GOOGLE_ADS_TAG_ID;
  if (!tagId) return null;
  const described = await readOrWhileAway(() => cachedAdRsvpDescribed(new Date()), false);
  return described ? { tagId, conversionLabel: env.GOOGLE_ADS_CONVERSION_LABEL } : null;
}
