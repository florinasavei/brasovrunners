import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import EventNoteIcon from "@mui/icons-material/EventNote";
import PersonIcon from "@mui/icons-material/Person";
import SportsIcon from "@mui/icons-material/Sports";
import WatchIcon from "@mui/icons-material/Watch";
import Box from "@mui/material/Box";

/** Who put a thing on its day: the plan's coach, a plan that has none now, the person, their watch, or their own «Curse». */
export type PutBy = "coach" | "plan" | "own" | "watch" | "race";

const GLYPH = { coach: SportsIcon, plan: EventNoteIcon, own: PersonIcon, watch: WatchIcon, race: EmojiEventsIcon } as const;

/** The glyph alone, where a day on the calendar has no room for the words. */
export function PutByGlyph({ by, size }: { by: PutBy; size: number }) {
  const Glyph = GLYPH[by];
  return <Glyph aria-hidden="true" sx={{ fontSize: size, flexShrink: 0 }} />;
}

/**
 * Said on every line of «Săptămâna mea» and on the day's card (§1190; the owner: «aici vreau să văd foarte clar ce e pus de antrenor și ce e pus de
 * mine»): the coach's is full, in the club's blue, and everything else a line around its words, so the two are told apart at a glance.
 */
export default function PutByMark({ by, children }: { by: PutBy; children: string }) {
  return (
    <Box component="span" data-by={by} sx={MARK_SX} data-testid="put-by">
      <PutByGlyph by={by} size={14} />
      <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis" }}>
        {children}
      </Box>
    </Box>
  );
}

const MARK_SX = {
  display: "inline-flex",
  alignItems: "center",
  gap: 0.5,
  maxWidth: "100%",
  boxSizing: "border-box",
  px: 0.875,
  border: 1,
  borderColor: "text.disabled",
  borderRadius: "11px",
  color: "text.primary",
  fontSize: "0.75rem",
  fontWeight: 600,
  lineHeight: "20px",
  whiteSpace: "nowrap",
  "&[data-by=coach], &[data-by=plan]": { bgcolor: "primary.main", borderColor: "primary.main", color: "primary.contrastText" },
} as const;
