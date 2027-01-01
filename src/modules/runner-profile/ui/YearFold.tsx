import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";

/** One year of races, folded (§1176): the year, what its races came to, and under them the races — on a runner's own page and at «Curse alergate» (§1193). */
export default function YearFold({ year, line, open, large = false, children, "data-testid": testId }: { year: string; line: string; open: boolean; /** A page's own portfolio, where the years are its headings. */ large?: boolean; children: ReactNode; "data-testid": string }) {
  return (
    <Box component="details" open={open} sx={{ ...DISCLOSURE_SX, "&:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } }} data-testid={testId}>
      <Box component="summary">
        <CalendarMonthIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        <Box sx={{ minWidth: 0 }}>
          <Typography id={`year-${year}`} component="h3" sx={{ fontSize: large ? "1.375rem" : "1.0625rem", fontWeight: 700, lineHeight: 1.3 }}>
            {year}
          </Typography>
          <Typography component="p" {...(large ? {} : { variant: "body2", color: "text.secondary" })} sx={{ overflowWrap: "anywhere" }} data-testid={`${testId}-sum`}>
            {line}
          </Typography>
        </Box>
      </Box>
      {children}
    </Box>
  );
}
