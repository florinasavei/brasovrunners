import DirectionsBikeIcon from "@mui/icons-material/DirectionsBike";
import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import DownhillSkiingIcon from "@mui/icons-material/DownhillSkiing";
import FitnessCenterIcon from "@mui/icons-material/FitnessCenter";
import GroupIcon from "@mui/icons-material/Group";
import HikingIcon from "@mui/icons-material/Hiking";
import LockIcon from "@mui/icons-material/Lock";
import PoolIcon from "@mui/icons-material/Pool";
import PublicIcon from "@mui/icons-material/Public";
import SelfImprovementIcon from "@mui/icons-material/SelfImprovement";
import SportsHandballIcon from "@mui/icons-material/SportsHandball";
import TerrainIcon from "@mui/icons-material/Terrain";
import { SPORTS, type Sport } from "@/infrastructure/strava/strava-client";
import type { WorkoutKind } from "@/modules/training/fields";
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

/** Who sees one on Strava (§1189; the owner: «și aici trebuie să văd dacă sunt private sau nu»); the word is always there, the glyph beside it. */
export const SEEN_GLYPH = { everyone: PublicIcon, followers_only: GroupIcon, only_me: LockIcon } as const;

/** What a sport is in the calendar. */
const KIND = { run: "easy", trail: "easy", gym: "strength", yoga: "yoga", ride: "other", swim: "other", hike: "other", ski: "other", other: "other" } as const satisfies Record<Sport, WorkoutKind>;

/** Its word: the calendar's own where the calendar has it, so each is said in one place. A run is said with what it is on (§1198; the owner: «filtrele astea trebuie să fie alergare asfalt vs alergare trail»). */
export function sportWord(sport: Sport, t: TrainingWords): string {
  return sport === "gym" || sport === "yoga" || sport === "other" ? t(`kind.${KIND[sport]}`) : t(`strava.sports.${sport}`);
}

/** The boxes a sport starts a new workout with (§1195): its kind, and for one the calendar has no kind for, its word as the title. */
export function asWorkout(sport: Sport, t: TrainingWords): { kind: WorkoutKind; title: string | null } {
  const kind = KIND[sport];
  return { kind, title: kind === "other" && sport !== "other" ? sportWord(sport, t) : null };
}

/** The sport an address names, or none. */
export const readSport = (value: unknown): Sport | null => SPORTS.find((sport) => sport === value) ?? null;
