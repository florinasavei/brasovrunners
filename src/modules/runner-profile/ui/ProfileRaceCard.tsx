import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import SportsScoreIcon from "@mui/icons-material/SportsScore";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import PictureLightbox from "@/modules/content/rich-text/ui/PictureLightbox";
import { pictureSizes, pictureSrcSet } from "@/modules/media/ladder";
import { kilometreWords, resultClock } from "@/modules/member-races/words";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import { heroSurface, softCard } from "@/theme/surfaces";
import type { ProfileRace } from "../repository";
import { type ProfileWords, raceAnchor, raceDate, raceFacts, racePage } from "../words";
import { RacePageLink, RacePen } from "./RaceLinks";

/** Every picture stands four across to five down, how a phone's own photograph and a post's both fit, and the rows stay even. */
const SHAPE = { display: "block", width: "100%", aspectRatio: "4 / 5" } as const;

/**
 * One race of the portfolio (§1176, amended §1178): the picture, which opens large in place, then every fact in words, because what is
 * written on a picture no screen reader and no search on the page can read. `before` is the year their runner was last at it; `first` is
 * loaded at once, the rest as they come near; `editable` is for its owner alone.
 */
export default function ProfileRaceCard({ race, before, first, editable, locale, t }: { race: ProfileRace; before: string | null; first: boolean; editable: boolean; locale: Locale; t: ProfileWords }) {
  const { picture } = race;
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
        {(racePage(race, locale) || race.stravaLink) && (
          <Box sx={{ mt: "auto", display: "flex", flexWrap: "wrap", columnGap: 2 }}>
            <RacePageLink race={race} locale={locale} t={t} />
            {race.stravaLink && <ViewOnStrava href={race.stravaLink} of={race.name} />}
          </Box>
        )}
      </Box>
      {editable && <RacePen race={race} t={t} />}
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
