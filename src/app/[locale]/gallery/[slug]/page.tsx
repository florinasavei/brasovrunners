import ButtonLink from "@/shared/ui/ButtonLink";
import { GLYPHS } from "@/modules/events/ui/glyphs";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";

const AlbumIcon = GLYPHS.album;
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { formatCalendarDay } from "@/i18n/dates";
import { notFound } from "next/navigation";
import { readWithLastGood } from "@/modules/resilience/last-good";
import LastGoodNotice from "@/modules/resilience/ui/LastGoodNotice";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { coverMagnification, pictureSizes, pictureSrcSet } from "@/modules/media/ladder";
import { pageAlternates, slugRouteUrls } from "@/modules/seo/alternates";
import { env } from "@/shared/config/env";
import ContactLink from "@/shared/ui/ContactLink";
import { cachedPublishedAlbumBySlug, cachedPublishedAlbumTranslations } from "@/modules/public-cache/reads";
import { CLUB_NAME, PAGE_WIDTH } from "@/theme/brand";
import { riseIn } from "@/theme/motion";
import { DENSITY } from "@/theme/density";
import { readOrWhileAway } from "@/modules/resilience/optional-read";

type Props = { params: Promise<{ locale: string; slug: string }> };

/**
 * Static, made on its first visit and kept by the CDN (§549, amending §333); an album save expires
 * it through the rows' own tag, and a day is the ceiling. A literal, as Next requires: it equals
 * `PUBLIC_PAGE_CEILING_SECONDS` (a test holds them together).
 */
export const revalidate = 86400;

/** Made on its first visit, never at build: no album is known before the database is asked (§549). */
export function generateStaticParams(): { slug: string }[] {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  // The head says nothing rather than failing the page while the database is away (§447): the
  // body's own read decides between its last good copy and the resting page.
  const album = await readOrWhileAway(() => cachedPublishedAlbumBySlug(locale, slug), undefined);
  if (!album) return {};
  const t = await getTranslations({ locale, namespace: "Gallery" });
  return {
    title: album.title,
    // The club's words, else what the page shows: which album, from which day, whose (BR-REQ-070-02 criterion 1; §1147).
    description:
      album.description ??
      t("searchDescription", { title: album.title, date: formatCalendarDay(album.takenOn, { locale, style: "long" }), club: CLUB_NAME }),
    robots: { index: true, follow: true },
    /*
      Its own canonical, never the other locale's slug (BR-REQ-040-01 criterion 5) — an album
      is per-locale content the same way an event is, and a locale with no translation is a
      404 there (BR-REQ-040-02), so it advertises no alternate.
    */
    alternates: pageAlternates(
      locale,
      slugRouteUrls(env.APP_BASE_URL, "/gallery/[slug]", await readOrWhileAway(() => cachedPublishedAlbumTranslations(album.id), [])),
    ),
    ...(album.coverThumbUrl ? { openGraph: { images: [album.coverThumbUrl] } } : {}),
  };
}

/**
 * One album (BR-REQ-054-01): the photos in a grid of thumbnails, each a plain link to its
 * larger variant. No lightbox and no script — a tap opens the photo, the back button returns —
 * which is what "super light" means on a phone at the finish line with one bar of signal.
 * Every image carries its dimensions, so the grid does not jump as they load.
 */
export default async function AlbumPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  // `notFound()` on the result rather than inside the loader: thrown in there it would be
  // caught and answered with the previous visitor's album (§281).
  const read = await readWithLastGood(`album:${locale}:${slug}`, () => cachedPublishedAlbumBySlug(locale, slug));
  const album = read.value;
  if (!album) notFound();

  const t = await getTranslations("Gallery");

  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <LastGoodNotice read={read} />

      <Typography variant="body2" sx={{ mb: { xs: DENSITY.gapSm, sm: 2 } }}>
        <Link href="/gallery">{t("backToGallery")}</Link>
      </Typography>
      <Typography variant="h1" gutterBottom>
        {album.title}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: album.description ? 1 : 3 }}>
        {/* An album published before its photos (§1041) says they are coming, never «0 fotografii». */}
        {formatCalendarDay(album.takenOn, { locale, style: "long" })} ·{" "}
        {album.photoCount > 0 ? t("photoCount", { count: album.photoCount }) : album.externalUrl ? t("onGooglePhotos") : t("comingSoon")}
        {album.event && (
          <>
            {" · "}
            <Link href={{ pathname: "/events/[slug]", params: { slug: album.event.slug } }}>{album.event.title}</Link>
          </>
        )}
      </Typography>
      {album.description && (
        <Typography variant="body1" color="text.secondary" sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 }, maxWidth: "60rem" }}>
          {album.description}
        </Typography>
      )}

      {/* «Link Google Photos» (§1050): the photos where they live, one big button, in a new tab. */}
      {album.externalUrl && (
        <Box sx={{ mb: 3 }}>
          <ButtonLink href={album.externalUrl as never} target="_blank" rel="noopener noreferrer" variant="contained" size="large" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }} data-testid="album-external-link">
            <AlbumIcon aria-hidden="true" sx={glyphSx("medium")} />
            {t("openExternal")}
          </ButtonLink>
        </Box>
      )}

      <Box
        component="ul"
        sx={{
          listStyle: "none",
          m: 0,
          p: 0,
          display: "grid",
          gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(3, 1fr)", md: "repeat(4, 1fr)" },
          gap: { xs: 1, sm: 1.5 },
        }}
      >
        {album.photos.map((photo, index) => (
          <Box component="li" key={photo.id} sx={riseIn(index)}>
            <a href={photo.webUrl} style={{ display: "block" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- our own WebP thumbnail, sized on upload */}
              <img
                src={photo.thumbUrl}
                // The tile's width, magnified by the 4:3 cut of a wider photograph: the browser
                // takes the smallest stored width that fills it at the screen's density (§414).
                // A photo from before has no ladder, no `srcset` and no `sizes`: its thumbnail,
                // as it always was, rather than a 2400-pixel master on a wide tile.
                srcSet={pictureSrcSet(photo.webUrl, photo.width)}
                sizes={pictureSrcSet(photo.webUrl, photo.width) ? pictureSizes("tile", 100, coverMagnification(photo.width, photo.height, 4 / 3)) : undefined}
                alt={t("photoAlt", { n: photo.position, total: album.photoCount, title: album.title })}
                width={photo.width}
                height={photo.height}
                loading={index < 8 ? "eager" : "lazy"}
                decoding="async"
                style={{ display: "block", width: "100%", height: "auto", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 6 }}
              />
            </a>
          </Box>
        ))}
      </Box>

      {/* Under the photographs, where somebody recognises themselves (§323): how to have one taken down. */}
      <Typography variant="body2" color="text.secondary" sx={{ mt: { xs: DENSITY.sectionGap, sm: 3 } }}>
        {t.rich("photosNotice", { contact: (chunks) => <ContactLink>{chunks}</ContactLink> })}
      </Typography>
    </Container>
  );
}
