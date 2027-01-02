import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import { savePlanAction } from "@/app/[locale]/members-area/training/actions";
import { formatCalendarDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import type { RaceToChoose } from "@/modules/member-races/domain/races";
import ActionForm from "@/shared/forms/ActionForm";
import RecallField, { RecallHidden } from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import SubmitButton from "@/shared/ui/SubmitButton";
import { PLAN_WEEKS_MAX } from "../domain/week";
import { PLAN_DESCRIPTION_MAX, PLAN_TITLE_MAX } from "../fields";
import type { PlanRace } from "../plan-race";
import type { PlanCard } from "../repository";
import { distanceWords, type TrainingWords } from "../workout-words";
import DayField from "./DayField";
import EnglishFold from "./EnglishFold";

/**
 * A plan's own boxes (§1162): its name, who it is for, from when, how many weeks, and the race it leads to (§1199). English left empty is translated at the
 * save. `races` is what there is to choose from, null while the privacy notice in force describes no races; `race` the one chosen already, where this
 * coach may read it.
 */
export default async function PlanForm({ plan, startsOn, races, race, locale, t }: { plan: PlanCard | null; startsOn: string; races: { own: readonly RaceToChoose[]; common: readonly RaceToChoose[] } | null; race?: PlanRace; locale: Locale; t: TrainingWords }) {
  const messages = await refusalMessages({
    titleRo: t("form.titleRo"),
    titleEn: t("form.titleEn"),
    descriptionRo: t("form.descriptionRo"),
    descriptionEn: t("form.descriptionEn"),
    startsOn: t("form.startsOn"),
    weeks: t("form.weeks"),
    raceId: t("form.race"),
  });
  const named = (one: RaceToChoose) => [one.name, formatCalendarDay(one.raceOn, { locale, year: true, position: "inline" }), ...(one.metres ? [distanceWords(one.metres, locale)] : [])].join(" · ");
  const options = (of: readonly RaceToChoose[]) =>
    of.map((one) => (
      <option key={one.id} value={one.id}>
        {named(one)}
      </option>
    ));
  const area = (lang: "ro" | "en") => ({ multiline: true, minRows: 3, fullWidth: true, slotProps: { htmlInput: { maxLength: PLAN_DESCRIPTION_MAX, lang } } });
  return (
    <ActionForm action={savePlanAction} messages={messages} scope="plan" data-testid="training-plan-form">
      <input type="hidden" name="uiLocale" value={locale} />
      <input type="hidden" name="planId" value={plan?.id ?? ""} />
      {plan && <RecallHidden name="expectedVersion" value={plan.version} />}
      <Box sx={{ display: "grid", gap: 2, py: 1 }}>
        <RecallField name="titleRo" label={t("form.titleRo")} required fullWidth defaultValue={plan?.titleRo ?? ""} slotProps={{ htmlInput: { maxLength: PLAN_TITLE_MAX, lang: "ro" } }} />
        <RecallField name="descriptionRo" label={t("form.descriptionRo")} defaultValue={plan?.descriptionRo ?? ""} {...area("ro")} />
        <EnglishFold title={plan?.titleEn} t={t}>
          <RecallField name="titleEn" label={t("form.titleEn")} helperText={t("form.englishHelp")} fullWidth defaultValue={plan?.titleEn ?? ""} slotProps={{ htmlInput: { maxLength: PLAN_TITLE_MAX, lang: "en" } }} />
          <RecallField name="descriptionEn" label={t("form.descriptionEn")} defaultValue={plan?.descriptionEn ?? ""} {...area("en")} />
        </EnglishFold>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
          <Box sx={{ flex: "1 1 200px", maxWidth: { sm: 280 } }}>
            <DayField name="startsOn" label={t("form.startsOn")} help={t("form.startsOnHelp")} defaultValue={plan?.startsOn ?? startsOn} locale={locale} />
          </Box>
          <RecallField type="number" name="weeks" label={t("form.weeks")} required defaultValue={plan?.weeks ?? 8} slotProps={{ htmlInput: { min: 1, max: PLAN_WEEKS_MAX, inputMode: "numeric" } }} sx={{ width: 140 }} />
        </Box>
        {races && (
          <RecallField select name="raceId" label={t("form.race")} helperText={t("form.raceHelp")} defaultValue={plan?.raceId ?? ""} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ maxWidth: 480 }}>
            <option value="">{t("form.raceNone")}</option>
            {/* Run already, off, or no longer shown to this coach: it stays until they choose another. */}
            {plan?.raceId && ![...races.own, ...races.common].some(({ id }) => id === plan.raceId) && <option value={plan.raceId}>{race ? named(race) : t("form.raceKept")}</option>}
            {races.own.length > 0 && <optgroup label={t("form.raceOwn")}>{options(races.own)}</optgroup>}
            {races.common.length > 0 && <optgroup label={t("form.raceCommon")}>{options(races.common)}</optgroup>}
          </RecallField>
        )}
        <Box>
          <SubmitButton label={t(plan ? "form.save" : "form.create")} pendingLabel={t("saving")} size="medium">
            <SaveIcon />
          </SubmitButton>
        </Box>
      </Box>
    </ActionForm>
  );
}
