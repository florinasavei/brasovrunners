import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { getLocale, getTranslations } from "next-intl/server";
import { formatCalendarDay } from "@/i18n/dates";
import { groupAlbumsByEvent, type PublicAlbumSummary } from "@/modules/content/gallery/repository";
import { DENSITY } from "@/theme/density";
import AlbumGrid from "./AlbumGrid";

/**
 * The public gallery, one section per event (§1144): the event's title once, its albums under it, and — when they are all from one day —
 * the day once too, beside how many there are. The albums of no event close the page under «Alte albume». With no event to name, the
 * grid alone, as it was; the empty gallery's sentence is the grid's.
 */
export default async function AlbumsByEvent({ albums: pending }: { albums: Promise<PublicAlbumSummary[]> }) {
  const t = await getTranslations("Gallery");
  const locale = await getLocale();
  const groups = groupAlbumsByEvent(await pending);
  if (groups.every((group) => group.title === null)) return <AlbumGrid albums={pending} />;

  const sections = groups.map((group, index) => {
    const days = new Set(group.albums.map((album) => formatCalendarDay(album.takenOn, { locale, style: "long" })));
    // Said once, above, for several albums of one day; otherwise each card says its own.
    const day = group.albums.length > 1 && days.size === 1 ? [...days][0] : null;
    const count = t("albumCount", { count: group.albums.length });
    return (
      <Box component="section" key={group.key} aria-labelledby={`album-group-${index}`} data-testid="album-group">
        <Typography variant="h2" id={`album-group-${index}`} sx={{ fontSize: { xs: "1.25rem", sm: "1.5rem" }, fontWeight: 700 }}>
          {group.title ?? t("otherAlbums")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, mb: { xs: DENSITY.gapSm, sm: 1.5 } }}>
          {day ? `${day} · ${count}` : count}
        </Typography>
        <AlbumGrid
          albums={Promise.resolve(group.albums)}
          titleAs="h3"
          dated={day === null}
          after={groups.slice(0, index).reduce((before, { albums }) => before + albums.length, 0)}
        />
      </Box>
    );
  });
  return <Box sx={{ display: "flex", flexDirection: "column", gap: { xs: DENSITY.sectionGapLg, sm: 5 } }}>{sections}</Box>;
}
