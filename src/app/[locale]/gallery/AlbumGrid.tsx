import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Typography from "@mui/material/Typography";
import { getLocale, getTranslations } from "next-intl/server";
import { formatCalendarDay } from "@/i18n/dates";
import type { PublicAlbumSummary } from "@/modules/content/gallery/repository";
import { coverMagnification, pictureSizes, pictureSrcSet } from "@/modules/media/ladder";
import CardLink from "@/shared/ui/CardLink";
import { fadeInSoft, liftOnHover, riseIn } from "@/theme/motion";
import GooglePhotosButton from "./GooglePhotosButton";
import PhotosNotice from "./PhotosNotice";

/**
 * The albums themselves. The page has read them by now (§1147): the promise is the shape both callers hand over.
 *
 * A card never names its event (§1144): the event is said above the grid — the gallery's section (`AlbumsByEvent`), the event's own page.
 *
 * An album that lives on Google Photos opens there from its card (§1150), beside the card's own link to the album's page: one press from
 * the gallery and from an event's «Galerie foto» tab.
 */
export default async function AlbumGrid({
  albums: pending,
  titleAs = "h2",
  dated = true,
  after = 0,
  notice = false,
}: {
  albums: Promise<PublicAlbumSummary[]>;
  /** The title's heading level: `h3` under a section's own `h2`. */
  titleAs?: "h2" | "h3";
  /** False when the section above says the one day every album here is from. */
  dated?: boolean;
  /** How many album cards the page draws before these: only its first covers load at once. */
  after?: number;
  /** «Vrei să te scoatem din album?» as the grid's last cell — an event's «Galerie foto»; the gallery says it once, above its albums. */
  notice?: boolean;
}) {
  const t = await getTranslations("Gallery");
  const locale = await getLocale();
  const albums = await pending;
  // The line under the title: the album's day and how many photos are here. That the rest are on Google Photos is the button's to say.
  const cards = albums.map((album) => {
    // An album on Google Photos has its pictures there; the one here is its cover, and a count of it would lie (the owner, 2026-12-30).
    const count = album.externalUrl ? null : album.photoCount > 0 ? t("photoCount", { count: album.photoCount }) : t("comingSoon");
    return { album, line: [dated ? formatCalendarDay(album.takenOn, { locale, style: "long" }) : null, count].filter(Boolean).join(" · ") };
  });

  return (
    <Box sx={fadeInSoft}>
      {albums.length === 0 ? (
        <Typography variant="body1">{t("empty")}</Typography>
      ) : (
        <Box
          component="ul"
          sx={{
            listStyle: "none",
            m: 0,
            p: 0,
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" },
            gap: 2,
          }}
        >
          {cards.map(({ album, line }, index) => (
            <Card key={album.id} component="li" variant="outlined" sx={{ display: "flex", flexDirection: "column", ...liftOnHover, ...riseIn(after + index) }}>
              <CardLink href={{ pathname: "/gallery/[slug]", params: { slug: album.slug } }}>
                {album.coverThumbUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- our own WebP thumbnail, sized on upload
                  <img
                    src={album.coverThumbUrl}
                    {...coverWidths(album)}
                    alt=""
                    loading={after + index < 3 ? "eager" : "lazy"}
                    style={{ display: "block", width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }}
                  />
                )}
                <CardContent>
                  <Typography variant="h2" component={titleAs} sx={{ fontSize: "1.125rem", mb: 0.5 }}>
                    {album.title}
                  </Typography>
                  {line && (
                    <Typography variant="body2" color="text.secondary">
                      {line}
                    </Typography>
                  )}
                </CardContent>
              </CardLink>
              {/* Beside the card's link, never inside it; at the foot, so a row of cards keeps its buttons on one line. */}
              {album.externalUrl && (
                <CardContent sx={{ pt: 0, mt: "auto" }}>
                  <GooglePhotosButton href={album.externalUrl} words={t("openExternal")} album={album.title} variant="outlined" size="small" fullWidth />
                </CardContent>
              )}
            </Card>
          ))}
          {notice && (
            <li>
              <PhotosNotice />
            </li>
          )}
        </Box>
      )}
    </Box>
  );
}

/**
 * The cover's `srcset` and `sizes` (§414), or neither. The cover is a card's width — a whole
 * phone below `sm` — so a cover stored with a ladder lets the browser choose among its widths
 * rather than enlarge the thumbnail. A cover from before has no ladder and keeps its thumbnail
 * alone: offered the 2400-pixel master beside it, a 390-pixel phone at 3× took the master for a
 * 1074-pixel card (measured by the re-review).
 */
function coverWidths(album: PublicAlbumSummary): { srcSet?: string; sizes?: string } {
  const srcSet = album.coverWebUrl ? pictureSrcSet(album.coverWebUrl, album.coverWidth) : undefined;
  if (!srcSet) return {};
  return { srcSet, sizes: pictureSizes("cover", 100, coverMagnification(album.coverWidth ?? 0, album.coverHeight ?? 0, 4 / 3)) };
}
