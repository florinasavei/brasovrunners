import EditIcon from "@mui/icons-material/Edit";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { formatCalendarDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { pictureSizes, pictureSrcSet } from "@/modules/media/ladder";
import { kilometreWords, metreWords, paceOf, resultClock } from "@/modules/member-races/words";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import type { ProfileRace } from "../repository";
import type { ProfileWords } from "../words";

/** The tallest a picture is drawn: four across to five down, how a phone's own photograph and a post's both fit. */
const TALLEST = 4 / 5;

/**
 * One race on its runner's page (§1176): the picture, then every fact in words, because what is written on a picture no screen reader
 * and no search on the page can read. `first` is loaded at once, the rest as they come near. `editable` is for its owner alone.
 */
export default function ProfileRaceCard({ race, first, editable, locale, t }: { race: ProfileRace; first: boolean; editable: boolean; locale: Locale; t: ProfileWords }) {
  const { picture } = race;
  const facts = [
    ...(race.resultSeconds !== null ? [{ label: t("time"), value: resultClock(race.resultSeconds) }] : []),
    ...(race.metres !== null ? [{ label: t("distance"), value: kilometreWords(race.metres, locale) }] : []),
    ...(race.elevationMetres !== null ? [{ label: t("elevation"), value: metreWords(race.elevationMetres, locale) }] : []),
    ...(race.paceSeconds !== null ? [{ label: t("pace"), value: paceOf(race.paceSeconds) }] : []),
  ];
  const own = race.slug ? getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug: race.slug } } }) : null;
  const page = own ?? race.link;
  return (
    <Card component="li" variant="outlined" sx={{ display: "flex", flexDirection: "column" }} data-testid="profile-race">
      {picture && (
        <MuiLink href={picture.webUrl} target="_blank" rel="noopener noreferrer" aria-label={t("pictureOpen", { race: race.name })} sx={{ display: "block", lineHeight: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a stored variant, as every picture of the site */}
          <img
            src={picture.webUrl}
            srcSet={pictureSrcSet(picture.webUrl, picture.width)}
            sizes={pictureSizes("cover")}
            width={picture.width}
            height={picture.height}
            alt={t("pictureAlt", { race: race.name })}
            loading={first ? "eager" : "lazy"}
            decoding="async"
            style={{ display: "block", width: "100%", height: "auto", aspectRatio: String(Math.max(picture.width / picture.height, TALLEST)), objectFit: "cover" }}
          />
        </MuiLink>
      )}
      <Box sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1, flexGrow: 1 }}>
        <Box>
          <Typography variant="h3" sx={{ fontSize: "1.125rem", fontWeight: 700, overflowWrap: "anywhere" }}>
            {race.name}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
            {[formatCalendarDay(race.raceOn, { locale, position: "start" }), race.place].filter(Boolean).join(" · ")}
          </Typography>
        </Box>
        {(race.kind || race.personalBest) && (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {race.kind && <GlyphChip glyph="type:RACE" variant="outlined" label={race.kind} />}
            {race.personalBest && <GlyphChip glyph="tier:medal" color="success" label={race.personalBest} />}
          </Box>
        )}
        {facts.length > 0 && (
          <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: 2, rowGap: 0.75 }}>
            {facts.map(({ label, value }) => (
              <Box key={label}>
                <Typography component="dt" variant="body2" color="text.secondary">
                  {label}
                </Typography>
                <Typography component="dd" sx={{ m: 0, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                  {value}
                </Typography>
              </Box>
            ))}
          </Box>
        )}
        {(race.stravaLink || page || editable) && (
          <Box sx={{ mt: "auto", display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2 }}>
            {race.stravaLink && <ViewOnStrava href={race.stravaLink} of={race.name} />}
            {page && (
              <MuiLink href={page} variant="body2" aria-label={t("racePageNamed", { race: race.name })} {...(own ? {} : { target: "_blank", rel: "noopener noreferrer nofollow ugc" })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
                {t("racePage")}
              </MuiLink>
            )}
            {editable && (
              <ButtonLink href={{ pathname: "/members-area/races", query: { edit: race.id } }} variant="text" size="small" aria-label={t("changeRaceNamed", { race: race.name })} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, ml: "auto" }}>
                <EditIcon aria-hidden="true" sx={glyphSx("small")} />
                {t("changeRace")}
              </ButtonLink>
            )}
          </Box>
        )}
      </Box>
    </Card>
  );
}
