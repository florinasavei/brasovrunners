import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import { savePlanAction } from "@/app/[locale]/members-area/training/actions";
import type { Locale } from "@/i18n/routing";
import ActionForm from "@/shared/forms/ActionForm";
import RecallField, { RecallHidden } from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import SubmitButton from "@/shared/ui/SubmitButton";
import { PLAN_WEEKS_MAX } from "../domain/week";
import { PLAN_DESCRIPTION_MAX, PLAN_TITLE_MAX } from "../fields";
import type { PlanCard } from "../repository";
import type { TrainingWords } from "../workout-words";
import DayField from "./DayField";

const PAIR_SX = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 } as const;

/** A plan's own boxes (§1162): its name, who it is for, from when, how many weeks. English left empty is translated at the save. */
export default async function PlanForm({ plan, startsOn, locale, t }: { plan: PlanCard | null; startsOn: string; locale: Locale; t: TrainingWords }) {
  const messages = await refusalMessages({
    titleRo: t("form.titleRo"),
    titleEn: t("form.titleEn"),
    descriptionRo: t("form.descriptionRo"),
    descriptionEn: t("form.descriptionEn"),
    startsOn: t("form.startsOn"),
    weeks: t("form.weeks"),
  });
  const area = (lang: "ro" | "en") => ({ multiline: true, minRows: 3, fullWidth: true, slotProps: { htmlInput: { maxLength: PLAN_DESCRIPTION_MAX, lang } } });
  return (
    <ActionForm action={savePlanAction} messages={messages} scope="plan" data-testid="training-plan-form">
      <input type="hidden" name="uiLocale" value={locale} />
      <input type="hidden" name="planId" value={plan?.id ?? ""} />
      {plan && <RecallHidden name="expectedVersion" value={plan.version} />}
      <Box sx={{ display: "grid", gap: 2, py: 1 }}>
        <Box sx={PAIR_SX}>
          <RecallField name="titleRo" label={t("form.titleRo")} required fullWidth defaultValue={plan?.titleRo ?? ""} slotProps={{ htmlInput: { maxLength: PLAN_TITLE_MAX, lang: "ro" } }} />
          <RecallField name="titleEn" label={t("form.titleEn")} helperText={t("form.englishHelp")} fullWidth defaultValue={plan?.titleEn ?? ""} slotProps={{ htmlInput: { maxLength: PLAN_TITLE_MAX, lang: "en" } }} />
        </Box>
        <Box sx={PAIR_SX}>
          <RecallField name="descriptionRo" label={t("form.descriptionRo")} defaultValue={plan?.descriptionRo ?? ""} {...area("ro")} />
          <RecallField name="descriptionEn" label={t("form.descriptionEn")} defaultValue={plan?.descriptionEn ?? ""} {...area("en")} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
          <Box sx={{ flex: "1 1 200px", maxWidth: { sm: 280 } }}>
            <DayField name="startsOn" label={t("form.startsOn")} help={t("form.startsOnHelp")} defaultValue={plan?.startsOn ?? startsOn} locale={locale} />
          </Box>
          <RecallField type="number" name="weeks" label={t("form.weeks")} required defaultValue={plan?.weeks ?? 8} slotProps={{ htmlInput: { min: 1, max: PLAN_WEEKS_MAX, inputMode: "numeric" } }} sx={{ width: 140 }} />
        </Box>
        <Box>
          <SubmitButton label={t(plan ? "form.save" : "form.create")} pendingLabel={t("saving")} size="medium">
            <SaveIcon />
          </SubmitButton>
        </Box>
      </Box>
    </ActionForm>
  );
}
