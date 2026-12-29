import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { permanentRedirect } from "@/i18n/navigation";
import { isMovedAboutAddress } from "@/modules/content/about/page-settings";
import { readWithLastGood } from "@/modules/resilience/last-good";
import LastGoodNotice from "@/modules/resilience/ui/LastGoodNotice";
import { routing } from "@/i18n/routing";
import { cachedAboutPage, cachedPublishedPageBySlug, cachedPublishedPageTranslations } from "@/modules/public-cache/reads";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { sportsOrganizationJsonLd } from "@/modules/events/structured-data";
import { pageAlternates, slugRouteUrls, staticRouteUrl } from "@/modules/seo/alternates";
import { siteShareImages } from "@/modules/seo/share-image";
import { env } from "@/shared/config/env";
import ClubIdentity from "@/shared/ui/ClubIdentity";
import JsonLd from "@/shared/ui/JsonLd";
import { CLUB_NAME, PAGE_WIDTH, PROSE_MEASURE } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import { readOrWhileAway } from "@/modules/resilience/optional-read";

type Props = { params: Promise<{ locale: string; slug: string }> };

/**
 * A page's text changes when the club saves it, with no deploy in between — and the save expires
 * the public cache the text is read from (§333), and with it this static page (§549, amending
 * §333): made on its first visit, kept by the CDN, made again after a save, a day at most. A
 * literal, as Next requires: it equals `PUBLIC_PAGE_CEILING_SECONDS` (a test holds them together).
 */
export const revalidate = 86400;

/** Made on its first visit, never at build: no page is known before the database is asked (§549). */
export function generateStaticParams(): { slug: string }[] {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};

  // The head says nothing rather than failing the page while the database is away (§447): the
  // body's own read decides between its last good copy and the resting page.
  const page = await readOrWhileAway(() => cachedPublishedPageBySlug(locale, slug), undefined);
  if (!page) return {};

  return {
    title: page.seoTitle ?? page.title,
    description: page.seoDescription ?? undefined,
    robots: { index: true, follow: true },
    /*
      Its own canonical, never the other locale's slug (BR-REQ-040-01 criterion 5): a standing
      page is per-locale content like an event, and a locale with no translation is a 404 there
      (BR-REQ-040-02), so it advertises no alternate.
    */
    alternates: pageAlternates(
      locale,
      slugRouteUrls(env.APP_BASE_URL, "/pages/[slug]", await readOrWhileAway(() => cachedPublishedPageTranslations(page.id), [])),
    ),
    // Shared as an article, with the site's card (`[locale]/opengraph-image.tsx`, §90).
    openGraph: {
      title: page.seoTitle ?? page.title,
      description: page.seoDescription ?? undefined,
      type: "article",
      images: siteShareImages(env.APP_BASE_URL, locale),
    },
  };
}

/**
 * A standing page the club wrote for itself — "About Brașov Runners" and its like
 * (BR-REQ-050-03, `DECISIONS.md` §51).
 *
 * Unpublished is a 404, and so is a locale with no translation: BR-REQ-040-02 forbids falling
 * back to the other language, and this route never does — `findPublishedPageBySlug` joins on
 * this locale's row and nothing else.
 *
 * The body renders through the legal-document renderer, which takes the same section shape and
 * uses no `dangerouslySetInnerHTML` anywhere. Reused rather than generalised: `AGENTS.md` §1.5
 * abstracts on the third occurrence and this is the second.
 */
export default async function StandingPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  // The last copy behind it (§281); `notFound()` on the result, never inside the loader.
  const read = await readWithLastGood(`page:${locale}:${slug}`, () => cachedPublishedPageBySlug(locale, slug));
  const page = read.value;
  if (!page) {
    // The club's own «Despre Noi» became the standard page (§1063, migration 0233): its old address leads there, for good, so a
    // link shared before still lands. Only an address no published page answers — a page the club writes there later wins.
    const about = await readOrWhileAway(() => cachedAboutPage(), null);
    if (about && isMovedAboutAddress(about, locale, slug)) permanentRedirect({ locale, href: "/about" });
    notFound();
  }

  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <LastGoodNotice read={read} />
      {/* As wide as the header, so the title sits on the logo's column; the prose stops at a
          readable measure rather than running the whole width (AGENTS.md §18.2). */}
      <Box sx={{ maxWidth: PROSE_MEASURE }}>
        <Typography variant="h1" gutterBottom>
          {page.title}
        </Typography>
        <RichText body={page.bodyJson} pictures="prose" />
        {/* The club's legal name and CIF under what the club wrote (§565): a standing page is the
            club talking about itself; nothing while the facts are unset. */}
        <ClubIdentity place="pages" />
      </Box>
      {/* The club as an organization (§1062): a standing page — «Despre noi» first — is where a search engine or an
          assistant reads who the club is; the same block, the same `@id`, as the listing's. */}
      <JsonLd data={sportsOrganizationJsonLd(CLUB_NAME, staticRouteUrl(env.APP_BASE_URL, "/events", locale))} />
    </Container>
  );
}
