import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { readWithLastGood } from "@/modules/resilience/last-good";
import LastGoodNotice from "@/modules/resilience/ui/LastGoodNotice";
import { routing } from "@/i18n/routing";
import { cachedPublishedAlbums } from "@/modules/public-cache/reads";
import { pageAlternates, staticRouteUrls } from "@/modules/seo/alternates";
import { env } from "@/shared/config/env";
import AlbumsByEvent from "./AlbumsByEvent";
import PhotosNotice from "./PhotosNotice";
import { PAGE_WIDTH } from "@/theme/brand";
import { headingRule } from "@/theme/surfaces";
import { DENSITY } from "@/theme/density";

type Props = { params: Promise<{ locale: string }> };

/**
 * Static, made on its first visit and kept by the CDN (§549, amending §333); an album save expires
 * it through the rows' own tag, and a day is the ceiling. A literal, as Next requires: it equals
 * `PUBLIC_PAGE_CEILING_SECONDS` (a test holds them together).
 */
export const revalidate = 86400;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Gallery" });
  return {
    title: t("title"),
    description: t("intro"),
    alternates: pageAlternates(locale, staticRouteUrls(env.APP_BASE_URL, "/gallery")),
  };
}

/**
 * The albums (BR-REQ-054-01), under their events (§1144): a cover, a title, a date, a count — each card one link. Only
 * published albums, only in a locale that has a translation (BR-REQ-040-02). Light on purpose:
 * one thumbnail per album, lazy, sized on upload, no script.
 */
export default async function GalleryPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations("Gallery");
  /*
    Read before anything is drawn (§1147, amending §166), from the public cache, which publishing an album or adding a photo
    expires (§333). The page is made once and kept (§549), so nobody waits for the read; behind a `<Suspense>` boundary the kept
    page said «Se încarcă…» and held the albums in a hidden block for a script to move, and a crawler that runs none read a
    gallery with nothing in it (BR-REQ-070-03 criterion 1).
  */
  const read = await readWithLastGood(`gallery:${locale}`, () => cachedPublishedAlbums(locale));

  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <Typography variant="h1" gutterBottom sx={headingRule}>
        {t("title")}
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
        {t("intro")}
      </Typography>
      <Box sx={{ mb: { xs: DENSITY.sectionGap, sm: 4 } }}>
        <PhotosNotice />
      </Box>

      {/* Says so when what follows is the last copy rather than today's (§281). */}
      <LastGoodNotice read={read} />

      <AlbumsByEvent albums={Promise.resolve(read.value)} />
    </Container>
  );
}
