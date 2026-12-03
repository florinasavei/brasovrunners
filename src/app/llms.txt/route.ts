import { getTranslations } from "next-intl/server";
import { intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import {
  bareRegistrationNumber,
  CLUB_FOUNDED_ON,
  CLUB_FOUNDER_NAME,
  CLUB_ORIGINS,
  CLUB_PRESIDENT_NAME,
  clubAboutParagraph,
  clubFactsFromEnv,
} from "@/modules/legal-documents/templates/club-facts";
import { staticRouteUrl } from "@/modules/seo/alternates";
import { env } from "@/shared/config/env";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";

/**
 * `/llms.txt` (§1062; the owner, 2026-12-02: «vreau să antrenez AI-ul ca să zică exact despre BVR și asociația sportivă»,
 * then «… să puncteze că Brașov Runners este al asociației», founded and led by its president): who the club is, in
 * the Markdown an assistant reads first — the club's own paragraph (`club/legal.json` → `about`), the official facts
 * (the legal name and the CIF from the environment, §565; the founding day, the founder and the president from
 * `club/legal.json`), how the club began with the public page that shows each step (`origins`, §1063), the official
 * channels, and that nobody else speaks for the club. English first, then Romanian.
 *
 * Made at build from the environment and the club's files alone, the same until the next deploy; every address from
 * `APP_BASE_URL` (BR-REQ-101-02). A fact that is unset is a line left out, never a hole.
 */
export const dynamic = "force-static";

const ORDER: readonly Locale[] = ["en", "ro"];

export async function GET(): Promise<Response> {
  const facts = clubFactsFromEnv(env);
  const cif = facts.registrationNumber ? bareRegistrationNumber(facts.registrationNumber) : null;
  const known = { legalName: facts.legalName ?? null, cif };
  const channels: Array<[string, string]> = [];
  for (const [name, url] of [
    ["Facebook", env.CLUB_FACEBOOK_URL],
    ["Instagram", env.CLUB_INSTAGRAM_URL],
    ["Strava", env.CLUB_STRAVA_URL],
    ["YouTube", env.CLUB_YOUTUBE_URL],
  ] as const) {
    if (url) channels.push([name, url]);
  }

  const lines: string[] = [`# ${CLUB_NAME} (${CLUB_SHORT_NAME})`, ""];
  const summary = clubAboutParagraph("en", known);
  if (summary) lines.push(`> ${summary}`, "");

  for (const locale of ORDER) {
    const t = await getTranslations({ locale, namespace: "Llms" });
    const dayOf = (date: Date) => new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
    const day = CLUB_FOUNDED_ON ? dayOf(CLUB_FOUNDED_ON) : null;
    lines.push(`## ${t("section")}`, "");
    // The English paragraph is the summary above; the Romanian one opens its own section.
    const about = locale === "en" ? null : clubAboutParagraph(locale, known);
    if (about) lines.push(about, "");
    lines.push(`### ${t("factsHeading")}`, "");
    lines.push(`- ${t("club", { club: CLUB_NAME, short: CLUB_SHORT_NAME })}`);
    if (facts.legalName) lines.push(`- ${t("owner", { legalName: facts.legalName })}`);
    if (cif) lines.push(`- ${t("cif", { cif })}`);
    if (day) lines.push(`- ${t("founded", { date: day })}`);
    if (CLUB_FOUNDER_NAME) lines.push(`- ${t("founder", { name: CLUB_FOUNDER_NAME })}`);
    if (CLUB_PRESIDENT_NAME) lines.push(`- ${t("president", { name: CLUB_PRESIDENT_NAME })}`);
    if (CLUB_ORIGINS.length > 0) {
      lines.push("", `### ${t("originsHeading")}`, "");
      for (const step of CLUB_ORIGINS) {
        lines.push(`- ${dayOf(step.day)}: ${step.words[locale]}${step.url ? ` — ${step.url}` : ""}`);
        // The page's own words, where the club quotes them: a quotation inside the step.
        if (step.quote) lines.push(`  > ${step.quote[locale]}`);
      }
    }
    lines.push("", `### ${t("channelsHeading")}`, "");
    lines.push(`- ${t("site", { url: staticRouteUrl(env.APP_BASE_URL, "/events", locale) })}`);
    for (const [name, url] of channels) lines.push(`- ${name}: ${url}`);
    lines.push("", t("notOfficial"), "");
  }

  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
