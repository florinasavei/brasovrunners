import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { type WorkoutItem, workoutBand } from "../domain/workout";
import { lengthWords, paceWords, repeatWords, type TrainingWords } from "../workout-words";

/** The band's four depths of the club's blue, rest to fast. The club's own look (§1162), nobody else's chart. */
const SHADE_OPACITY = [0.16, 0.42, 0.72, 1] as const;

/** The workout as one band, left to right, darker where it is faster. A picture: the steps under it say the same in words. */
export function WorkoutBand({ steps, label }: { steps: readonly WorkoutItem[]; label: string }) {
  const parts = workoutBand(steps);
  if (parts.length === 0) return null;
  return (
    <Box role="img" aria-label={label} title={label} sx={{ display: "flex", height: 14, borderRadius: 7, overflow: "hidden", border: 1, borderColor: "divider" }} data-testid="workout-band">
      {parts.map((part, index) => (
        <Box key={index} sx={{ flex: `${part.weight} 1 0`, minWidth: 0, bgcolor: "primary.main", opacity: SHADE_OPACITY[part.shade] }} />
      ))}
    </Box>
  );
}

/** The steps, numbered, each on a line; a repeat is one step with its own lines under it. */
export default function WorkoutSteps({ steps, locale, t, nested = false }: { steps: readonly WorkoutItem[]; locale: string; t: TrainingWords; nested?: boolean }) {
  if (steps.length === 0) return null;
  return (
    <Box component="ol" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: nested ? 0.5 : 1.25, ...(nested ? { mt: 0.5, pl: 1.5, borderLeft: 2, borderColor: "divider" } : {}) }}>
      {steps.map((item, index) => (
        <Box component="li" key={index} sx={{ display: "flex", gap: 1.25 }}>
          {!nested && (
            <Box
              aria-hidden="true"
              sx={{ width: 26, height: 26, borderRadius: "50%", bgcolor: "primary.main", color: "primary.contrastText", display: "grid", placeItems: "center", fontWeight: 700, fontSize: "0.8125rem", flexShrink: 0 }}
            >
              {index + 1}
            </Box>
          )}
          <Box sx={{ minWidth: 0 }}>
            {item.type === "repeat" ? (
              <>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {nested ? t("steps.times", { times: item.times }) : `${item.times} × (${repeatWords(item.items, locale, t)})`}
                </Typography>
                <WorkoutSteps steps={item.items} locale={locale} t={t} nested />
              </>
            ) : (
              <Typography variant="body2">
                <Box component="span" sx={{ fontWeight: 700 }}>
                  {t(`steps.kind.${item.kind}`)}
                </Box>
                {`: ${lengthWords(item, locale, t)}`}
                {item.pace && `, ${paceWords(item)}`}
                {item.note && (
                  <Box component="span" sx={{ color: "text.secondary" }}>
                    {` · ${item.note}`}
                  </Box>
                )}
              </Typography>
            )}
          </Box>
        </Box>
      ))}
    </Box>
  );
}
