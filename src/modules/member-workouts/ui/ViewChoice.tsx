import Box from "@mui/material/Box";
import type { Locale } from "@/i18n/routing";
import type { TrainingWords } from "@/modules/training/workout-words";
import ChipLink from "@/shared/ui/ChipLink";
import { dayHref, TRAINING_VIEWS, type TrainingView } from "../views";

/** «Lună», «Săptămână», «Zi» (§1178): the chosen day kept, each an address of its own, so it works with no script. */
export default function ViewChoice({ view, chosen, today, locale, t }: { view: TrainingView; chosen: string; today: string; locale: Locale; t: TrainingWords }) {
  return (
    <Box role="group" aria-label={t("views.label")} sx={{ display: "flex", flexWrap: "wrap", columnGap: 0.75 }} data-testid="training-views">
      {TRAINING_VIEWS.map((one) => (
        <ChipLink key={one} href={dayHref(chosen, today, locale, one)} label={t(`views.${one}`)} glyph={`view:${one}`} active={one === view} current={one === view ? "page" : undefined} keepScroll />
      ))}
    </Box>
  );
}
