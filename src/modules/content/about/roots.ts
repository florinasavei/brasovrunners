import type { Locale } from "@/i18n/routing";
import { intlLocale } from "@/i18n/dates";
import { showsAt } from "@/modules/contact/domain/club-identity";
import {
  bareRegistrationNumber,
  CLUB_FOUNDED_ON,
  CLUB_FOUNDER_NAME,
  CLUB_ORIGINS,
  CLUB_PRESIDENT_NAME,
  CLUB_STRAVA_NOTE,
  clubAboutParagraph,
  clubFactsFromEnv,
} from "@/modules/legal-documents/templates/club-facts";
import { cachedClubIdentityShown } from "@/modules/public-cache/reads";
import { env } from "@/shared/config/env";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";

/**
 * What «Rădăcini» says by itself (§1063): the association's records, never a box the club types into — the same facts the
 * identity line (`ClubIdentity`, §565), the organization's structured data and `/llms.txt` (§1062) state, so a reader, a search
 * engine and an assistant are told one thing everywhere. Each fact only while it is set: a fork, CI or a fresh checkout states
 * nothing it does not know.
 *
 * - the statement from `club/legal.json` (`about`): whose the club is, who founded it, who leads the association;
 * - the club's name and short mark (`CLUB_NAME`, `CLUB_SHORT_NAME`);
 * - the association's legal name and CIF (`CLUB_LEGAL_NAME`, `CLUB_REGISTRATION_NUMBER`);
 * - the day it was founded, who founded the club and the president (`club/legal.json`; the president the club typed in
 *   «Ce arată site-ul despre asociație» comes first, as on the identity line, §1056);
 * - the seat the club typed in that card, only where it ticked «Sediul» for the club's pages: a seat is often a person's home;
 * - the club on Strava (the owner, 2026-12-03: «pune și link către clubul de Strava»), a link to the address the footer's mark
 *   opens (`CLUB_STRAVA_URL`, §565 — the one list, never a second), named by the club's name; after it, who runs it, in the
 *   club's own words (`club/legal.json` → `strava`; the owner: «scrie că grupul de Strava este administrat de Amalia și Marius»).
 *
 * That card's ticks for the club's pages hold here as on the identity line: the name's tick carries the statement, the
 * association's name and the CIF; the president's tick the president.
 *
 * Then how the club began (the owner, 2026-12-03: «trebuie să apară la secțiunea "rădăcini" cu link-uri»): `club/legal.json`'s
 * `origins`, oldest first, each step its day in the page's language, the public page that shows it and the site that page is
 * on — none for a step no public page shows — and, where the club wrote one, the words it quotes from that page. Not under a tick: a step is the club's own words
 * about a public page, as the founder is.
 */

export const ROOTS_FACTS = ["club", "association", "cif", "founded", "founder", "president", "seat", "strava"] as const;
export type RootsFactKey = (typeof ROOTS_FACTS)[number];
/**
 * A fact as «Rădăcini» states it; `href` where the fact is a page elsewhere (the club on Strava), opened in a new tab, and
 * `note` the club's own words after it.
 */
export type RootsFact = { key: RootsFactKey; value: string; href?: string; note?: string };

/**
 * A step of how the club began, as «Rădăcini» lists it: `on` the `YYYY-MM-DD` a `<time>` carries, `url` and `source` (the
 * site's name) null for a step no public page shows, `quote` the page's own words the club quotes, in the page's language, or
 * null.
 */
export type RootsOrigin = { on: string; day: string; url: string | null; source: string | null; text: string; quote: string | null };

export type AboutRoots = { statement: string | null; facts: RootsFact[]; origins: RootsOrigin[] };

/** The founding day as the identity line writes it (§1061): «23 iulie 2025», "23 July 2025". */
export function foundedDay(locale: Locale, day: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(day);
}

export async function aboutRoots(locale: Locale): Promise<AboutRoots> {
  const facts = clubFactsFromEnv(env);
  const cif = facts.registrationNumber ? bareRegistrationNumber(facts.registrationNumber) : null;
  // The card's ticks and typed values, from the public cache, as the identity line reads them.
  const shown = await cachedClubIdentityShown();
  const named = showsAt(shown, "name", "pages");
  const president = showsAt(shown, "president", "pages") ? (shown.presidentName ?? CLUB_PRESIDENT_NAME) : null;
  const seat = shown.seatAddress && showsAt(shown, "seat", "pages") ? shown.seatAddress : null;

  const list: RootsFact[] = [{ key: "club", value: `${CLUB_NAME} (${CLUB_SHORT_NAME})` }];
  if (named && facts.legalName) list.push({ key: "association", value: facts.legalName });
  if (named && cif) list.push({ key: "cif", value: cif });
  if (CLUB_FOUNDED_ON) list.push({ key: "founded", value: foundedDay(locale, CLUB_FOUNDED_ON) });
  if (CLUB_FOUNDER_NAME) list.push({ key: "founder", value: CLUB_FOUNDER_NAME });
  if (president) list.push({ key: "president", value: president });
  if (seat) list.push({ key: "seat", value: seat });
  if (env.CLUB_STRAVA_URL) {
    list.push({ key: "strava", value: CLUB_NAME, href: env.CLUB_STRAVA_URL, ...(CLUB_STRAVA_NOTE ? { note: CLUB_STRAVA_NOTE[locale] } : {}) });
  }

  const origins = CLUB_ORIGINS.map((step) => ({
    on: step.on,
    day: foundedDay(locale, step.day),
    url: step.url,
    source: step.url ? new URL(step.url).hostname.replace(/^www\./, "") : null,
    text: step.words[locale],
    quote: step.quote ? step.quote[locale] : null,
  }));

  return { statement: named ? clubAboutParagraph(locale, { legalName: facts.legalName ?? null, cif }) : null, facts: list, origins };
}
