import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import { paceOf, resultClock } from "@/modules/member-races/words";
import { FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import { softCard } from "@/theme/surfaces";
import { bestsOf, paceOfBest } from "../domain/history";
import type { ProfileRace } from "../repository";
import { type ProfileWords, raceAnchor, raceDate } from "../words";

/** «Recorduri personale» (§1178): each best in its runner's own words, with its time and its pace, and a press away the race it was run at, on the page's pictures (`page`). Nothing, until they name one. */
export default function ProfileBests({ races, page, locale, t }: { races: readonly ProfileRace[]; page: string; locale: Locale; t: ProfileWords }) {
  const bests = bestsOf(races).map((race) => ({ race, pace: paceOfBest(race) }));
  if (bests.length === 0) return null;
  return (
    <section aria-labelledby="profile-bests" data-testid="profile-bests">
      <Typography id="profile-bests" variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5, display: "flex", alignItems: "center", gap: 1 }}>
        <EmojiEventsIcon aria-hidden="true" sx={{ ...FOLD_GLYPH_SX, color: "secondary.main" }} />
        {t("bests")}
      </Typography>
      <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(auto-fill, minmax(220px, 1fr))" } }}>
        {bests.map(({ race, pace }) => (
          <Card key={race.id} component="li" variant="outlined" sx={softCard}>
            <MuiLink href={`${page}#${raceAnchor(race)}`} color="inherit" underline="none" sx={{ display: "block", height: "100%", p: { xs: 1.5, sm: 2 } }}>
              <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
                {race.personalBest}
              </Typography>
              {race.resultSeconds !== null && (
                <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 1, fontVariantNumeric: "tabular-nums" }}>
                  <Typography sx={{ fontSize: { xs: "1.5rem", sm: "1.875rem" }, fontWeight: 700, lineHeight: 1.3, color: "primary.main" }}>{resultClock(race.resultSeconds)}</Typography>
                  {pace !== null && <Typography variant="body2">{paceOf(pace)}</Typography>}
                </Box>
              )}
              <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                {race.name}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {raceDate(race, locale)}
              </Typography>
            </MuiLink>
          </Card>
        ))}
      </Box>
    </section>
  );
}
