import DirectionsBikeIcon from "@mui/icons-material/DirectionsBike";
import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import DownhillSkiingIcon from "@mui/icons-material/DownhillSkiing";
import FitnessCenterIcon from "@mui/icons-material/FitnessCenter";
import HikingIcon from "@mui/icons-material/Hiking";
import PoolIcon from "@mui/icons-material/Pool";
import SelfImprovementIcon from "@mui/icons-material/SelfImprovement";
import SportsHandballIcon from "@mui/icons-material/SportsHandball";
import TerrainIcon from "@mui/icons-material/Terrain";
import type { Locale } from "@/i18n/routing";
import { SPORTS, type Sport } from "@/infrastructure/strava/strava-client";
import type { WorkoutKind } from "@/modules/training/fields";
import { surfaceWord } from "@/modules/training/surface-word";
import type { TrainingWords } from "@/modules/training/workout-words";

/** Each sport's picture (§1195): the gym's and yoga's are the ones their kind wears in the calendar (`KindMark`). */
export const SPORT_GLYPH = {
  run: DirectionsRunIcon,
  trail: TerrainIcon,
  gym: FitnessCenterIcon,
  yoga: SelfImprovementIcon,
  ride: DirectionsBikeIcon,
  swim: PoolIcon,
  hike: HikingIcon,
  ski: DownhillSkiingIcon,
  other: SportsHandballIcon,
} as const;

/** What a sport is in the calendar. */
const KIND = { run: "easy", trail: "easy", gym: "strength", yoga: "yoga", ride: "other", swim: "other", hike: "other", ski: "other", other: "other" } as const satisfies Record<Sport, WorkoutKind>;

/** Its word: the calendar's own where the calendar has it, so each is said in one place. */
export function sportWord(sport: Sport, locale: Locale, t: TrainingWords): string {
  if (sport === "run") return t("watch.run");
  if (sport === "trail") return surfaceWord("TRAIL", locale);
  return sport === "gym" || sport === "yoga" || sport === "other" ? t(`kind.${KIND[sport]}`) : t(`strava.sports.${sport}`);
}

/** The boxes a sport starts a new workout with (§1195): its kind, and for one the calendar has no kind for, its word as the title. */
export function asWorkout(sport: Sport, locale: Locale, t: TrainingWords): { kind: WorkoutKind; title: string | null } {
  const kind = KIND[sport];
  return { kind, title: kind === "other" && sport !== "other" ? sportWord(sport, locale, t) : null };
}

/** The sport an address names, or none. */
export const readSport = (value: unknown): Sport | null => SPORTS.find((sport) => sport === value) ?? null;
