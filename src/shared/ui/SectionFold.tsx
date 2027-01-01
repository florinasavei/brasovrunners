import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import Typography from "@mui/material/Typography";
import type { ComponentType, ReactNode } from "react";
import { softCard } from "@/theme/surfaces";
import { BARE_SUMMARY_SX, FOLD_CARET_SX } from "./disclosure";

/**
 * A part of a page that opens on a press (§1193; the owner, 2027-01-01, of the members' «Curse»: «vreau mai multe secțiuni colapsabile»): its
 * picture, its name, how many it holds, and one line saying what is inside — so a page of them closed is read at a glance. A `<details>`,
 * which needs no script; the whole head is the press.
 */
export default function SectionFold({ id, glyph: Glyph, title, count, line, open = false, children, "data-testid": testId }: { id: string; glyph: ComponentType<SvgIconProps>; title: string; count?: number; line?: string; open?: boolean; children: ReactNode; "data-testid"?: string }) {
  return (
    <Card component="details" id={id} open={open || undefined} variant="outlined" sx={{ ...softCard, scrollMarginTop: "8px", "& > summary": HEAD_SX }} data-testid={testId}>
      <summary>
        <Box aria-hidden="true" component="span" sx={{ width: 40, height: 40, borderRadius: "12px", display: "grid", placeItems: "center", flexShrink: 0, bgcolor: "action.hover", color: "primary.main" }}>
          <Glyph sx={{ fontSize: 22 }} />
        </Box>
        <Box component="span" sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography component="h2" sx={{ fontSize: "1.0625rem", fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>
            {title}
            {count !== undefined && (
              <Box component="span" sx={{ ml: 1, fontWeight: 400, color: "text.secondary" }}>
                {count}
              </Box>
            )}
          </Typography>
          {line && (
            <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block", lineHeight: 1.35, overflowWrap: "anywhere" }}>
              {line}
            </Typography>
          )}
        </Box>
        <ExpandMoreIcon aria-hidden="true" sx={FOLD_CARET_SX} />
      </summary>
      <Box sx={{ px: { xs: 1.5, sm: 2 }, pb: { xs: 1.5, sm: 2 } }}>{children}</Box>
    </Card>
  );
}

const HEAD_SX = { ...BARE_SUMMARY_SX, display: "flex", alignItems: "center", gap: 1.5, minHeight: 64, px: { xs: 1.5, sm: 2 }, py: 1.25, "&:hover": { bgcolor: "action.hover" } } as const;
