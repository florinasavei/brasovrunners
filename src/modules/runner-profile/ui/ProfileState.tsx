import GroupsIcon from "@mui/icons-material/Groups";
import LockIcon from "@mui/icons-material/Lock";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PublicIcon from "@mui/icons-material/Public";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { MemberProfile } from "@/db/schema/member-profiles";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import CopyCodeButton from "@/modules/content/member-codes/ui/CopyCodeButton";
import { env } from "@/shared/config/env";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import type { ProfileWords } from "../words";
import ProfileAudienceForm from "./ProfileAudience";

const GLYPH = { anyone: PublicIcon, members: GroupsIcon, nobody: LockIcon } as const;

/**
 * What a page's owner is told of it (§1176), on the page itself and on «Curse»: who sees it now, the link to send while somebody may
 * open it, and the choice in its fold. `onPage` is the page itself, which needs no button to itself; on «Curse» the fold it stands in says who sees it.
 */
export default function ProfileState({ profile, onPage = false, locale, t }: { profile: MemberProfile; onPage?: boolean; locale: Locale; t: ProfileWords }) {
  const Glyph = GLYPH[profile.shownTo];
  const href = { pathname: "/runners/[address]", params: { address: profile.address } } as const;
  const url = `${env.APP_BASE_URL}${getPathname({ locale, href })}`;
  const sent = profile.shownTo !== "nobody" && profile.stoppedAt === null;
  return (
    <Box sx={{ display: "grid", gap: 1 }} data-testid="profile-state">
      {profile.stoppedReason !== null ? (
        <Alert severity="warning">{t("stopped", { reason: profile.stoppedReason })}</Alert>
      ) : (
        onPage && (
          <Typography sx={{ display: "flex", alignItems: "center", gap: 1, fontWeight: 600 }}>
            <Glyph aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t(`now.${profile.shownTo}`, { short: CLUB_SHORT_NAME })}
          </Typography>
        )
      )}
      {sent && (
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
          <TextField id="profile-link" size="small" label={t("link")} defaultValue={url} slotProps={{ htmlInput: { readOnly: true } }} sx={{ flex: "1 1 240px", maxWidth: 520 }} />
          <CopyCodeButton code={url} label={t("copy")} copiedLabel={t("copied")} selectId="profile-link" />
        </Box>
      )}
      {!onPage && (
        <Box>
          <ButtonLink href={href} variant="outlined" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
            <OpenInNewIcon aria-hidden="true" sx={glyphSx("medium")} />
            {t("open")}
          </ButtonLink>
        </Box>
      )}
      <Box component="details" sx={DISCLOSURE_SX}>
        <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
          <VisibilityIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
          {t("change")}
        </Typography>
        <ProfileAudienceForm now={profile.shownTo} locale={locale} t={t} />
      </Box>
    </Box>
  );
}
