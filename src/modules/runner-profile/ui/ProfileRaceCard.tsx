import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import EditIcon from "@mui/icons-material/Edit";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import SportsScoreIcon from "@mui/icons-material/SportsScore";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import PictureLightbox from "@/modules/content/rich-text/ui/PictureLightbox";
import { pictureSizes, pictureSrcSet } from "@/modules/media/ladder";
import { kilometreWords, resultClock } from "@/modules/member-races/words";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx } from "@/shared/ui/button-glyph";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import { heroSurface, softCard } from "@/theme/surfaces";
import type { ProfileRace } from "../repository";
import { type ProfileWords, raceAnchor, raceDate, raceFacts, racePage } from "../words";

/** Every picture stands four across to five down, how a phone's own photograph and a post's both fit, and the rows stay even. */
const SHAPE = { display: "block", width: "100%", aspectRatio: "4 / 5" } as const;

/**
 * One race of the portfolio (§1176, amended §1178): the picture, which opens large in place, then every fact in words, because what is
 * written on a picture no screen reader and no search on the page can read. `before` is the year their runner was last at it; `first` is
 * loaded at once, the rest as they come near; `editable` is for its owner alone.
 */
export default function ProfileRaceCard({ race, before, first, editable, locale, t }: { race: ProfileRace; before: string | null; first: boolean; editable: boolean; locale: Locale; t: ProfileWords }) {
  const { picture } = race;
  const page = racePage(race, locale);
  const srcSet = picture ? pictureSrcSet(picture.webUrl, picture.width) : undefined;
  const alt = t("pictureAlt", { race: race.name });
  return (
    <Card component="li" id={raceAnchor(race)} variant="outlined" sx={{ ...softCard, position: "relative", display: "flex", flexDirection: "column", scrollMarginTop: 16 }} data-testid="profile-race">
      {picture ? (
        <PictureLightbox src={picture.webUrl} srcSet={srcSet} alt={alt} caption={race.name}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a stored variant, as every picture of the site */}
          <img src={picture.webUrl} srcSet={srcSet} sizes={pictureSizes("tile")} width={picture.width} height={picture.height} alt={alt} loading={first ? "eager" : "lazy"} decoding="async" style={{ ...SHAPE, height: "auto", objectFit: "cover" }} />
        </PictureLightbox>
      ) : (
        <Box aria-hidden="true" sx={{ ...SHAPE, ...heroSurface, display: "grid", placeContent: "center", justifyItems: "center", color: "primary.main", fontSize: { xs: "1.25rem", sm: "1.75rem" }, fontWeight: 700 }}>
          <SportsScoreIcon sx={{ fontSize: 48 }} />
          {race.metres !== null && kilometreWords(race.metres, locale)}
        </Box>
      )}
      <Box sx={{ px: { xs: 1.25, sm: 2 }, pt: 1.25, pb: 1, display: "flex", flexDirection: "column", flexGrow: 1 }}>
        <Typography variant="h4" sx={{ fontSize: { xs: "0.9375rem", sm: "1.0625rem" }, fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>
          {race.name}
        </Typography>
        <Typography variant="body2" sx={{ mt: 0.5, display: "flex", alignItems: "center", gap: 0.5 }}>
          <CalendarMonthIcon aria-hidden="true" sx={{ display: { xs: "none", sm: "block" }, fontSize: 16, flexShrink: 0, color: "text.secondary" }} />
          {raceDate(race, locale)}
        </Typography>
        {race.place && (
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
            {race.place}
          </Typography>
        )}
        {race.resultSeconds !== null && (
          <Typography sx={{ fontSize: { xs: "1.25rem", sm: "1.5rem" }, fontWeight: 700, lineHeight: 1.4, color: "primary.main", fontVariantNumeric: "tabular-nums" }}>
            <Box component="span" sx={SR_ONLY_SX}>
              {`${t("time")} `}
            </Box>
            {resultClock(race.resultSeconds)}
          </Typography>
        )}
        {raceFacts(race, locale, t).map((fact) => (
          <Typography key={fact} variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
            {fact}
          </Typography>
        ))}
        {race.kind && (
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
            {race.kind}
          </Typography>
        )}
        {race.personalBest && <Best words={race.personalBest} />}
        {before && (
          <Typography variant="body2" sx={{ mt: 0.5 }} data-testid="profile-race-before">
            {before}
          </Typography>
        )}
        {(page || race.stravaLink) && (
          <Box sx={{ mt: "auto", display: "flex", flexWrap: "wrap", columnGap: 2 }}>
            {page && (
              <MuiLink href={page.href} variant="body2" aria-label={t("racePageNamed", { race: race.name })} {...page.away} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minHeight: 44 }}>
                <OpenInNewIcon aria-hidden="true" sx={{ fontSize: 16 }} />
                {t("racePage")}
              </MuiLink>
            )}
            {race.stravaLink && <ViewOnStrava href={race.stravaLink} of={race.name} />}
          </Box>
        )}
      </Box>
      {editable && (
        <ButtonLink href={{ pathname: "/members-area/races", query: { edit: race.id } }} aria-label={t("changeRaceNamed", { race: race.name })} sx={{ position: "absolute", top: 4, right: 4, minWidth: 44, width: 44, height: 44, p: 0 }}>
          <Box component="span" sx={{ display: "grid", placeContent: "center", width: 34, height: 34, borderRadius: "50%", bgcolor: "background.paper", boxShadow: 2 }}>
            <EditIcon aria-hidden="true" sx={glyphSx("small")} />
          </Box>
        </ButtonLink>
      )}
    </Card>
  );
}

/** A best in its runner's words, wherever its race is written. */
export function Best({ words }: { words: string }) {
  return (
    <Typography variant="body2" sx={{ mt: 0.25, display: "flex", alignItems: "center", gap: 0.5, fontWeight: 600, overflowWrap: "anywhere" }}>
      <EmojiEventsIcon aria-hidden="true" sx={{ fontSize: 18, flexShrink: 0, color: "secondary.main" }} />
      {words}
    </Typography>
  );
}
