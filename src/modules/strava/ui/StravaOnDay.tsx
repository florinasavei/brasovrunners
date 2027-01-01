import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Words } from "@/modules/member-connections/ui/LinkCard";
import { pairToldTwice, type Planned } from "@/modules/member-workouts/domain/pairs";
import { ranWords } from "@/modules/training/workout-words";
import type { StravaRuns } from "../service";
import ViewOnStrava from "./ViewOnStrava";

/** Strava's own answer, asked once for the whole page, and the workouts and the watch's runs its runs may be. */
export type StravaDays = { reading: Promise<StravaRuns>; planned: readonly Planned[] };

/**
 * The run that did this workout, as Strava has it now (§1178; the owner, of «Cum a fost?»: «nu pot pune automat de pe strava aici?»). Drawn
 * for its owner while the page is open and kept nowhere, as Strava asks (§1172), so it fills no box and is in no sum. Nothing while Strava
 * is asked, when it is silent or has no such run; `told` when their watch already said how far and how long.
 */
export default async function StravaOnDay({ strava, id, of, told, locale, t }: { strava: StravaDays; id: string; of: string; told: boolean } & Words) {
  const found = await strava.reading;
  if (found.state !== "runs") return null;
  const mine = pairToldTwice(
    strava.planned,
    found.runs.map(({ url, day, name, metres }) => ({ id: url, day, name, metres })),
  ).get(id);
  const run = found.runs.find(({ url }) => url === mine);
  if (!run) return null;
  const facts = told ? null : [ranWords({ metres: run.metres, seconds: run.seconds, effort: null }, locale, t), run.device].filter(Boolean).join(" · ");
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1 }} data-testid="strava-on-day">
      {facts && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
          <DirectionsRunIcon aria-hidden="true" color="primary" sx={{ fontSize: 20 }} />
          <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0 }}>
            {facts}
          </Typography>
        </Box>
      )}
      <ViewOnStrava href={run.url} of={of} />
    </Box>
  );
}
