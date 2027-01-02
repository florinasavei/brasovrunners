import BoltIcon from "@mui/icons-material/Bolt";
import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import FitnessCenterIcon from "@mui/icons-material/FitnessCenter";
import HotelIcon from "@mui/icons-material/Hotel";
import RouteIcon from "@mui/icons-material/Route";
import SelfImprovementIcon from "@mui/icons-material/SelfImprovement";
import SpeedIcon from "@mui/icons-material/Speed";
import SportsHandballIcon from "@mui/icons-material/SportsHandball";
import WatchIcon from "@mui/icons-material/Watch";
import Box from "@mui/material/Box";
import type { WorkoutKind } from "../fields";

/** Each kind's own glyph, the same on a day, in the week and on the calendar; the word stands beside it wherever there is room. */
const GLYPH = {
  easy: DirectionsRunIcon,
  intervals: BoltIcon,
  tempo: SpeedIcon,
  long: RouteIcon,
  race: EmojiEventsIcon,
  strength: FitnessCenterIcon,
  yoga: SelfImprovementIcon,
  other: SportsHandballIcon,
  rest: HotelIcon,
  watch: WatchIcon,
} as const;

export type Kind = WorkoutKind | "watch";

/** The club's blue, faint, under what it marks; a race wears the club's orange. */
export const TINT = {
  blue: "color-mix(in srgb, var(--mui-palette-primary-main) 10%, transparent)",
  blueEdge: "color-mix(in srgb, var(--mui-palette-primary-main) 32%, transparent)",
  orange: "color-mix(in srgb, var(--mui-palette-secondary-main) 22%, transparent)",
} as const;

export function KindGlyph({ kind, size }: { kind: Kind; size: number }) {
  const Glyph = GLYPH[kind];
  return <Glyph aria-hidden="true" sx={{ fontSize: size, flexShrink: 0 }} />;
}

/** The kind in a soft square, at the head of a card or a line. */
export default function KindMark({ kind, size = 40 }: { kind: Kind; size?: number }) {
  return (
    <Box
      aria-hidden="true"
      sx={{ width: size, height: size, borderRadius: `${Math.round(size * 0.3)}px`, display: "grid", placeItems: "center", flexShrink: 0, bgcolor: kind === "race" ? TINT.orange : TINT.blue, color: kind === "race" ? "text.primary" : "primary.main" }}
    >
      <KindGlyph kind={kind} size={Math.round(size * 0.55)} />
    </Box>
  );
}
