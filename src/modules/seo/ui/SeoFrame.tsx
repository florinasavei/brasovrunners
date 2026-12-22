import Box from "@mui/material/Box";
import Table from "@mui/material/Table";
import type { ReactNode } from "react";
import TopScrollbar from "@/shared/ui/TopScrollbar";
import { frameIdFor } from "@/shared/ui/top-scrollbar";

/** A number column: right-aligned, never wrapped. */
export const FIGURE_SX = { whiteSpace: "nowrap", textAlign: "right" } as const;

/** A row of chips: each is a thumb tall already, so on a phone its rows need no space between them. */
export const CHIPS_SX = { flexWrap: "wrap", columnGap: 1, rowGap: { xs: 0, sm: 1 } } as const;

/** A phone: the theme's own `down("sm")`. */
const PHONE = "@media (max-width:599.95px)";

/** Two or three columns fit a phone as the table they are: the cells closer together, the headings free to wrap. */
const CLOSE_SX = {
  [PHONE]: {
    "& th, & td": { px: 0.75 },
    "& thead th": { whiteSpace: "normal", lineHeight: 1.35, verticalAlign: "bottom" },
  },
};

/**
 * More columns than that do not fit one: there each row is a block, its name on a line of its own and its figures under it,
 * `columns` abreast, right under their headings; the last one is the change, a little wider for its arrow. With `labels`
 * every figure wears its column's own word instead (`data-label` on the cell), for a row whose figures take two lines; of
 * the headings only the links that sort stay.
 */
const stackedSx = (columns: number, labels: boolean) => ({
  [PHONE]: {
    "&, & thead, & tbody": { display: "block" },
    "& tr": {
      display: "grid",
      gridTemplateColumns: labels ? `repeat(${columns}, minmax(0, 1fr))` : `repeat(${columns - 1}, minmax(0, 1fr)) minmax(0, 1.35fr)`,
      columnGap: 1,
      rowGap: 0.5,
      py: 1,
      borderBottom: 1,
      borderColor: "divider",
    },
    "& tbody tr:last-of-type": { borderBottom: 0, pb: 0 },
    "& th, & td": { display: "block", p: 0, border: 0, textAlign: "left", minWidth: 0 },
    "& th, & th span, & td": { whiteSpace: "normal", lineHeight: 1.35 },
    "& thead th:first-of-type": labels ? { gridColumn: "1 / -1" } : { display: "none" },
    "& tbody td:first-of-type": { gridColumn: "1 / -1", fontWeight: 500 },
    ...(labels && {
      "& thead tr": { rowGap: 0 },
      "& thead:not(:has(a)), & thead th:not(:has(a))": { display: "none" },
      "& thead a": { minHeight: 44 },
      "& td[data-label]::before": { content: "attr(data-label)", display: "block", fontSize: "0.75rem", lineHeight: 1.35, color: "text.secondary" },
    }),
  },
});

/**
 * One of «SEO»'s tables, on both its halves. On a phone nothing in it is cut and nothing scrolls sideways (§1126; the owner,
 * 2026-12-22: "this SEO page looks terrible in mobile"): up to three columns stay a table, a wider one says how many of its
 * figures stand abreast (`phoneColumns`). Between a phone and a wide screen it scrolls sideways, its scrollbar on top too
 * (§977); `position: relative` keeps a cell's words for screen readers inside it, which otherwise widen the whole page.
 */
export function SeoFrame({ name, label, phoneColumns, phoneLabels = false, children }: { name: string; label: string; phoneColumns?: number; phoneLabels?: boolean; children: ReactNode }) {
  return (
    <Box>
      <TopScrollbar frameId={frameIdFor(name)} />
      <Box id={frameIdFor(name)} sx={{ position: "relative", overflowX: "auto" }}>
        <Table size="small" aria-label={label} sx={phoneColumns ? stackedSx(phoneColumns, phoneLabels) : CLOSE_SX}>
          {children}
        </Table>
      </Box>
    </Box>
  );
}
