import ScheduleIcon from "@mui/icons-material/Schedule";
import Box from "@mui/material/Box";
import type { ReactNode } from "react";
import { type TrainingWords, whenWords } from "../workout-words";
import FactLine from "./FactLine";

/** When a row was written and when it last changed, as every table of the zone keeps them. */
export type Written = { createdAt: Date; updatedAt: Date };

/**
 * When a workout, a race or a whole plan last changed (§1199; the owner, 2027-01-02: «timestamps … to know when something had been updated»); of
 * one nobody changed since, when it was put there.
 */
export function WhenLine({ of: { createdAt, updatedAt }, locale, t }: { of: Written; locale: string; t: TrainingWords }) {
  const changed = updatedAt > createdAt;
  return (
    <FactLine glyph={ScheduleIcon} quiet testId="when-changed">
      {t(changed ? "when.changed" : "when.put", { when: whenWords(changed ? updatedAt : createdAt, locale) })}
    </FactLine>
  );
}

/** A small line under another, for when it was said or came. */
export function UnderLine({ children }: { children: ReactNode }) {
  return (
    <Box component="small" sx={{ display: "block", fontSize: "0.75rem", fontWeight: 400, lineHeight: 1.5, color: "text.secondary" }} data-testid="said-at">
      {children}
    </Box>
  );
}

/** When somebody wrote the line it stands under. */
export const SaidAt = ({ at, locale }: { at: Date; locale: string }) => <UnderLine>{whenWords(at, locale, { apart: true })}</UnderLine>;
