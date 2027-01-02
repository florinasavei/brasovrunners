import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import type { Locale } from "@/i18n/routing";
import type { PlanRace } from "../plan-race";
import { raceFactsOf } from "../plan-words";
import type { TrainingWords } from "../workout-words";
import FactLine from "./FactLine";

/** The race a plan leads to (§1199) on one line: on the plan's card in a list, and in its week of the plan's tree. */
export default function PlanRaceLine({ race, today, locale, t }: { race: PlanRace | undefined; today: string; locale: Locale; t: TrainingWords }) {
  if (!race) return null;
  return (
    <FactLine glyph={EmojiEventsIcon} testId="plan-leads-to">
      <b>{race.name}</b> · {raceFactsOf(race, { today, position: "inline", locale, t }).join(" · ")}
    </FactLine>
  );
}
