import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import { resultClock } from "@/modules/member-races/words";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import type { ProfileRace } from "../repository";
import { beforeWords, type ProfileWords, raceDate, raceFacts, racePage, sumWords } from "../words";
import ProfileRaceCard, { Best } from "./ProfileRaceCard";

type Props = { year: string; races: readonly ProfileRace[]; all: readonly ProfileRace[]; open: boolean; first: boolean; list: boolean; editable: boolean; locale: Locale; t: ProfileWords };

/** One year of the portfolio (§1176, amended §1178 and §NNN): how many races and what they came to, opened to its pictures or to its lines. `all` is the whole page's, where a race finds its last year. */
export default function ProfileYear({ year, races, all, open, first, list, editable, locale, t }: Props) {
  const named = { "aria-labelledby": `year-${year}` };
  return (
    <Box component="details" open={open} sx={{ ...DISCLOSURE_SX, "&:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } }} data-testid="profile-year">
      <Box component="summary">
        <CalendarMonthIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        <Box sx={{ minWidth: 0 }}>
          <Typography id={`year-${year}`} component="h3" sx={{ fontSize: "1.375rem", fontWeight: 700, lineHeight: 1.3 }}>
            {year}
          </Typography>
          <Typography component="p" sx={{ overflowWrap: "anywhere" }} data-testid="profile-year-sum">
            {sumWords(races, locale, t).join(" · ")}
          </Typography>
        </Box>
      </Box>
      {list ? (
        <Box component="ul" role="list" {...named} sx={{ listStyle: "none", m: 0, ml: 0.5, mb: 2, p: 0, pl: { xs: 1.5, sm: 2.5 }, borderLeft: 2, borderColor: "divider", maxWidth: 860 }}>
          {races.map((race) => (
            <RaceLine key={race.id} race={race} before={beforeWords(all, race, t)} locale={locale} t={t} />
          ))}
        </Box>
      ) : (
        <Box component="ul" role="list" {...named} sx={{ listStyle: "none", p: 0, m: 0, mb: 2, display: "grid", gap: { xs: 1, sm: 2 }, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(3, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" } }}>
          {races.map((race, index) => (
            <ProfileRaceCard key={race.id} race={race} before={beforeWords(all, race, t)} first={first && index === 0} editable={editable} locale={locale} t={t} />
          ))}
        </Box>
      )}
    </Box>
  );
}

/** A race as a line of its year, to be read beside the others: its name leads to its page, its numbers stand under one another. */
function RaceLine({ race, before, locale, t }: { race: ProfileRace; before: string | null; locale: Locale; t: ProfileWords }) {
  const page = racePage(race, locale);
  return (
    <Box component="li" sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", columnGap: 2, py: 1, "&:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } }} data-testid="profile-race-line">
      <Box sx={{ minWidth: 0 }}>
        <Typography component="h4" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
          {page ? (
            <MuiLink href={page.href} aria-label={t("racePageNamed", { race: race.name })} {...page.away} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minHeight: 44 }}>
              {race.name}
              <OpenInNewIcon aria-hidden="true" sx={{ fontSize: 16, flexShrink: 0 }} />
            </MuiLink>
          ) : (
            race.name
          )}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
          {[raceDate(race, locale), race.place, race.kind].filter(Boolean).join(" · ")}
        </Typography>
        {race.personalBest && <Best words={race.personalBest} />}
        {before && <Typography variant="body2">{before}</Typography>}
      </Box>
      <Box sx={{ pt: 1.25, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
        {race.resultSeconds !== null && <Typography sx={{ fontWeight: 700, color: "primary.main" }}>{resultClock(race.resultSeconds)}</Typography>}
        {raceFacts(race, locale, t).map((fact) => (
          <Typography key={fact} variant="body2">
            {fact}
          </Typography>
        ))}
      </Box>
    </Box>
  );
}
