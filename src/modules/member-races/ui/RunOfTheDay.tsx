import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import LockIcon from "@mui/icons-material/Lock";
import WatchIcon from "@mui/icons-material/Watch";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Suspense } from "react";
import type { Locale } from "@/i18n/routing";
import type { StravaRuns } from "@/modules/strava/service";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import FactLine from "@/modules/training/ui/FactLine";
import type { TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { SeeActivity } from "@/modules/watch/ui/WatchRunOnDay";
import { runOfRace } from "../domain/races";
import { kilometreWords, paceOf, type RaceWords, resultClock } from "../words";

type Race = { name: string; raceOn: string; metres: number | null };
type With = { race: Race; locale: Locale; t: RaceWords; tTraining: TrainingWords };

/** To the second, as the boxes under it ask for it. */
function figures({ metres, seconds }: { metres: number | null; seconds: number | null }, locale: Locale): string {
  return [metres && kilometreWords(metres, locale), seconds && resultClock(seconds), metres && seconds && paceOf((seconds * 1000) / metres)].filter(Boolean).join(" · ");
}

const ROW_SX = { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2 } as const;

/**
 * «Din ziua cursei» (§1193; the owner: «ar trebui să pot importa din Strava»), at the head of «Cum a fost»: the run their watch sent and the one
 * Strava has of that day, with the way to each, to be read beside the boxes. Strava's agreement and the privacy notice let a run be shown to
 * its own runner and kept nowhere, and a race may be read by others: so it fills no box and is saved with nothing, and the card says so.
 * Nothing, for a race whose day brought no run from a watch and whose runner has no Strava account linked.
 */
export default function RunOfTheDay({ race, watch, strava, locale, t, tTraining }: With & { watch: readonly WatchRunRow[]; strava: Promise<StravaRuns> | null }) {
  const measured = runOfRace(watch, race);
  if (!measured && !strava) return null;
  const same = { race, locale, t, tTraining };
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 0.5, p: 1.5, mb: 2, borderRadius: "12px", bgcolor: "action.hover" }} data-testid="race-day-runs">
      <Typography variant="body2" sx={{ fontWeight: 700 }}>
        {t("ofTheDay.title")}
      </Typography>
      {measured && (
        <Box sx={ROW_SX}>
          <FactLine glyph={WatchIcon} strong testId="race-day-watch">
            {[figures(measured, locale), measured.device].filter(Boolean).join(" · ")}
          </FactLine>
          <SeeActivity run={measured} of={race.name} t={tTraining} />
        </Box>
      )}
      {strava && (
        <Suspense fallback={<FactLine glyph={DirectionsRunIcon} quiet>{tTraining("strava.waiting")}</FactLine>}>
          <OnStrava reading={strava} told={measured !== null} {...same} />
        </Suspense>
      )}
      <FactLine glyph={LockIcon} quiet>
        {t("ofTheDay.note")}
      </FactLine>
    </Box>
  );
}

/** `told`: their watch already said how far and how long, so Strava's is the way to it alone (§1189). */
async function OnStrava({ race, reading, told, locale, t, tTraining }: With & { reading: Promise<StravaRuns>; told: boolean }) {
  const found = await reading;
  const run = found.state === "runs" ? runOfRace(found.runs, race) : null;
  if (!run) {
    return (
      <FactLine glyph={DirectionsRunIcon} quiet testId="race-day-none">
        {found.state === "runs" ? t("ofTheDay.none") : tTraining(found.state === "away" ? "strava.away" : "strava.ended")}
      </FactLine>
    );
  }
  return (
    <Box sx={ROW_SX} data-testid="race-day-strava">
      {!told && (
        <FactLine glyph={DirectionsRunIcon} strong>
          {[figures(run, locale), run.device].filter(Boolean).join(" · ")}
        </FactLine>
      )}
      <ViewOnStrava href={run.url} of={race.name} />
    </Box>
  );
}
