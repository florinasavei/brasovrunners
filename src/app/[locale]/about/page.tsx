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
import { type AboutPageSettings, aboutPageOnSite, aboutTextFor } from "@/modules/content/about/page-settings";
import { aboutRoots } from "@/modules/content/about/roots";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { clubId, sportsOrganizationJsonLd } from "@/modules/events/structured-data";
import { cachedAboutPage } from "@/modules/public-cache/reads";
import { pageAlternates, staticRouteUrl, staticRouteUrls } from "@/modules/seo/alternates";
import { env } from "@/shared/config/env";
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
 * The page's row, or null when the database cannot say — «Unelte»'s rule for a read that may not answer (§281): «Rădăcini»'s
 * facts need nothing from it, so the page stands with them rather than become an error.
 */
async function aboutOrNull(): Promise<AboutPageSettings | null> {
  try {
    return await cachedAboutPage();
  } catch (error) {
    unstable_rethrow(error);
    console.error("[about] the page's row did not answer; it stands with «Rădăcini»'s facts alone", error);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "About" });
  const settings = await aboutOrNull();
  const description = t("description", { club: CLUB_NAME });
  return {
    title: t("title"),
    description,
    // Off the site: the address answers 404, and says so to a crawler that still has it.
    ...(settings && !aboutPageOnSite(settings) ? { robots: { index: false, follow: true } } : {}),
    alternates: pageAlternates(locale, staticRouteUrls(env.APP_BASE_URL, "/about")),
    openGraph: {
      title: t("title"),
      description,
      url: staticRouteUrl(env.APP_BASE_URL, "/about", locale),
      locale: locale === "en" ? "en_GB" : "ro_RO",
      type: "website",
    },
  };
}

/**
 * «Despre noi» / "About us" (§1063; the owner, 2026-12-03: «pagina "despre noi" trebuie să fie o pagină standard … și să putem
 * avea o secțiune "rădăcini" unde să putem pune aceste informații»): a standard page — its address and its title are the
 * platform's, its two texts the club's (`/admin/pages/about`). The club's text first, then «Rădăcini»: the association's facts
 * as the site knows them (`aboutRoots`: whose the club is, the legal name, the CIF, the founding day, the founder, the president),
 * the same everywhere they are stated; how the club began, step by step, each with the public page that shows it — off the site,
 * so in a new tab, as the club's texts open theirs — and that page's own words where the club quotes them; and the club's own
 * words under them. Unpublished, it is a 404. A locale never shows the
 * other language's text (§352): a text written in neither is simply not there.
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
  const body = settings ? aboutTextFor(settings, "body", locale) : null;
  const rootsText = settings ? aboutTextFor(settings, "roots", locale) : null;
  const roots = await aboutRoots(locale);
  const url = staticRouteUrl(env.APP_BASE_URL, "/about", locale);

  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      {/* As wide as the header, so the title sits on the logo's column; the prose stops at a readable measure (AGENTS.md §18.2). */}
      <Box sx={{ maxWidth: PROSE_MEASURE }}>
        <Typography variant="h1" gutterBottom>
          {t("title")}
        </Typography>
        {body && (
          <Box data-testid="about-body">
            <RichText body={body} pictures="prose" />
          </Box>
        )}

        <Box component="section" aria-labelledby="about-roots" data-testid="about-roots" sx={{ mt: { xs: DENSITY.sectionGapLg, sm: 4 } }}>
          <Typography variant="h2" id="about-roots" sx={{ fontSize: { xs: "1.375rem", sm: "1.625rem" }, fontWeight: 700, mb: 1.5 }}>
            {t("rootsTitle")}
          </Typography>
          {roots.statement && (
            <Typography variant="body1" sx={{ mb: 2 }} data-testid="about-roots-statement">
              {roots.statement}
            </Typography>
          )}
          <Box
            component="dl"
            aria-label={t("factsLabel")}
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
                    fact.value
                  )}
                </Typography>
              </Fragment>
            ))}
          </Box>
          {roots.origins.length > 0 && (
            <Box sx={{ mt: { xs: DENSITY.sectionGap, sm: 3 } }} data-testid="about-origins">
              <Typography variant="h3" id="about-origins" sx={{ fontSize: { xs: "1.125rem", sm: "1.25rem" }, fontWeight: 700, mb: 1 }}>
                {t("originsTitle")}
              </Typography>
              <Box component="ol" aria-labelledby="about-origins" sx={{ m: 0, p: 0, listStyle: "none", display: "grid", rowGap: 1.5 }}>
                {roots.origins.map((step) => (
                  <Box component="li" key={`${step.on} ${step.url ?? step.text}`} sx={{ pl: 1.5, borderLeft: 3, borderColor: "primary.main" }} data-testid="about-origin">
                    <Typography component="time" dateTime={step.on} variant="body2" color="text.secondary" sx={{ display: "block", fontWeight: 600 }}>
                      {step.day}
                    </Typography>
                    <Typography variant="body1" sx={{ overflowWrap: "anywhere" }}>
                      {step.url ? (
                        <>
                          <MuiLink href={step.url} target="_blank" rel="noopener noreferrer">
                            {step.text}
                          </MuiLink>{" "}
                          <Typography component="span" variant="body2" color="text.secondary">
                            ({step.source})
                          </Typography>
                        </>
                      ) : (
                        step.text
                      )}
                    </Typography>
                    {step.quote && (
                      <Typography
                        component="blockquote"
                        cite={step.url ?? undefined}
                        variant="body2"
                        color="text.secondary"
                        sx={{ m: 0, mt: 0.75, pl: 1.5, borderLeft: 2, borderColor: "divider", fontStyle: "italic" }}
                        data-testid="about-origin-quote"
                      >
                        {step.quote}
                      </Typography>
                    )}
                  </Box>
                ))}
              </Box>
            </Box>
          )}
          {rootsText && (
            <Box sx={{ mt: { xs: DENSITY.sectionGap, sm: 3 } }} data-testid="about-roots-text">
              <RichText body={rootsText} pictures="prose" />
            </Box>
          )}
        </Box>
      </Box>
      <JsonLd data={sportsOrganizationJsonLd(CLUB_NAME, staticRouteUrl(env.APP_BASE_URL, "/events", locale))} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          url,
          name: t("title"),
          inLanguage: locale,
          about: { "@id": clubId() },
          mainEntity: { "@id": clubId() },
        }}
      />
    </Container>
  );
}
