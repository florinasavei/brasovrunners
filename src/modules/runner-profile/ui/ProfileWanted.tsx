import FlagIcon from "@mui/icons-material/Flag";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import type { ShownMemberRace } from "@/modules/member-races/repository";
import { wantedFacts } from "@/modules/member-races/ui/RaceGoal";
import { goalWords, kilometreWords } from "@/modules/member-races/words";
import { FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import FactTiles from "@/shared/ui/FactTiles";
import { softCard } from "@/theme/surfaces";
import type { ProfileRace } from "../repository";
import { beforeWords, type ProfileWords, raceDate } from "../words";
import { RacePageLink, RacePen } from "./RaceLinks";

/**
 * «Curse planificate», the owner's name for them since §1193 (§1183; the owner, 2026-12-31: «și bagă ca și curse dorite…», «la cursă și km, și elevație, și pace dorit, și timp dorit»):
 * the ticked races still ahead, the nearest first, each in the same figures its runner reads in the zone (`wantedFacts`, §1180) — the time
 * and the pace only where they ticked those too, for the read gives none otherwise. Under them the last year they were at it, among those they
 * `ran` (§1193). Nothing, while no race is ahead.
 */
export default async function ProfileWanted({ races, ran, editable, locale, t }: { races: readonly ShownMemberRace[]; ran: readonly ProfileRace[]; editable: boolean; locale: Locale; t: ProfileWords }) {
  if (races.length === 0) return null;
  const tRaces = await getTranslations({ locale, namespace: "Races" });
  return (
    <section aria-labelledby="profile-wanted" data-testid="profile-wanted">
      <Typography id="profile-wanted" variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5, display: "flex", alignItems: "center", gap: 1 }}>
        <FlagIcon aria-hidden="true" sx={{ ...FOLD_GLYPH_SX, color: "secondary.main" }} />
        {tRaces("mine")}
      </Typography>
      <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } }}>
        {races.map((race) => {
          const facts = wantedFacts(race, locale, tRaces);
          const before = beforeWords(ran, race, t);
          return (
            <Card key={race.id} component="li" variant="outlined" sx={{ ...softCard, position: "relative", p: { xs: 1.5, sm: 2 } }} data-testid="profile-wanted-race">
              <Typography variant="h3" sx={{ fontSize: "1.0625rem", fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere", pr: editable ? 5 : 0 }}>
                {race.name}
              </Typography>
              <Typography variant="body2" sx={{ mt: 0.5, pr: editable ? 5 : 0 }}>
                {[raceDate(race, locale), race.place, facts.length === 0 && race.metres !== null && kilometreWords(race.metres, locale)].filter(Boolean).join(" · ")}
              </Typography>
              {race.kind && (
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                  {race.kind}
                </Typography>
              )}
              {race.goalFinish && race.goalSeconds === null && <Typography variant="body2">{goalWords(race, tRaces)}</Typography>}
              {facts.length > 0 && (
                <Box sx={{ mt: 1 }}>
                  <FactTiles facts={facts} />
                </Box>
              )}
              {before && (
                <Typography variant="body2" sx={{ mt: 1 }} data-testid="profile-wanted-before">
                  {before}
                </Typography>
              )}
              <RacePageLink race={race} locale={locale} t={t} />
              {editable && <RacePen race={race} t={t} />}
            </Card>
          );
        })}
      </Box>
    </section>
  );
}
