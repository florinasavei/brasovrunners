import GlyphChip from "@/modules/events/ui/GlyphChip";
import type { TrainingWords } from "../workout-words";

/**
 * Who sees a plan, said beside its name (§1194; the owner, of «Doar cu linkul» under a clock: «ce înseamnă, e vizibilitate?»): the eye, the
 * whole sentence its coach's own choice says (`PlanAudience`), and what it comes to on hover and on a tap.
 */
export default function PlanSeenBy({ published, t }: { published: boolean; t: TrainingWords }) {
  const who = published ? "Members" : "Link";
  return <GlyphChip glyph="seenBy" label={t(`audience.now${who}`)} tooltip={t(`audience.tip${who}`)} testId="plan-seen-by" />;
}
