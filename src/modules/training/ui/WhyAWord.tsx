import GlyphChip from "@/modules/events/ui/GlyphChip";
import type { WordReason } from "../domain/attention";
import type { TrainingWords } from "../workout-words";

/** Why one of the coach's people is worth a word (§1194), said as it is — «Ți-a scris», «A sărit unul» — where a bare «O vorbă?» left the coach to look for it. */
export default function WhyAWord({ why, t }: { why: WordReason | null; t: TrainingWords }) {
  return why && <GlyphChip glyph={`word:${why}`} color={why === "silent" ? "default" : "warning"} label={t(`coached.why.${why}`)} tooltip={t(`coached.whyTip.${why}`)} testId="training-attention" />;
}
