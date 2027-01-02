import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import Initials from "@/shared/ui/Initials";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import type { ProfileWords } from "../words";
import OwnCircle from "./OwnCircle";

/**
 * Whose page it is, and nothing more (§1178, amended §1180): what the races come to stands at the year they were run in (the owner, 2026-12-31: «e
 * pe an sau pe ce e?»). Their own picture, where they put one (§1196); `change`, for its owner alone, is the word of the way to change it.
 */
export default function ProfileHead({ name, picture, change, locale, t }: { name: string; picture: string | null; change: string | null; locale: Locale; t: ProfileWords }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2 }} data-testid="profile-head">
      {change === null ? <Initials of={name} picture={picture} size="large" /> : <OwnCircle name={name} picture={picture} size="large" label={change} locale={locale} />}
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="h1" sx={{ fontSize: { xs: "1.75rem", sm: "2.125rem" }, lineHeight: 1.2, overflowWrap: "anywhere" }}>
          {name}
        </Typography>
        <Typography color="text.secondary">{t("runsWith", { short: CLUB_SHORT_NAME })}</Typography>
      </Box>
    </Box>
  );
}
