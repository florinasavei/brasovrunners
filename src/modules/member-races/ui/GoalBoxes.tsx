"use client";

import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState } from "react";
import { RUN_TIME_LIMITS, RUN_TIME_ROW_SX, runTimeNames, runTimeParts } from "@/modules/member-workouts/run-time-boxes";
import { formatPace, parsePace } from "@/modules/training/domain/workout";
import { useRecall } from "@/shared/forms/recall";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { atThatPace, goalAsSaid, goalFrom, metresTyped, ROAD_DISTANCE_NAMES, ROAD_DISTANCES, type RoadDistance } from "../domain/goal";
import { kilometreWords, paceOf, resultClock } from "../words";

type Typed = { hours: string; minutes: string; seconds: string; over: RoadDistance | ""; pace: string; by: "time" | "pace" };
type Words = { time: string; hours: string; minutes: string; seconds: string; over: string; whole: string; road: Record<RoadDistance, string>; pace: string; paceHelp: string; /** With `{time}`, `{km}` and `{pace}`. */ is: string; needsKm: string };

const NAMES = runTimeNames("goalTime");

/** The time in the three boxes, in seconds; null while there is none. */
function secondsIn({ hours, minutes, seconds }: Typed): number | null {
  const total = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  return total > 0 && Number.isInteger(total) ? total : null;
}

/** The box that is not being written follows the one that is: the pace a time, the time a pace, over the distance the time is for. */
function inStep(typed: Typed, race: number | null): Typed {
  const over = typed.over === "" ? race : ROAD_DISTANCES[typed.over];
  if (typed.by === "pace") {
    const pace = parsePace(typed.pace);
    return pace === null || over === null ? typed : { ...typed, ...runTimeParts(atThatPace(pace, 1000, over)) };
  }
  const time = secondsIn(typed);
  const pace = time === null || over === null ? "" : formatPace((time * 1000) / over);
  // A pace the save would refuse (a night on a mountain) is left unsaid, and the time stands.
  return { ...typed, pace: parsePace(pace) === null ? "" : pace };
}

/**
 * «Ce vreau» (§1180): the time and the pace a runner aims for, each told by the other and the race's kilometres as they write. An island,
 * because the two are one goal: a time changed beside a pace left behind would be two. With no script both are boxes like any other, and the
 * save takes the time. `metres` is a club race's own length; any other's is read from the form's box as it is written.
 */
export default function GoalBoxes(props: { seconds: number | null; metres: number | null; ofEvent: boolean; locale: string; words: Words }) {
  const { generation } = useRecall();
  return <Boxes key={generation} {...props} />;
}

function Boxes({ seconds, metres, ofEvent, locale, words }: Parameters<typeof GoalBoxes>[0]) {
  const recall = useRecall();
  const root = useRef<HTMLDivElement>(null);
  const [race, setRace] = useState(() => (recall.has && !ofEvent ? metresTyped(recall.value("km") ?? "") : metres));
  const [typed, setTyped] = useState<Typed>(() => {
    if (recall.has) {
      const over = recall.value("goalOver") as RoadDistance | undefined;
      return { hours: recall.value(NAMES.hours) ?? "", minutes: recall.value(NAMES.minutes) ?? "", seconds: recall.value(NAMES.seconds) ?? "", over: over && over in ROAD_DISTANCES ? over : "", pace: recall.value("goalPace") ?? "", by: recall.value("goalBy") === "pace" ? "pace" : "time" };
    }
    const said = seconds === null ? null : goalAsSaid(seconds, metres);
    return inStep({ ...runTimeParts(said?.seconds), over: said?.over ?? "", pace: "", by: "time" }, metres);
  });
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form || ofEvent) return;
    const written = ({ target }: Event) => {
      if (!(target instanceof HTMLInputElement) || target.name !== "km") return;
      const now = metresTyped(target.value);
      setRace(now);
      setTyped((typed) => inStep(typed, now));
    };
    form.addEventListener("input", written);
    return () => form.removeEventListener("input", written);
  }, [ofEvent]);
  const write = (change: Partial<Typed>) => setTyped((now) => inStep({ ...now, ...change }, race));

  const whole = goalFrom({ time: secondsIn(typed), over: typed.over || null, pace: parsePace(typed.pace), by: typed.by }, race);
  const said = whole === "km" ? words.needsKm : whole === null || race === null ? "" : words.is.replace("{time}", resultClock(whole)).replace("{km}", kilometreWords(race, locale)).replace("{pace}", paceOf((whole * 1000) / race));
  return (
    <Box ref={root} data-testid="race-goal-boxes">
      <Box sx={{ display: "grid", gap: 1.5, alignItems: "end", gridTemplateColumns: { xs: "repeat(auto-fit, minmax(130px, 1fr))", sm: "minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr)" } }}>
        <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0, gridColumn: { xs: "1 / -1", sm: "auto" } }}>
          <Typography component="legend" variant="caption" color="text.secondary" sx={{ p: 0, mb: 0.75 }}>
            {words.time}
          </Typography>
          <Box sx={RUN_TIME_ROW_SX}>
            {(["hours", "minutes", "seconds"] as const).map((part) => (
              <TextField
                key={part}
                id={recall.idOf(NAMES[part])}
                name={NAMES[part]}
                label={words[part]}
                size="small"
                type="number"
                value={typed[part]}
                error={recall.named("goalTime")}
                onChange={({ target }) => write({ [part]: target.value, by: "time" })}
                slotProps={{ htmlInput: { inputMode: "numeric", min: 0, max: RUN_TIME_LIMITS[part], step: 1 }, inputLabel: { shrink: true } }}
              />
            ))}
          </Box>
        </Box>
        <TextField select name="goalOver" id={recall.idOf("goalOver")} label={words.over} size="small" value={typed.over} onChange={({ target }) => write({ over: target.value as Typed["over"] })} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ "& select": { ...TAP_TARGET, boxSizing: "border-box" } }}>
          <option value="">{words.whole}</option>
          {ROAD_DISTANCE_NAMES.map((name) => (
            <option key={name} value={name}>
              {words.road[name]}
            </option>
          ))}
        </TextField>
        <TextField
          name="goalPace"
          id={recall.idOf("goalPace")}
          label={words.pace}
          size="small"
          value={typed.pace}
          error={recall.named("goalPace")}
          onChange={({ target }) => write({ pace: target.value, by: "pace" })}
          slotProps={{ htmlInput: { inputMode: "text", maxLength: 5, pattern: "[0-9]{1,2}[:.,][0-5][0-9]", title: words.paceHelp }, inputLabel: { shrink: true } }}
        />
      </Box>
      <input type="hidden" name="goalBy" value={typed.by} />
      <Typography role="status" variant="body2" sx={{ mt: 1, minHeight: "1.5em", fontWeight: 600 }} data-testid="race-goal-said">
        {said}
      </Typography>
    </Box>
  );
}
