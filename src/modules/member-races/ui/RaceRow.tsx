import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import Box from "@mui/material/Box";
import type { ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import { BARE_SUMMARY_SX, FOLD_CARET_SX } from "@/shared/ui/disclosure";
import DayTile, { type TileLook } from "./DayTile";

/**
 * A race as one line that opens (§1193; the owner, 2027-01-01: «nu înțeleg nimic din pagina asta»): its day, its name, `said` of it under the
 * name and, `beside`, the one figure it is looked up for. All the rest, and every press, is inside. `at` is where a day of the month leads.
 */
export default function RaceRow({ at, day, look, under, heading: Name, name, said, beside, locale, children, "data-testid": testId }: { at: string; day: string; look: TileLook; under: "month" | "weekday"; heading: "h3" | "h4"; name: string; said: ReactNode; beside?: ReactNode; locale: Locale; children: ReactNode; "data-testid": string }) {
  return (
    <Box component="li" sx={ROW_SX} data-testid={testId}>
      <details id={at}>
        <summary>
          <DayTile day={day} look={look} under={under} locale={locale} />
          <span data-what="">
            <Name>{name}</Name>
            <small>{said}</small>
          </span>
          {beside && <span data-beside="">{beside}</span>}
          <ExpandMoreIcon aria-hidden="true" sx={{ ...FOLD_CARET_SX, fontSize: 20 }} />
        </summary>
        <div>{children}</div>
      </details>
    </Box>
  );
}

/** Rows one under another, a hairline between them. */
export const ROWS_SX = { listStyle: "none", p: 0, m: 0, "& > li:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } } as const;

const ROW_SX = {
  "& > details": { scrollMarginTop: "8px" },
  "& > details > summary": { ...BARE_SUMMARY_SX, display: "flex", alignItems: "center", gap: 1.25, minHeight: 64, py: 1, borderRadius: "12px", "&:hover": { bgcolor: "action.hover" } },
  "& > details > div": { pb: 2, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1 },
  "& [data-what]": { flexGrow: 1, minWidth: 0 },
  "& h3, & h4": { m: 0, fontSize: "1rem", fontWeight: 600, lineHeight: 1.3, overflowWrap: "anywhere" },
  "& small": { display: "block", fontSize: "0.8125rem", lineHeight: 1.4, color: "text.secondary", overflowWrap: "anywhere" },
  "& [data-beside]": { flexShrink: 0, textAlign: "right", fontVariantNumeric: "tabular-nums" },
} as const;
