import Box from "@mui/material/Box";
import TableCell from "@mui/material/TableCell";
import { ACTION_ICONS } from "@/shared/ui/action-icons";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import type { SeoChange } from "../trend";
import { FIGURE_SX } from "./SeoFrame";

type Props = {
  change: SeoChange;
  /** The change in figures, «+12%» or «−3 locuri». */
  amount: (change: NonNullable<SeoChange>) => string;
  /** The verdict in words, for a screen reader: the arrow and its colour are the eye's. */
  word: (verdict: "better" | "worse" | "same") => string;
  "data-testid"?: string;
};

/**
 * A figure's arrow (§1124; the owner, 2026-12-22: «vreau și săgețile sus jos să văd dacă chiar s-a îmbunătățit ceva»): up
 * and green when it got better, down and red when worse, with the change beside it; a dash with nothing to compare with.
 */
export function SeoChangeCell({ change, amount, word, "data-testid": testId }: Props) {
  if (!change) return <TableCell sx={FIGURE_SX}>–</TableCell>;
  const verdict = change.better === null ? "same" : change.better ? "better" : "worse";
  const Arrow = change.better === null ? ACTION_ICONS.trendLevel : change.better ? ACTION_ICONS.trendBetter : ACTION_ICONS.trendWorse;
  return (
    <TableCell sx={FIGURE_SX} data-testid={testId} data-verdict={verdict}>
      {/* On a phone a change of a thousand percent goes under its arrow: beside it, its last letter was cut. */}
      <Box component="span" sx={{ display: "inline-flex", flexWrap: { xs: "wrap", sm: "nowrap" }, alignItems: "center", columnGap: 0.5 }}>
        <Arrow fontSize="small" aria-hidden sx={{ color: change.better === null ? "text.secondary" : change.better ? "success.main" : "error.main" }} />
        {amount(change)}
        <Box component="span" sx={SR_ONLY_SX}>
          {word(verdict)}
        </Box>
      </Box>
    </TableCell>
  );
}
