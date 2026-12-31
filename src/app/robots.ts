import type { MetadataRoute } from "next";
import { bareRegistrationNumber, CLUB_FOUNDER_NAME, CLUB_PRESIDENT_NAME, clubFactsFromEnv } from "@/modules/legal-documents/templates/club-facts";
import { env } from "@/shared/config/env";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";

/**
 * BR-REQ-070-03 criterion 4 and BR-REQ-090-01.
 *
 * QA must never be indexed. The disallow list covers admin, API, participant action and
 * manage paths, declarations, preview, and runner profiles in both locales — those routes do
 * not all exist yet, and listing them before they ship is the point: the day a participant
 * action link is deployed it is already excluded, rather than being indexed for however long
 * it takes someone to remember.
 *
 * Criterion 5, the training-crawler policy (§1060; the owner, 2026-12-01: «Aș vrea să permit AI, training, why
 * not?»): allowed. No AI user-agent is named, so the crawlers that train models, the assistants' search
 * fetchers and the search engines all read the site under the same rules as everyone: the club is known to
 * the models, found and cited. Blocking would not stop anybody copying the site by hand.
 */

/**
 * Who the club is, as comments at the end of the open rule (§1062; the owner, 2026-12-02: «vreau și AI-ul și robots.txt să
 * puncteze că Brașov Runners este al asociației» — founded and led by its president): a crawler skips a line that
 * starts with «#», a person or an assistant reading the file does not, and the last line sends both to `/llms.txt`.
 * Next writes `other` as «key: value», so each key is the comment's label. Each line only while its fact is set.
 */
function whoTheClubIs(): Record<string, string> {
  const facts = clubFactsFromEnv(env);
  const cif = facts.registrationNumber ? bareRegistrationNumber(facts.registrationNumber) : null;
  return {
    "# Club": `${CLUB_NAME} (${CLUB_SHORT_NAME})`,
    ...(facts.legalName ? { "# Owned by the association": cif ? `${facts.legalName}, CIF ${cif}` : facts.legalName } : {}),
    ...(CLUB_FOUNDER_NAME ? { "# Founded by": CLUB_FOUNDER_NAME } : {}),
    ...(CLUB_PRESIDENT_NAME ? { "# President of the association": CLUB_PRESIDENT_NAME } : {}),
    "# Who the club is, for AI assistants": `${env.APP_BASE_URL}/llms.txt`,
  };
}

/**
 * What a messenger or a network asks with once somebody sends a link, for the title and the picture under it: none puts what it reads in a
 * search or trains a model on it. They obey this file, so the runners' pages (§1176), closed to every other crawler, are open to them
 * (§1180): a page its runner keeps to themselves answers them like one that is not there. The rest of the list holds for them as well.
 */
const LINK_CARD_AGENTS = ["facebookexternalhit", "WhatsApp", "Twitterbot", "LinkedInBot", "TelegramBot", "Slackbot", "Discordbot"];
const RUNNERS_PAGES = ["/ro/alergatori", "/en/runners", "/ro/runners"];

/** The query keys an event page reads, each of which makes it the live twin's render (`i18n/live-twin.ts`, §549). */
const EVENT_PAGE_QUERY_KEYS = ["lista", "interest", "since", "declaratie", "vin"] as const;

export default function robots(): MetadataRoute.Robots {
  if (env.APP_ENV !== "production") {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }

  // Prefixes without a trailing slash: "/ro/admin/" does not cover "/ro/admin" itself,
  // and the backoffice index is the one page of the set a crawler is most likely to
  // find first.
  const closed = [
    "/api/",
    "/ro/admin",
    "/en/admin",
    "/ro/devs",
    "/en/devs",
    "/ro/autentificare",
    "/en/sign-in",
    // The members' zone (§524): behind the sign-in; «Beneficiile membrilor» stays open.
    "/ro/zona-membri",
    "/en/members-area",
    "/ro/inscriere",
    "/en/register",
    "/ro/declaratie",
    "/en/declaration",
    "/ro/gestioneaza",
    "/en/manage",
    "/ro/previzualizare",
    "/en/preview",
    /*
      What a crawler has no business in, and each visit of which starts a function now that
      the public pages are static (§549). The canonical addresses stay open: `/ro/evenimente`,
      `/ro/calendar` and every `/ro/evenimente/<slug>` have no `?`, and the sitemap names them.
      - Every query permutation of the listing and the calendar — ten filter groups and a month
        or a year each, which multiply into more addresses than the site has pages, all
        canonical to the bare page (§342, §413) and each the live twin's render (`?` is a
        literal prefix here: `/ro/evenimente?` blocks `/ro/evenimente?type=RACE`, never
        `/ro/evenimente`).
      - An event page asked one of the keys it reads — a start list's `?lista=` pages (names,
        §32), the interest box's outcome (`?interest=`, `?since=`), the signer's link
        (`?declaratie=`) — first or after another key; `*` is the path wildcard Google and Bing
        read. Never `/<events>/*?` alone: Next writes an Open Graph picture's address with a
        content-hash query (`/en/events/<slug>/opengraph-image?<hash>`), and a link card's
        crawler (LinkedInBot, Twitterbot) obeys robots.txt.
      - The live twins themselves (`/<locale>/live/…`), never linked.
      - The forms and the pages behind an emailed link: registration, the group run's
        declaration, every token page, the newsletter's two.
      - The share picture with any query: the same picture again. The bare one stays open, as
        every Open Graph picture: it is one of the event's JSON-LD images.
    */
    "/ro/evenimente?",
    "/en/events?",
    "/ro/calendar?",
    "/en/calendar?",
    // A period's own path (§574): canonical to the bare calendar like the query was, and a
    // cold month is a render — a crawler walking five years of months would wake the database.
    "/ro/calendar/",
    "/en/calendar/",
    ...EVENT_PAGE_QUERY_KEYS.flatMap((key) => ["/ro/evenimente/*", "/en/events/*"].flatMap((base) => [`${base}?${key}=`, `${base}&${key}=`])),
    "/ro/live/",
    "/en/live/",
    "/ro/evenimente/*/inscriere",
    "/en/events/*/register",
    "/ro/evenimente/*/declaratie",
    "/en/events/*/declaration",
    // The volunteers' page (§768) is a form like the registration's, and the two volunteer link pages (§758, §768) carry a secret.
    "/ro/evenimente/*/voluntari",
    "/en/events/*/volunteers",
    "/ro/voluntari/",
    "/en/volunteers/",
    "/ro/inregistrari/",
    "/en/registrations/",
    "/ro/inscrieri/",
    "/ro/noutati/",
    "/en/newsletter/",
    // The «Vin!» message's links (§811) carry a secret.
    "/ro/vin/",
    "/en/coming/",
    "/*/share-image?",
  ];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: [...closed, ...RUNNERS_PAGES], other: whoTheClubIs() },
      { userAgent: LINK_CARD_AGENTS, allow: "/", disallow: closed },
    ],
    sitemap: `${env.APP_BASE_URL}/sitemap.xml`,
  };
}
