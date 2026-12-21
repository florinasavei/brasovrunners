import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { LEGAL_PAGE_ROUTE, legalDocumentsInForce } from "@/modules/legal-documents/public-page";
import { cachedAboutPage, cachedFaqPage, cachedHomePage, cachedMembersPage, cachedSitemapAlbums, cachedSitemapEvents, cachedSitemapPages, cachedTeamPage, cachedToolsPage } from "@/modules/public-cache/reads";
import { aboutPageOnSite } from "@/modules/content/about/page-settings";
import { readWithLastGood } from "@/modules/resilience/last-good";
import { readOrWhileAway } from "@/modules/resilience/optional-read";
import { faqPageOnSite } from "@/modules/content/faq/repository";
import { toolsPageOnSite } from "@/modules/tools/page-settings";
import { offersMembersEntry } from "@/modules/content/members/page-settings";
import { teamPageOnSite } from "@/modules/content/team/repository";
import { hreflangLanguages, slugRouteUrls, staticRouteUrl, staticRouteUrls } from "@/modules/seo/alternates";
import { env } from "@/shared/config/env";

/**
 * The public sitemap.
 *
 * Only locales with a published translation appear. The pilot publishes Romanian and leaves
 * English in Draft, so `/en/events/...` is absent — listing a URL that 404s is worse than
 * omitting it, and BR-REQ-040-02 makes that 404 the correct behaviour rather than a gap.
 *
 * Every entry carries the same `alternates.languages` its own page declares (`modules/seo/
 * alternates.ts`) — built from the one set of helpers, so the two cannot disagree about which
 * address a page lives at (§342). No entry ever carries a query string, and no address here
 * redirects: the site root and the bare, unprefixed paths are deliberately absent, because
 * they answer 307/308 and Search Console reports a redirecting sitemap entry as a defect.
 *
 * Participant action pages, the backoffice and runner profiles are never listed
 * (AGENTS.md §9.2).
 *
 * **The calendar is deliberately absent too**, though it declares its own self-canonical
 * (`app/[locale]/calendar/page.tsx`, proven in `tests/e2e/seo.spec.ts`): it renders the same
 * published events the listing already carries at priority 1, in a different layout rather
 * than different content, so a second entry here would be the near-duplicate a sitemap exists
 * to avoid rather than one it prevents (§342). A visitor reaches it from the listing's own
 * "Lună"/"An" view switch; nothing depends on a crawler being pointed at it directly.
 *
 * Per request, from the public cache (§333): a crawler is exactly the visitor that should not
 * wake the database, and the rows here change only when an event, a page, an album or a legal
 * text is saved — each of which expires them. Each cached read carries its rows' alternates
 * already grouped, one query per kind for the whole list (`public-cache/reads.ts`).
 *
 * Still made per request, and the one public response that stays so on purpose (§549): at the app's
 * root it has no parameter to defer, so a static sitemap would be prerendered by `next build` — which
 * has no database in CI and files a build-time answer under no cache tag, so no save could expire
 * it. Its shared-cache lifetime is `next.config.ts`'s `headers()` instead (an hour, then served once
 * more while it is made again): a crawler asks for it a few times a day, and a URL added in that hour
 * is found by the next crawl as it always was.
 */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];
  // «Pagina principală» (§714): while it is on, the root is a page of its own and the landing page.
  const homeOn = (await cachedHomePage()).on;

  for (const locale of routing.locales) {
    // Each read with its last good copy behind it (§447): a crawler that arrives during an outage
    // is told the addresses the site had, not a 500 that makes it drop them.
    const events = (await readWithLastGood(`sitemap:events:${locale}`, () => cachedSitemapEvents(locale), now)).value;

    /**
     * The site root, only while «Pagina principală» is on (§714): then `/ro` and `/en` are the home
     * page, canonical to themselves, and the landing page at priority 1. While it is off the root is
     * a redirect to the listing and stays out — a URL that redirects asks a crawler to discover the
     * same page twice — and the listing is the landing page, at priority 1.
     */
    if (homeOn) {
      entries.push({
        url: staticRouteUrl(env.APP_BASE_URL, "/", locale),
        alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/")) },
        changeFrequency: "weekly",
        priority: 1,
      });
    }

    /**
     * The listing.
     *
     * Listed even with nothing on it, unlike a guard here once read: the page itself always
     * exists in both locales — `events/page.tsx` renders an empty state rather than 404ing —
     * and its own `generateMetadata` already declares both languages as alternates
     * unconditionally, so omitting the entry only made the sitemap disagree with the page about
     * which addresses exist (§342).
     */
    entries.push({
      url: staticRouteUrl(env.APP_BASE_URL, "/events", locale),
      alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/events")) },
      changeFrequency: "weekly",
      priority: homeOn ? 0.9 : 1,
    });

    for (const event of events) {
      /*
        A date of a weekly series that has passed stays out (§1122): it is the series' text again with
        an earlier date, and Search Console reported such dates as «Duplicate, Google chose different
        canonical than user» and «Crawled - currently not indexed». The page stays and keeps its own
        canonical (§342) — a link to it still works; the sitemap only stops asking a crawler to read
        it. The series' own page and its coming dates stay, and so does every event that is not a
        date of a series, a race with its results above all. Decided here, per request, rather than
        in the cached read, which no write expires when a date passes.
      */
      if (event.isSeriesDate && event.startsAt && new Date(event.startsAt).getTime() < now.getTime()) continue;
      const urls = slugRouteUrls(env.APP_BASE_URL, "/events/[slug]", event.translations);
      const url = urls[locale];
      if (!url) continue; // Just read as published in this locale; never advertise otherwise.
      entries.push({
        url,
        // `publishedAt`, not `updatedAt`: deliberately, the same reason `service.ts` gives for
        // never re-stamping it after the first publication — a later edit that only fixes a
        // typo must not tell a crawler the page is new (`content/events/service.ts` § "First
        // publication stamps the date"). Pages and albums differ because nothing there plays
        // that second role; an event's `publishedAt` already has to (§342).
        lastModified: event.publishedAt ?? undefined,
        changeFrequency: "weekly",
        priority: 0.7,
        alternates: { languages: hreflangLanguages(urls) },
      });
    }
  }

  /**
   * Standing pages (BR-REQ-050-03), in a second pass so they sit together in the file rather
   * than interleaved with events.
   *
   * `changeFrequency` is yearly and the priority is below an event's: an About page is what a
   * visitor reads once, and an event is what they come back for. Only published rows are
   * returned, and only in a locale that has one — the same rule as everything above.
   */
  for (const locale of routing.locales) {
    for (const page of (await readWithLastGood(`sitemap:pages:${locale}`, () => cachedSitemapPages(locale), now)).value) {
      const urls = slugRouteUrls(env.APP_BASE_URL, "/pages/[slug]", page.translations);
      const url = urls[locale];
      if (!url) continue;
      entries.push({
        url,
        lastModified: page.updatedAt,
        changeFrequency: "yearly",
        priority: 0.4,
        alternates: { languages: hreflangLanguages(urls) },
      });
    }
  }

  /*
    «Echipa» (§459), once per locale — only while the page is published and a card is on it. A
    DRAFT page is a 404; a published one with nobody shown answers a sentence and tells crawlers
    not to index it (`team/page.tsx`), so the sitemap and the page agree.
  */
  if ((await readWithLastGood("sitemap:team", async () => teamPageOnSite(await cachedTeamPage(routing.defaultLocale)), now)).value) {
    for (const locale of routing.locales) {
      entries.push({
        url: staticRouteUrl(env.APP_BASE_URL, "/team", locale),
        alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/team")) },
        changeFrequency: "monthly",
        priority: 0.3,
      });
    }
  }

  // «Întrebări frecvente» (§525), once per locale — «Echipa»'s rule: published with a question on it.
  if ((await readWithLastGood("sitemap:faq", async () => faqPageOnSite(await cachedFaqPage(routing.defaultLocale)), now)).value) {
    for (const locale of routing.locales) {
      entries.push({
        url: staticRouteUrl(env.APP_BASE_URL, "/faq", locale),
        alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/faq")) },
        changeFrequency: "monthly",
        priority: 0.4,
      });
    }
  }

  // «Unelte», once per locale, while it is on the site (§926): published with a tool on it — the FAQ's rule.
  if ((await readWithLastGood("sitemap:tools", async () => toolsPageOnSite(await cachedToolsPage()), now)).value) {
    for (const locale of routing.locales) {
      entries.push({
        url: staticRouteUrl(env.APP_BASE_URL, "/tools", locale),
        alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/tools")) },
        changeFrequency: "monthly",
        priority: 0.4,
      });
    }
  }

  // «Despre noi» (§1063), once per locale, while it is published — the standing pages' rule above: read once, yearly, below an event.
  if ((await readWithLastGood("sitemap:about", async () => aboutPageOnSite(await cachedAboutPage()), now)).value) {
    for (const locale of routing.locales) {
      entries.push({
        url: staticRouteUrl(env.APP_BASE_URL, "/about", locale),
        alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/about")) },
        changeFrequency: "yearly",
        priority: 0.4,
      });
    }
  }

  // «Beneficiile membrilor» (§524), once per locale, while the footer's fold links it (§591,
  // `offersMembersEntry`: published, with its words) — a DRAFT page is a 404. Never the members' zone: it is behind the
  // sign-in, and `robots.txt` names it.
  if ((await readWithLastGood("sitemap:members", async () => offersMembersEntry(await cachedMembersPage(routing.defaultLocale)), now)).value) {
    for (const locale of routing.locales) {
      entries.push({
        url: staticRouteUrl(env.APP_BASE_URL, "/members", locale),
        alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/members")) },
        changeFrequency: "monthly",
        priority: 0.3,
      });
    }
  }

  // The contact page (BR-REQ-070-04), once per locale: a standing page, rarely changed.
  for (const locale of routing.locales) {
    entries.push({
      url: staticRouteUrl(env.APP_BASE_URL, "/contact", locale),
      alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/contact")) },
      changeFrequency: "yearly",
      priority: 0.3,
    });
  }

  /**
   * Albums (BR-REQ-054-01): the listing once per locale, then each published album.
   *
   * The listing entry is pushed whatever the album count, for the same reason the events
   * listing now is (§342): `gallery/page.tsx` renders with zero albums rather than 404ing, and
   * its own `generateMetadata` already names both locales as alternates unconditionally, so a
   * count-gated entry here only disagreed with the page. "Galerie" leaving the nav while no
   * album is published (§66) is a navigation decision, not a routing one — the address still
   * resolves, and a crawler that already knows it should still be told where its languages are.
   */
  for (const locale of routing.locales) {
    const albums = (await readWithLastGood(`sitemap:albums:${locale}`, () => cachedSitemapAlbums(locale), now)).value;
    entries.push({
      url: staticRouteUrl(env.APP_BASE_URL, "/gallery", locale),
      alternates: { languages: hreflangLanguages(staticRouteUrls(env.APP_BASE_URL, "/gallery")) },
      changeFrequency: "monthly",
      priority: 0.4,
    });
    for (const album of albums) {
      const urls = slugRouteUrls(env.APP_BASE_URL, "/gallery/[slug]", album.translations);
      const url = urls[locale];
      if (!url) continue;
      entries.push({
        url,
        lastModified: album.updatedAt,
        changeFrequency: "yearly",
        priority: 0.3,
        alternates: { languages: hreflangLanguages(urls) },
      });
    }
  }

  /**
   * The two legal texts (BR-REQ-053-01), only once the club has approved one — the same rule
   * `legal-documents/public-page.ts` uses for the page's own `noindex`: a placeholder notice is
   * not content, and a page that is not indexed does not belong in the file that tells a
   * crawler what to index.
   */
  for (const key of ["TERMS", "PRIVACY_NOTICE"] as const) {
    // Left out for this answer while the database cannot say (§447) — away, or a red month's miss with no copy (§493) — never a 500.
    const inForce = await readOrWhileAway(() => legalDocumentsInForce(key, now), {});
    const locales = routing.locales.filter((candidate) => inForce[candidate]);
    if (locales.length === 0) continue;
    const urls = staticRouteUrls(env.APP_BASE_URL, LEGAL_PAGE_ROUTE[key], locales);
    for (const locale of locales) {
      const url = urls[locale];
      if (!url) continue;
      entries.push({
        url,
        lastModified: inForce[locale]?.effectiveAt,
        changeFrequency: "yearly",
        priority: 0.3,
        alternates: { languages: hreflangLanguages(urls) },
      });
    }
  }

  return entries;
}
