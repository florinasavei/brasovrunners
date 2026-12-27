import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { pageAlternates, staticRouteUrl, staticRouteUrls } from "@/modules/seo/alternates";
import { siteShareImages } from "@/modules/seo/share-image";
import { shownStatistics } from "@/modules/site-visits/shown-statistics";
import { statisticsOnSite } from "@/modules/site-visits/statistics-on-site";
import SiteStatistics from "@/modules/site-visits/ui/SiteStatistics";
import { env } from "@/shared/config/env";
import { PAGE_WIDTH } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import { headingRule } from "@/theme/surfaces";

type Props = { params: Promise<{ locale: string }> };

/**
 * Static and kept like every public page (§549). While it is on the site its figures shorten that to an hour (`cachedSiteVisits`), and
 * off it the kept 404 goes with the switch, under `pages`, or with the approval of a notice, under `legal`. A literal, as Next requires:
 * it equals `PUBLIC_PAGE_CEILING_SECONDS` (a test holds them together).
 */
export const revalidate = 86400;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Statistics" });
  return {
    title: t("title"),
    description: t("description"),
    // For the reader who is already here: nothing on it answers a search about the club, and it is in no sitemap.
    robots: { index: false, follow: true },
    alternates: pageAlternates(locale, staticRouteUrls(env.APP_BASE_URL, "/statistics")),
    openGraph: {
      title: t("title"),
      description: t("description"),
      url: staticRouteUrl(env.APP_BASE_URL, "/statistics", locale),
      locale: locale === "en" ? "en_GB" : "ro_RO",
      type: "website",
      images: siteShareImages(env.APP_BASE_URL, locale),
    },
  };
}

/**
 * «Statistici» / "Statistics" (§1134; the owner, 2026-12-24, of the club's screen in Azure: "can this be embedded or can we create a public
 * dashboard?"): how much the site is read, for anybody. The club's own page rather than Azure's: a dashboard there opens only for who has
 * an account in the club's directory, and would show its errors and its database with the visits. A standard page: its address and its
 * words are the platform's and the figures the site's own, so the club only puts it on the site or takes it off
 * (`/admin/pages/statistics`). Off it, a 404 (`statisticsOnSite`).
 */
export default async function StatisticsPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!(await statisticsOnSite())) notFound();
  const [t, shown] = await Promise.all([getTranslations("Statistics"), shownStatistics(locale)]);

  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <Typography variant="h1" gutterBottom sx={headingRule}>
        {t("title")}
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 } }}>
        {t("description")}
      </Typography>
      <SiteStatistics locale={locale} shown={shown} />
    </Container>
  );
}
