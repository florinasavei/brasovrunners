import SaveIcon from "@mui/icons-material/Save";
import SendIcon from "@mui/icons-material/Send";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { sendRequestAction } from "@/app/[locale]/members-area/join/actions";
import type { MembershipRequest } from "@/db/schema/membership-requests";
import type { Locale } from "@/i18n/routing";
import RadioField from "@/shared/ui/RadioField";
import SubmitButton from "@/shared/ui/SubmitButton";
import { REQUEST_ABOUT_MAX, REQUEST_NAME_MAX } from "../fields";

/** A level as a visitor reads it: its name alone — the description is the administrators' note (§817). */
export type TierOption = { id: string; name: string };

/** The request's boxes (§1165), with no script needed: a new request, or the waiting one changed. */
export default async function RequestForm({ locale, name, request, tiers }: { locale: Locale; name: string; request?: MembershipRequest; tiers: readonly TierOption[] }) {
  const t = await getTranslations("Membership");
  return (
    <Box component="form" action={sendRequestAction} sx={{ display: "grid", gap: 2, pt: 1 }} data-testid="membership-form">
      <input type="hidden" name="uiLocale" value={locale} />
      <TextField name="displayName" id="membership-name" label={t("name")} required defaultValue={request?.displayName ?? name} slotProps={{ htmlInput: { maxLength: REQUEST_NAME_MAX, autoComplete: "name" } }} />
      {tiers.length > 0 && (
        <Box component="fieldset" sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
          <Typography component="legend" variant="body2" color="text.secondary" sx={{ p: 0 }}>
            {t("tier")}
          </Typography>
          {[{ id: "", name: t("tierNone") }, ...tiers].map((tier) => (
            <RadioField key={tier.id} name="tierId" value={tier.id} defaultChecked={tier.id === (request?.memberTierId ?? "")}>
              {tier.name}
            </RadioField>
          ))}
        </Box>
      )}
      <TextField name="about" id="membership-about" label={t("about")} helperText={t("aboutHelp")} multiline minRows={3} defaultValue={request?.about ?? ""} slotProps={{ htmlInput: { maxLength: REQUEST_ABOUT_MAX } }} />
      <Box>
        <SubmitButton label={request ? t("save") : t("send")} pendingLabel={request ? t("saving") : t("sending")} size="medium">
          {request ? <SaveIcon /> : <SendIcon />}
        </SubmitButton>
      </Box>
    </Box>
  );
}
