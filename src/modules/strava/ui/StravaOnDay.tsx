import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import Box from "@mui/material/Box";
import type { StravaActivity } from "@/infrastructure/strava/strava-client";
import type { Press, Words } from "@/modules/member-connections/ui/LinkCard";
import { pairToldTwice, type Planned } from "@/modules/member-workouts/domain/pairs";
import FactLine from "@/modules/training/ui/FactLine";
import { ranWords } from "@/modules/training/workout-words";
import type { StravaRuns } from "../service";
import ViewOnStrava from "./ViewOnStrava";

/**
 * Strava's own answer, asked once for the whole page, and the workouts and the watch's runs its runs may be. `writing` is null until the
 * privacy notice in force describes it (§1199): the press that writes there, and the one that asks for the permission first.
 */
export type StravaDays = { reading: Promise<StravaRuns>; planned: readonly Planned[]; writing: { write: Press; allow: Press } | null };

/** The run that did this workout: the one whose link its person put on it, else the one found for it. Null while Strava is silent, or has none. */
export async function runThere({ reading, planned }: StravaDays, id: string, typed: string | null = null): Promise<{ run: StravaActivity; writes: boolean } | null> {
  const found = await reading;
  if (found.state !== "runs") return null;
  const mine =
    typed ??
    pairToldTwice(
      planned,
      found.runs.map(({ url, day, name, metres }) => ({ id: url, day, name, metres })),
    ).get(id);
  const run = found.runs.find(({ url }) => url === mine);
  return run ? { run, writes: found.writes } : null;
}

/**
 * The run that did this workout, as Strava has it now (§1178; the owner, of «Cum a fost?»: «nu pot pune automat de pe strava aici?»). Drawn
 * for its owner while the page is open and kept nowhere, as Strava asks (§1172), so it fills no box and is in no sum. Nothing while Strava
 * is asked, when it is silent or has no such run; `told` when their watch already said how far and how long.
 */
export default async function StravaOnDay({ strava, id, of, told, locale }: { strava: StravaDays; id: string; of: string; told: boolean; locale: Words["locale"] }) {
  const run = (await runThere(strava, id))?.run;
  if (!run) return null;
  const facts = told ? null : [ranWords(run, locale), run.device].filter(Boolean).join(" · ");
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1 }} data-testid="strava-on-day">
      {facts && (
        <FactLine glyph={DirectionsRunIcon} strong>
          {facts}
        </FactLine>
      )}
      <ViewOnStrava href={run.url} of={of} />
    </Box>
  );
}
