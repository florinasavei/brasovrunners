import { env } from "@/shared/config/env";
import { bareRegistrationNumber, CLUB_FOUNDED_ON, CLUB_FOUNDER_NAME, CLUB_PRESIDENT_NAME, clubFactsFromEnv } from "@/modules/legal-documents/templates/club-facts";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import { coHostDescription, primaryCoHostLink, readCoHosts } from "./domain/co-hosts";
import { effectiveMinimumAge } from "@/modules/registrations/domain/age";
import { staticRouteUrl } from "@/modules/seo/alternates";
import { forecastPlace } from "@/modules/weather/domain/place";
import { CLUB_LOCALITY, HOME_COUNTRY } from "./domain/place";
import type { PublicEvent } from "./repository";

/**
 * JSON-LD for search engines and AI assistants (BR-REQ-052-02, BR-REQ-070-03).
 *
 * Two rules govern everything here. Every URL derives from APP_BASE_URL, never a literal
 * (BR-REQ-101-02). And criterion 6 is absolute: no participant name, email, registration
 * list, or declaration content may appear in a block, so these functions accept only the
 * public event shape and never a registration.
 */

/** Stable identifier for the club, referenced by every event's `organizer`. */
export function clubId(): string {
  return `${env.APP_BASE_URL}/#organization`;
}

/**
 * BR-REQ-052-02 criterion 1.
 *
 * `sameAs` names the club's own profiles elsewhere, which is how a search engine knows that this
 * site and those accounts are one organization. It comes from configuration (`AGENTS.md` §8: no
 * hostname under `src/`) and is **omitted entirely when nothing is configured** — an empty array
 * is a claim that the club has no profiles, and a guessed URL actively misinforms.
 *
 * `logo` is `src/app/apple-icon.png` — the club's emblem on white at 180 pixels, drawn by
 * `yarn brand:assets` from the club's own file — served at the root by Next's file convention.
 * A search engine wants a bitmap of at least 112 pixels that reads on white, never the SVG; the
 * owner asked for it on 2026-12-11.
 *
 * `url` is the listing in the reader's language — the club's front page — and never the bare
 * `APP_BASE_URL`: the root redirects twice (to `/ro`, then to the listing), and a structured
 * data `url` that redirects is one more address a crawler reports as "page with redirect"
 * (§342). The `@id` above stays the base: it is an identifier, not an address anybody fetches.
 */
export function sportsOrganizationJsonLd(name: string, url: string) {
  const sameAs = [env.CLUB_FACEBOOK_URL, env.CLUB_INSTAGRAM_URL, env.CLUB_STRAVA_URL, env.CLUB_YOUTUBE_URL].filter(
    (url): url is string => Boolean(url),
  );

  return {
    "@context": "https://schema.org",
    "@type": "SportsOrganization",
    "@id": clubId(),
    name,
    alternateName: CLUB_SHORT_NAME,
    ...associationFacts(),
    url,
    logo: `${env.APP_BASE_URL}/apple-icon.png`,
    sport: "Running",
    areaServed: { "@type": "City", name: CLUB_LOCALITY },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

/**
 * The site's own name, which a search engine prints above every result (BR-REQ-052-02 criterion 1; §1147): without this block
 * Google wrote the bare domain there. It reads the block on the home page alone, at the domain's root, and follows the root's
 * redirect — so the page the root leads to carries it: the listing, or the home page while «Pagina principală» is on.
 *
 * `url` is therefore the bare root, as Google asks for a site's name, and not the listing as the club's block above. The other
 * names are what it may fall back to, in this order: the club's short name, then the domain.
 */
export function webSiteJsonLd(name: string) {
  const root = new URL("/", env.APP_BASE_URL);
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${env.APP_BASE_URL}/#website`,
    name,
    alternateName: [CLUB_SHORT_NAME, root.hostname],
    url: root.href,
    publisher: { "@id": clubId() },
  };
}

/**
 * The association behind the club, as a search engine or an assistant reads it (§1062; the owner, 2026-12-02: «vreau să
 * antrenez AI-ul ca să zică exact despre BVR și asociația sportivă»): its legal name and CIF from the variables the identity
 * line reads (`CLUB_LEGAL_NAME`, `CLUB_REGISTRATION_NUMBER`, §565), the day it was founded, who founded the club and its
 * president from `club/legal.json` (§1060, §1061, §1062). Each one only while it is set: a fork, CI or a fresh checkout claims none.
 */
function associationFacts() {
  const facts = clubFactsFromEnv(env);
  return {
    ...(facts.legalName ? { legalName: facts.legalName } : {}),
    ...(facts.registrationNumber ? { taxID: bareRegistrationNumber(facts.registrationNumber) } : {}),
    ...(CLUB_FOUNDED_ON ? { foundingDate: CLUB_FOUNDED_ON.toISOString().slice(0, 10) } : {}),
    ...(CLUB_FOUNDER_NAME ? { founder: person(CLUB_FOUNDER_NAME) } : {}),
    ...(CLUB_PRESIDENT_NAME ? { member: { "@type": "OrganizationRole", roleName: "President", member: person(CLUB_PRESIDENT_NAME) } } : {}),
  };
}

/** A person of the club's, with one `@id` per name, so a founder who is also the president is one person (§1062). */
function person(name: string) {
  return { "@type": "Person", "@id": `${env.APP_BASE_URL}/#person-${encodeURIComponent(name.toLowerCase().replace(/\s+/g, "-"))}`, name };
}

const EVENT_STATUS_URL = {
  SCHEDULED: "https://schema.org/EventScheduled",
  CANCELLED: "https://schema.org/EventCancelled",
  COMPLETED: "https://schema.org/EventScheduled",
} as const;

/**
 * Format an instant with the event's own UTC offset, as criterion 2 requires.
 *
 * `toISOString()` would emit `Z`, which is correct but tells a reader in Brașov nothing about
 * local start time. This produces `2026-09-13T07:00:00+03:00`.
 */
export function toOffsetIsoString(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((acc, part) => {
      acc[part.type] = part.value;
      return acc;
    }, {});

  // Intl emits hour "24" at midnight in some environments; normalise it.
  const hour = parts.hour === "24" ? "00" : parts.hour;
  const local = `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}:${parts.second}`;

  // Derive the offset by comparing the zone's wall clock to UTC's for the same instant.
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const offsetMinutes = Math.round((asUtc - date.getTime()) / 60_000);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const offset = `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;

  return `${local}${offset}`;
}

/** The club as an event names it: its one `@id`, its name, and its listing's address when the page's language is known. */
function clubEntry(organizationName: string, locale?: "ro" | "en") {
  return { "@type": "SportsOrganization", "@id": clubId(), name: organizationName, ...(locale ? { url: staticRouteUrl(env.APP_BASE_URL, "/events", locale) } : {}) };
}

/**
 * The club, then the partners (§168): schema.org takes one organizer or several, and the
 * order is what says who holds the event. The club's entry is the same `@id` every event
 * points at, so a search engine reads one organization across the whole site; a partner is a
 * plain Organization with a name and, when it named one, its `url` — its own site (§344), or
 * its first link if it named no site — and, on a page whose language is known, the partnership's
 * `description` in that language (§352), by the same both-or-neither reading the page's own card
 * uses (`coHostDescription`): the block never says in English what only the Romanian page says.
 *
 * The club's entry names its `url` too — the listing in the page's language, the address its own
 * block names (§342) — which Google's event result reported missing (Search Console, 2026-12-13).
 */
function organizers(event: PublicEvent, organizationName: string, locale?: "ro" | "en") {
  const club = clubEntry(organizationName, locale);
  const coHosts = readCoHosts(event);
  if (coHosts.length === 0) return club;
  return [
    club,
    ...coHosts.map((host) => {
      const primary = primaryCoHostLink(host);
      const description = locale ? coHostDescription(host, locale) : null;
      return { "@type": "Organization", name: host.name, ...(primary ? { url: primary.url } : {}), ...(description ? { description } : {}) };
    }),
  ];
}

/**
 * Where the event is, as a schema.org `Place` — which Google's event result requires.
 *
 * While the place is to be announced (§328) it is the city and nothing more: `name` and
 * `addressLocality` "Brașov", the country, no street, no map. That is true, it is what a
 * search engine may show ("Brașov"), and it keeps the block valid without inventing a venue.
 * The query has already withheld the typed place; this does not reach for it.
 */
function eventPlace(event: PublicEvent) {
  /*
    `geo` is back (§416) when the event names its own point: the pin its map link carries, or the
    «Coordonate» the organizer typed — the very point the weather is read for. Never the club's
    fallback: a city centre given as the venue's coordinates is the guess §61 refused. The club's
    place is passed only because `forecastPlace` needs one; its `source` says it was not used.
  */
  const point = forecastPlace(event, { latitude: 0, longitude: 0 });
  const geo = point.source === "club" ? {} : { geo: { "@type": "GeoCoordinates", latitude: point.coordinates.latitude, longitude: point.coordinates.longitude } };
  if (event.locationToBeAnnounced) {
    return {
      "@type": "Place",
      name: CLUB_LOCALITY,
      address: { "@type": "PostalAddress", addressLocality: CLUB_LOCALITY, addressCountry: HOME_COUNTRY },
    };
  }
  return {
    "@type": "Place",
    name: event.locationName,
    address: {
      "@type": "PostalAddress",
      ...(event.locationAddress ? { streetAddress: event.locationAddress } : {}),
      addressLocality: CLUB_LOCALITY,
      addressCountry: HOME_COUNTRY,
    },
    /**
     * The map link a person follows — the same one the page renders, so the two cannot
     * disagree. `geo` only from the event's own point (above); the coordinates §61 dropped with
     * migration `0023` were never read back, and a pin guessed from a place name would be wrong.
     */
    ...(event.mapUrl ? { hasMap: event.mapUrl } : {}),
    ...geo,
  };
}

/**
 * Whether a runner needs their wallet, as schema.org says it (§343, amended by §369).
 *
 * - `FREE`, and an event that has not said (what most club events still are): free, with a
 *   zero-price offer at the event's own page — the page where the place is taken.
 * - `PAID`: not free. An `offers.url` only when the club gave an https payment link, and never a
 *   `price`: `cost_amount` is free text ("50 lei", "sugerat 50 lei") that schema.org's number
 *   cannot represent honestly, and a guessed one would tell a search engine something the club
 *   never said. On an `EXTERNAL`-registration event the place is taken at the organizer's own
 *   link, not the club's payment link (which may not even exist), so `offers.url` is
 *   `externalRegistrationUrl` there instead of `cost_url` (`DECISIONS.md` §394).
 * - `DONATION`: **free**. schema.org's `isAccessibleForFree` is whether the event can be
 *   attended without payment, and a donation is money given without compensation — the place
 *   is not bought with it. §343 records it as the runner's choice ("sugerat 50 lei" is a
 *   suggestion), and no column says a donation is required, so nothing here guesses one from the
 *   free text. The offer is the same zero-price one a free event carries, at the event's page;
 *   the donation link is a `DonateAction` — schema.org's own verb for it — and never the
 *   offer's `url`, which is where the thing offered (the place) is taken: a zero-price offer
 *   pointing at a donation page would read as "free tickets, bought over there". An event whose
 *   entry *is* the payment is `PAID`, with that link as its payment link.
 */
function costJsonLd(event: PublicEvent, url: string) {
  if (event.costType === "PAID") {
    // An `EXTERNAL` registration is entered at the organizer's own link — the place the fee is
    // actually paid at — never the club's `cost_url`, which is not where a place is taken.
    const offerUrl = event.registrationMode === "EXTERNAL" ? event.externalRegistrationUrl : event.costUrl;
    return {
      isAccessibleForFree: false,
      ...(offerUrl ? { offers: { "@type": "Offer", url: offerUrl, availability: "https://schema.org/InStock" } } : {}),
    };
  }
  const freeEntry = {
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "RON",
      url,
      availability: "https://schema.org/InStock",
      validFrom: toOffsetIsoString(event.publishedAt ?? event.startsAt, event.timezone),
    },
  };
  if (event.costType === "DONATION" && event.costUrl) {
    return { ...freeEntry, potentialAction: { "@type": "DonateAction", target: event.costUrl } };
  }
  return freeEntry;
}

/**
 * BR-REQ-052-02 criteria 2 and 4. `locale` is the page's language: the one thing the public row
 * does not carry, and what a partner's description needs to be said in (§352). Left out, the
 * partners are named without one — never in a language guessed for them.
 */
export function sportsEventJsonLd(
  event: PublicEvent,
  url: string,
  organizationName: string,
  images: readonly string[] = [],
  locale?: "ro" | "en",
) {
  return {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    "@id": `${url}#event`,
    name: event.title,
    ...(event.excerpt ? { description: event.excerpt } : {}),
    url,
    // The cards the page already draws (§90) — Google's Event result wants an image and asks
    // for more than one aspect ratio; the 1200×630 card and the square one are those (§155).
    ...(images.length > 0 ? { image: [...images] } : {}),
    /**
     * Two times, mapped to the two properties schema.org already has for them.
     *
     * `startDate` is when the race starts — the time a runner must be on the line — and falls
     * back to the event start when the club has stated only one time. `doorTime` is when the
     * event begins, which for a race is the gathering. Getting these the wrong way round would
     * put the gathering time in the search result and the start time nowhere.
     */
    startDate: toOffsetIsoString(event.raceStartsAt ?? event.startsAt, event.timezone),
    doorTime: toOffsetIsoString(event.startsAt, event.timezone),
    ...(event.endsAt ? { endDate: toOffsetIsoString(event.endsAt, event.timezone) } : {}),
    // Criterion 4: a cancelled event keeps its block and states the status.
    eventStatus: EVENT_STATUS_URL[event.eventStatus],
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    // The club, and every organization the event is held with (§121, §168) — the club
    // first, the partners in the club's own order. A bare object when the club hosts alone,
    // because `organizer` is one value there and an array of one reads as a list of one.
    organizer: organizers(event, organizationName, locale),
    /*
      Who runs it: the club — its runners are the people on the line. Google's event result asks for
      a `performer` and reported it missing (Search Console, 2026-12-13); no participant is ever
      named here (criterion 6), only the club's own entry.
    */
    performer: clubEntry(organizationName, locale),
    ...costJsonLd(event, url),
    location: eventPlace(event),
    sport: "Running",
    /*
      Who may enter (§329): schema.org's own spelling of an open-ended range, "14-". Wherever
      the page states a minimum — every type since §505 (`publicAgeRule`) — with the number that
      binds, never under fourteen since §515 (`effectiveMinimumAge`).
    */
    typicalAgeRange: `${effectiveMinimumAge(event.minAge)}-`,
    // No `remainingAttendeeCapacity`: criterion 3 requires it to equal the free-place count
    // shown on the page, and the pilot has no capped events — the database refuses a capacity.
    // It arrives with the capacity transaction, not before.
  };
}
