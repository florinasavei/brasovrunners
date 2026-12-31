import Box from "@mui/material/Box";
import Link from "next/link";
import type { ReactNode } from "react";

/** A press with a glyph alone, a finger's width: its words are its name (§1181). A plain link, so it works with no script. */
export default function RoundLink({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <Box component="span" sx={ROUND_SX}>
      <Link href={href} prefetch={false} aria-label={label} title={label}>
        {children}
      </Link>
    </Box>
  );
}

const ROUND_SX = {
  flexShrink: 0,
  "& > a": { display: "grid", placeItems: "center", width: 44, height: 44, borderRadius: "50%", color: "primary.main", WebkitTapHighlightColor: "transparent" },
  "& > a:hover": { bgcolor: "action.hover" },
  "& > a:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
} as const;
