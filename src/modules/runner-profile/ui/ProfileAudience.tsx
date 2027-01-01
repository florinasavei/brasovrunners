import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { saveProfileAction } from "@/app/[locale]/runners/actions";
import type { Locale } from "@/i18n/routing";
import RadioField from "@/shared/ui/RadioField";
import SubmitButton from "@/shared/ui/SubmitButton";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import { PROFILE_AUDIENCES, type ProfileAudience } from "../service";
import type { ProfileWords } from "../words";

/**
 * Who sees a member's page, as its owner chooses it (§1176): three radios and a save, with no script. `now` is null before their first save,
 * which makes the page. A save opens the page, unless it was made on «Setări» (`onSettings`, §1191), where the next choice is.
 */
export default function ProfileAudienceForm({ now, onSettings = false, locale, t }: { now: ProfileAudience | null; onSettings?: boolean; locale: Locale; t: ProfileWords }) {
  return (
    <Box component="form" action={saveProfileAction} sx={{ display: "grid", gap: 1, maxWidth: 640 }} data-testid="profile-audience">
      <input type="hidden" name="uiLocale" value={locale} />
      {onSettings && <input type="hidden" name="from" value="settings" />}
      <Box role="radiogroup" aria-label={t("whoSees")}>
        {PROFILE_AUDIENCES.map((audience) => (
          <RadioField key={audience} name="shownTo" value={audience} defaultChecked={audience === (now ?? "nobody")}>
            {t(`audience.${audience}`, { short: CLUB_SHORT_NAME })}
          </RadioField>
        ))}
      </Box>
      <Typography variant="body2" color="text.secondary">
        {t("audienceHelp")}
      </Typography>
      <Box>
        <SubmitButton label={t(now === null ? "make" : "save")} pendingLabel={t("saving")} size="medium">
          <SaveIcon />
        </SubmitButton>
      </Box>
    </Box>
  );
}
