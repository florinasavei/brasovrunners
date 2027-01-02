import GroupsIcon from "@mui/icons-material/Groups";
import LockIcon from "@mui/icons-material/Lock";
import PublicIcon from "@mui/icons-material/Public";
import SportsIcon from "@mui/icons-material/Sports";
import TuneIcon from "@mui/icons-material/Tune";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import Typography from "@mui/material/Typography";
import type { ComponentType, ReactNode } from "react";
import { TINT } from "@/modules/training/ui/KindMark";
import { softCard } from "@/theme/surfaces";

/** Who sees a thing: anybody with the link, the members, its owner alone, they and their plan's coach, or as they chose at each one. */
export type Seen = "anyone" | "members" | "you" | "coach" | "each";

const GLYPH = { anyone: PublicIcon, members: GroupsIcon, you: LockIcon, coach: SportsIcon, each: TuneIcon } as const;

/**
 * One line of «Cine ce vede» (§1191; the owner: «vreau să aleg cine vede alergările, profilul, și chestiile mele»): the thing, who sees it now
 * — a glyph and the words —, a sentence, and under it the choice where there is one.
 */
export default function SeenRow({ id, glyph: Glyph, title, seen, who, children, testId }: { /** Where a link from elsewhere leads. */ id?: string; glyph: ComponentType<SvgIconProps>; title: string; seen: Seen; who: string; children: ReactNode; testId: string }) {
  const Who = GLYPH[seen];
  return (
    <Card component="li" id={id} variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 }, display: "flex", alignItems: "flex-start", gap: 1.5 }} data-testid={testId}>
      <Box aria-hidden="true" sx={{ width: 40, height: 40, borderRadius: "12px", display: "grid", placeItems: "center", flexShrink: 0, bgcolor: TINT.blue, color: "primary.main" }}>
        <Glyph sx={{ fontSize: 22 }} />
      </Box>
      <Box sx={{ minWidth: 0, flexGrow: 1, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 0.5 }}>
        <Typography variant="h3" sx={{ fontSize: "1rem", fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>
          {title}
        </Typography>
        <Typography variant="body2" sx={{ display: "flex", alignItems: "center", gap: 0.75, fontWeight: 600 }} data-testid="seen-by">
          <Who aria-hidden="true" sx={{ fontSize: 18, flexShrink: 0, color: "primary.main" }} />
          {who}
        </Typography>
        {children}
      </Box>
    </Card>
  );
}
