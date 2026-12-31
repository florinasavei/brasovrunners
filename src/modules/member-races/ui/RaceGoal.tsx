import TimerIcon from "@mui/icons-material/Timer";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import FactTiles, { type Fact } from "@/shared/ui/FactTiles";
import { goalAsSaid, passingTimes } from "../domain/goal";
import { kilometreWords, metreWords, paceOf, type RaceWords, resultClock } from "../words";

type Wanted = { metres: number | null; elevationMetres: number | null; goalSeconds: number | null };

/** A race still ahead, in figures (§1180): its kilometres and climb, the pace and the time its runner wants. None, while only the kilometres are known: the line of its day says those. */
export function wantedFacts({ metres, elevationMetres, goalSeconds }: Wanted, locale: Locale, t: RaceWords): Fact[] {
  if (elevationMetres === null && goalSeconds === null) return [];
  const said = goalSeconds === null ? null : goalAsSaid(goalSeconds, metres);
  return [
    ...(metres !== null ? [{ label: t("fact.distance"), value: kilometreWords(metres, locale) }] : []),
    ...(elevationMetres !== null ? [{ label: t("fact.elevation"), value: metreWords(elevationMetres, locale) }] : []),
    ...(goalSeconds !== null && metres !== null ? [{ label: t("fact.pace"), value: paceOf((goalSeconds * 1000) / metres) }] : []),
    ...(goalSeconds !== null ? [{ label: t("fact.time"), value: resultClock(goalSeconds), ...(said?.over ? { note: t(`at.${said.over}`, { time: resultClock(said.seconds) }) } : {}) }] : []),
  ];
}

/** «Timpi de trecere»: the clock along the race at the pace of the goal, folded under its figures. */
export default function RaceGoal({ race, facts, locale, t }: { race: Wanted; facts: readonly Fact[]; locale: Locale; t: RaceWords }) {
  const { metres, goalSeconds } = race;
  return (
    <Box sx={{ mt: 1 }} data-testid="race-goal">
      <FactTiles facts={facts} />
      {metres !== null && goalSeconds !== null && (
        <Box component="details" sx={DISCLOSURE_SX} data-testid="race-passing">
          <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
            <TimerIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("passing.title")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t("passing.even", { pace: paceOf((goalSeconds * 1000) / metres) })}
          </Typography>
          <FactTiles
            facts={passingTimes(goalSeconds, metres).map((mark) => ({
              label: mark.at === "finish" ? t("passing.finish", { km: kilometreWords(mark.metres, locale) }) : mark.at ? t(`passing.${mark.at}`) : kilometreWords(mark.metres, locale),
              value: resultClock(mark.seconds),
            }))}
          />
        </Box>
      )}
    </Box>
  );
}
