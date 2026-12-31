import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { textFieldConstraints } from "@/shared/forms/constraints";
import RecallField from "@/shared/forms/recall";
import { runTimeNames, runTimeParts } from "../run-time-boxes";

const LIMITS = { hours: 24, minutes: 999, seconds: 59 } as const;

/** «Ore», «Minute», «Secunde» (§1178), each saying what goes in it. `secondsClass` is for a page that hides that box until the run was run. */
export default function RunTimeBoxes({ name, legend, words, total, scope, secondsClass }: { name: string; legend: string; words: { hours: string; minutes: string; seconds: string }; total: number | null | undefined; /** Sets the ids apart where a page has several such forms. */ scope?: string; secondsClass?: string }) {
  const names = runTimeNames(name);
  const parts = runTimeParts(total);
  return (
    <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
      <Typography component="legend" variant="caption" color="text.secondary" sx={{ p: 0, mb: 0.75 }}>
        {legend}
      </Typography>
      <Box sx={{ display: "flex", gap: 1, "& > *": { flex: "1 1 0", minWidth: 0, maxWidth: 120 } }}>
        {(["hours", "minutes", "seconds"] as const).map((part) => (
          <RecallField
            key={part}
            name={names[part]}
            {...(scope ? { id: `${names[part]}-${scope}` } : {})}
            className={part === "seconds" ? secondsClass : undefined}
            size="small"
            label={words[part]}
            defaultValue={parts[part]}
            {...textFieldConstraints({ type: "number", min: 0, max: LIMITS[part], step: 1 }, { inputMode: "numeric" })}
          />
        ))}
      </Box>
    </Box>
  );
}
