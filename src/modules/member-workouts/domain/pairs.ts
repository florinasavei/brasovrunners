import { signedDay } from "@/modules/watch/domain/sign";

/**
 * Which run is which workout (§1177; the owner: «ca să pot să trag automat din Garmin cum s-a făcut antrenamentul»): a run their watch sent
 * stands for the workout of the day its sign names (§1178: «gen nu pot să am ceva correlation ID?»), or else of the day it was run — the one
 * whose title it carries, else the day's only one. Worked out each time a page is drawn and never kept, so a link ended takes with it all
 * that came from the watch. Pure.
 */
export type Planned = { id: string; day: string; title: string; /** Something to run: strength and a rest are no watch's run. */ runs: boolean };
export type Measured = { id: string; day: string; name: string | null };

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** By workout, the run that did it. A day with two runs and two workouts pairs only those told apart by name. */
export function pairRuns(workouts: readonly Planned[], measured: readonly Measured[]): Map<string, string> {
  const pairs = new Map<string, string>();
  // A sign whose workout is gone says nothing: the run is then its own day's, as one with no sign.
  const dayOf = ({ day, name }: Measured) => {
    const signed = signedDay(name);
    return workouts.some((workout) => workout.runs && workout.day === signed) ? (signed as string) : day;
  };
  for (const [day, runs] of Map.groupBy(measured, dayOf)) {
    const free = new Map(runs.map((run) => [run.id, ` ${plain(run.name ?? "")} `]));
    let open = workouts.filter((workout) => workout.day === day && workout.runs);
    // The longest title first: «Tempo» is also in the name of «Tempo lung».
    for (const workout of open.toSorted((a, b) => b.title.length - a.title.length)) {
      const title = plain(workout.title);
      const own = title === "" ? undefined : [...free].find(([, name]) => name.includes(` ${title} `));
      if (!own) continue;
      pairs.set(workout.id, own[0]);
      free.delete(own[0]);
    }
    open = open.filter((workout) => !pairs.has(workout.id));
    if (open.length === 1 && free.size === 1) pairs.set(open[0].id, [...free.keys()][0]);
  }
  return pairs;
}
