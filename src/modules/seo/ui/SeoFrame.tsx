import Box from "@mui/material/Box";
import Table from "@mui/material/Table";
import type { ReactNode } from "react";
import TopScrollbar from "@/shared/ui/TopScrollbar";
import { frameIdFor } from "@/shared/ui/top-scrollbar";

/** A number column: right-aligned, never wrapped. */
export const FIGURE_SX = { whiteSpace: "nowrap", textAlign: "right" } as const;

/** A table that scrolls sideways on a phone rather than squeezing its columns into 320px, its scrollbar on top too (§977). */
export function SeoFrame({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return (
    <Box>
      <TopScrollbar frameId={frameIdFor(name)} />
      <Box id={frameIdFor(name)} sx={{ overflowX: "auto" }}>
        <Table size="small" aria-label={label}>
          {children}
        </Table>
      </Box>
    </Box>
  );
}
