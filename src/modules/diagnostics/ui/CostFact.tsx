import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";

/** The grid the facts of a cost card stand in: two columns at 320 px, four from `md` — a table would scroll sideways on a phone (§18.5). */
export const COST_FACTS_SX = { display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" }, gap: 1.5 } as const;

/**
 * One labelled fact inside a cost card: two columns on a phone, four from `md` — the cost table's own
 * grid. `wide` takes the whole row on a phone, for the usage sentence that would otherwise wrap a
 * word to a line; a variable's long name breaks anywhere rather than pushing the page sideways.
 */
export default function CostFact({ label, wide = false, testId, children }: { label: string; wide?: boolean; testId?: string; children: ReactNode }) {
  return (
    <Box sx={wide ? { gridColumn: { xs: "1 / -1", md: "auto" } } : undefined} data-testid={testId}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={{ overflowWrap: "anywhere" }}>
        {children}
      </Typography>
    </Box>
  );
}
