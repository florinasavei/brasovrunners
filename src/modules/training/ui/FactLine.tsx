import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import SentimentDissatisfiedIcon from "@mui/icons-material/SentimentDissatisfied";
import SentimentNeutralIcon from "@mui/icons-material/SentimentNeutral";
import SentimentSatisfiedIcon from "@mui/icons-material/SentimentSatisfied";
import SentimentVeryDissatisfiedIcon from "@mui/icons-material/SentimentVeryDissatisfied";
import SentimentVerySatisfiedIcon from "@mui/icons-material/SentimentVerySatisfied";
import TimerIcon from "@mui/icons-material/Timer";
import Box from "@mui/material/Box";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import Typography from "@mui/material/Typography";
import type { ComponentType, ReactNode } from "react";
import { capitalizeFirst } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import Hint from "@/shared/ui/Hint";
import { isRunKind, type WorkoutKind } from "../fields";
import { effortWord, ranWords, type TrainingWords } from "../workout-words";

/**
 * One line of what is said of a workout (§1190; the owner: «ți-am zis că vreau iconițe și tooltips»): its glyph, its words and, behind a «?», what they
 * mean to whoever does not know. `quiet` is a line beside the point: where it comes from, what will happen by itself.
 */
export default function FactLine({ glyph: Glyph, quiet = false, strong = false, help, testId, children }: { glyph: ComponentType<SvgIconProps>; quiet?: boolean; strong?: boolean; help?: string; testId?: string; children: ReactNode }) {
  return (
    <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1, minWidth: 0 }}>
      <Glyph aria-hidden="true" sx={{ fontSize: 20, flexShrink: 0, color: quiet ? "text.secondary" : "primary.main" }} />
      <Typography variant="body2" sx={{ minWidth: 0, overflowWrap: "anywhere", whiteSpace: "pre-line", ...(strong ? { fontWeight: 600 } : {}), ...(quiet ? { color: "text.secondary" } : {}) }} data-testid={testId}>
        {children}
      </Typography>
      {help && (
        <Box sx={{ flexShrink: 0, ml: -1.25 }}>
          <Hint text={help} />
        </Box>
      )}
    </Box>
  );
}

/** What came of a workout in figures, and the pace of one that is run (§1195); nothing where nothing was measured. */
export function DoneLine({ kind, done, locale }: { kind: WorkoutKind; done: { metres: number | null; seconds?: number | null }; locale: string }) {
  const running = isRunKind(kind);
  const words = ranWords({ ...done, paced: running }, locale);
  return (
    words && (
      <FactLine glyph={running ? DirectionsRunIcon : TimerIcon} strong testId="training-ran">
        {words}
      </FactLine>
    )
  );
}

const FACES = { 1: SentimentVerySatisfiedIcon, 2: SentimentSatisfiedIcon, 3: SentimentNeutralIcon, 4: SentimentDissatisfiedIcon, 5: SentimentVeryDissatisfiedIcon } as const;

/**
 * How hard it felt, said whole (§1190; the owner, of a bare word after the kilometres: «ce înseamnă acest "potrivit"»): its face, its word, its
 * place out of five, and the scale behind the «?». `theirs`, the reader's language, where a coach reads it of somebody else (§1194).
 */
export function EffortLine({ effort, theirs, t }: { effort: number | null; theirs?: Locale; t: TrainingWords }) {
  const level = effort as keyof typeof FACES | null;
  if (!level || !(level in FACES)) return null;
  const said = { effort: effortWord(level, t), level };
  if (theirs) return <FactLine glyph={FACES[level]}>{capitalizeFirst(t("group.felt", said), theirs)}</FactLine>;
  return (
    <FactLine glyph={FACES[level]} strong help={t("log.effortHelp")} testId="training-felt">
      {t("log.felt", said)}
    </FactLine>
  );
}
