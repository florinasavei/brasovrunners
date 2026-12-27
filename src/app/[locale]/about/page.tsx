import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, unstable_rethrow } from "next/navigation";
import { Fragment } from "react";
import { routing } from "@/i18n/routing";
import { type AboutPageSettings, aboutPageOnSite, aboutSectionsShown } from "@/modules/content/about/page-settings";
import { type AboutRoots, aboutRoots } from "@/modules/content/about/roots";
import { timelineOf } from "@/modules/content/about/timeline";
import AboutTimeline from "@/modules/content/about/ui/AboutTimeline";
import AboutUseful, { ABOUT_HEADING_SX, ABOUT_SECTION_GAP_SX } from "@/modules/content/about/ui/AboutUseful";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { clubId, sportsOrganizationJsonLd } from "@/modules/events/structured-data";
import { cachedAboutPage, cachedUpcomingEvents } from "@/modules/public-cache/reads";
import { readOrWhileAway } from "@/modules/resilience/optional-read";
import { pageAlternates, staticRouteUrl, staticRouteUrls } from "@/modules/seo/alternates";
import { siteShareImages } from "@/modules/seo/share-image";
import { env } from "@/shared/config/env";
import { clubSocialLinks } from "@/shared/ui/club-socials";
import JsonLd from "@/shared/ui/JsonLd";
import { CLUB_NAME, PAGE_WIDTH, PROSE_MEASURE } from "@/theme/brand";
import { DENSITY } from "@/theme/density";

type Props = { params: Promise<{ locale: string }> };

/**
 * Static and kept by the CDN like every public page (§549): what is read is the page's one row, from the public cache under
 * `pages`, which its every save expires; the day is only the public pages' common ceiling. A literal, as Next requires: it equals
 * `PUBLIC_PAGE_CEILING_SECONDS` (a test holds them together).
 */
export const revalidate = 86400;

/**
 * The page's row, or null when the database cannot say — «Unelte»'s rule for a read that may not answer (§281): the association's
 * facts need nothing from it, so the page stands with them rather than become an error.
 */
async function aboutOrNull(): Promise<AboutPageSettings | null> {
  try {
    return await cachedAboutPage();
  } catch (error) {
    unstable_rethrow(error);
    console.error("[about] the page's row did not answer; it stands with the association's facts alone", error);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "About" });
  const settings = await aboutOrNull();
  const description = t("description", { club: CLUB_NAME });
  // The club's own title for the page (§1071), else the platform's.
  const title = settings?.title[locale] || t("title");
  return {
    title,
    description,
    // Off the site: the address answers 404, and says so to a crawler that still has it.
    ...(settings && !aboutPageOnSite(settings) ? { robots: { index: false, follow: true } } : {}),
    alternates: pageAlternates(locale, staticRouteUrls(env.APP_BASE_URL, "/about")),
    openGraph: {
      title,
      description,
      url: staticRouteUrl(env.APP_BASE_URL, "/about", locale),
      locale: locale === "en" ? "en_GB" : "ro_RO",
      type: "website",
      images: siteShareImages(env.APP_BASE_URL, locale),
    },
  };
}

/**
 * «Despre noi» / "About us" (§1063): a standard page — its address is the platform's, its title too unless the club names the
 * page (§1071), its words the club's (`/admin/pages/about`), in sections since §1065 (the owner, 2026-12-04: «vreau ca la
 * această pagină "despre noi" să fie gen
 * secțiuni, poate editabile cu rich text ca să putem modifica orice oricând»): each section on the site in the club's order, its
 * title a heading where it has one, its text as the site's editor wrote it — pictures, films, tables, links to other sites in a
 * new tab. One section is the site's own: the association's facts as the site knows them (`aboutRoots`: whose the club is, the
 * legal name, the CIF, the founding day, the founder, the president, the club on Strava), the same everywhere they are stated,
 * under the club's title for it or «Rădăcini». A text whose every heading is a year — «Cronologie» — is drawn as a line, a point
 * for each year and step and «Azi» at its end with today's date (§1081, `AboutTimeline`), filtered by the events it names (§1083).
 * Unpublished, it is a 404. A locale never shows the other language's text (§352): a
 * section written in neither is simply not there. Over them, what a visitor can use at once (§1078, `AboutUseful`): when and where
 * the club runs, from the calendar, and its profiles with the contact form.
 *
 * The club as an organization, and this page as its «about» page, in the structured data (§1062): the same block, the same
 * `@id`, as the listing's, so a search engine or an assistant reads one club. A Server Component, no island.
 */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const settings = await aboutOrNull();
  if (settings && !aboutPageOnSite(settings)) notFound();
  const t = await getTranslations("About");
  const pageTitle = settings?.title[locale] || t("title");
  const sections = aboutSectionsShown(settings, locale);
  const roots = sections.some((section) => section.kind === "facts") ? await aboutRoots(locale) : null;
  const url = staticRouteUrl(env.APP_BASE_URL, "/about", locale);
  // The calendar's own read (§1078): the listing's cached upcoming dates, held to their clock window; none while the database is away.
  const now = new Date();
  const upcoming = await readOrWhileAway(() => cachedUpcomingEvents(locale, now), []);
  const socials = await clubSocialLinks();

  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      {/* As wide as the header, so the title sits on the logo's column; the prose stops at a readable measure (AGENTS.md §18.2). */}
      <Box sx={{ maxWidth: PROSE_MEASURE }}>
        <Typography variant="h1" gutterBottom>
          {pageTitle}
        </Typography>
        <AboutUseful locale={locale} upcoming={upcoming} socials={socials} />
        {sections.map((section) => {
          const headingId = `about-${section.id}`;
          const title = section.kind === "facts" ? (section.title ?? t("rootsTitle")) : section.title;
          const timeline = section.kind === "text" ? timelineOf(section.body) : null;
          return (
            <Box
              key={section.id}
              component={title ? "section" : "div"}
              aria-labelledby={title ? headingId : undefined}
              data-testid="about-section"
              data-section={section.kind}
              sx={ABOUT_SECTION_GAP_SX}
            >
              {title && (
                <Typography variant="h2" id={headingId} sx={ABOUT_HEADING_SX}>
                  {title}
                </Typography>
              )}
              {section.kind === "facts" ? (
                roots && <RootsFacts roots={roots} label={t("factsLabel")} words={t} />
              ) : timeline ? (
                <AboutTimeline
                  timeline={timeline}
                  locale={locale}
                  now={now}
                  words={{ today: t("timelineToday"), all: t("timelineAll"), club: t("timelineClub"), filter: t("timelineFilter") }}
                />
              ) : (
                // A list's items further apart, each step, event or article read alone, and a heading that opens the text — an
                // event category's — straight under the section's title (§1070; the owner: «mai separate», «și fonturi și categorii»).
                <Box sx={{ "& li + li": { mt: 1.5 }, "& > h3:first-child": { mt: 0 } }}>
                  <RichText body={section.body} pictures="prose" />
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
      <JsonLd data={sportsOrganizationJsonLd(CLUB_NAME, staticRouteUrl(env.APP_BASE_URL, "/events", locale))} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          url,
          name: pageTitle,
          inLanguage: locale,
          about: { "@id": clubId() },
          mainEntity: { "@id": clubId() },
        }}
      />
    </Container>
  );
}

/** The association's facts as the page states them: the club's statement over a list of named values (`aboutRoots`). */
function RootsFacts({ roots, label, words: t }: { roots: AboutRoots; label: string; words: Awaited<ReturnType<typeof getTranslations<"About">>> }) {
  return (
    <>
      {roots.statement && (
        <Typography variant="body1" sx={{ mb: 2 }} data-testid="about-roots-statement">
          {roots.statement}
        </Typography>
      )}
      <Box
        component="dl"
        aria-label={label}
        data-testid="about-roots-facts"
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "max-content minmax(0, 1fr)" },
          columnGap: 2,
          rowGap: { sm: 0.75 },
          m: 0,
          p: { xs: DENSITY.cardPadTop, sm: 2 },
          border: 1,
          borderColor: "divider",
          borderRadius: 2,
          bgcolor: "background.paper",
        }}
      >
        {roots.facts.map((fact, index) => (
          <Fragment key={fact.key}>
            <Typography component="dt" variant="body2" color="text.secondary" sx={{ fontWeight: 600, mt: { xs: index === 0 ? 0 : 1, sm: 0 } }}>
              {t(`facts.${fact.key}`)}
            </Typography>
            <Typography component="dd" variant="body1" sx={{ m: 0, overflowWrap: "anywhere" }} data-testid={`about-fact-${fact.key}`}>
              {fact.href ? (
                <>
                  <MuiLink href={fact.href} target="_blank" rel="noopener noreferrer">
                    {fact.value}
                  </MuiLink>
                  {fact.note && `, ${fact.note}`}
                </>
              ) : (
                <>
                  {fact.value}
                  {fact.note && `, ${fact.note}`}
                </>
              )}
            </Typography>
          </Fragment>
        ))}
      </Box>
    </>
  );
}
