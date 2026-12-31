import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { saveRaceAction } from "@/app/[locale]/members-area/races/actions";
import type { Locale } from "@/i18n/routing";
import DayField from "@/modules/training/ui/DayField";
import CheckboxField from "@/shared/ui/CheckboxField";
import SubmitButton from "@/shared/ui/SubmitButton";
import { formatGoalTime } from "../domain/races";
import { RACE_LINK_MAX, RACE_NAME_MAX, RACE_PLACE_MAX } from "../fields";
import type { RaceWords } from "../words";

/** What the boxes start with: the race being changed, one somebody else goes to, or nothing. */
export type RaceStart = {
  name: string;
  raceOn: string;
  place: string | null;
  metres: number | null;
  link: string | null;
  goalFinish?: boolean;
  goalSeconds?: number | null;
  shown?: boolean;
  goalShown?: boolean;
};

/**
 * A race's boxes (§1162), with no script needed: the browser asks for the name, the day and the shape of a time, the service
 * decides. A race of the club's shows no such boxes — its facts are the event's. Both ticks start empty (the owner: «dacă vrea»).
 */
export default function RaceForm({ start, raceId, eventId, locale, t }: { start: RaceStart | null; raceId?: string; eventId?: string | null; locale: Locale; t: RaceWords }) {
  const km = start?.metres ? new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false }).format(start.metres / 1000) : "";
  return (
    <Box component="form" action={saveRaceAction} sx={{ display: "grid", gap: 2, pt: 1 }} data-testid="race-form">
      <input type="hidden" name="uiLocale" value={locale} />
      {raceId && <input type="hidden" name="raceId" value={raceId} />}
      {eventId ? (
        <>
          <input type="hidden" name="eventId" value={eventId} />
          <Typography variant="body2" color="text.secondary">
            {t("form.clubRace")}
          </Typography>
        </>
      ) : (
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "2fr 1fr" } }}>
          <TextField name="name" id="race-name" label={t("form.name")} required defaultValue={start?.name ?? ""} slotProps={{ htmlInput: { maxLength: RACE_NAME_MAX } }} />
          <DayField name="raceOn" id="race-day" label={t("form.day")} defaultValue={start?.raceOn ?? ""} locale={locale} />
          <TextField name="place" id="race-place" label={t("form.place")} defaultValue={start?.place ?? ""} slotProps={{ htmlInput: { maxLength: RACE_PLACE_MAX } }} />
          <TextField name="km" id="race-km" label={t("form.km")} defaultValue={km} slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 7, pattern: "[0-9]{1,3}([.,][0-9]{1,3})?", title: t("form.kmHelp") } }} />
          <TextField type="url" name="link" id="race-link" label={t("form.link")} placeholder="https://" defaultValue={start?.link ?? ""} slotProps={{ htmlInput: { maxLength: RACE_LINK_MAX, pattern: "https://.+", title: t("form.linkHelp") } }} sx={{ gridColumn: { sm: "1 / -1" } }} />
        </Box>
      )}
      <Box>
        <TextField
          name="goalTime"
          id="race-goal"
          label={t("form.goalTime")}
          helperText={t("form.goalTimeHelp")}
          defaultValue={start?.goalSeconds ? formatGoalTime(start.goalSeconds) : ""}
          slotProps={{ htmlInput: { maxLength: 8, pattern: "[0-9]{1,2}:[0-5][0-9](:[0-5][0-9])?", title: t("form.goalTimeHelp") } }}
          sx={{ width: "100%", maxWidth: 340 }}
        />
        <CheckboxField name="goalFinish" defaultChecked={start?.goalFinish ?? false}>
          {t("form.goalFinish")}
        </CheckboxField>
      </Box>
      <Box>
        <CheckboxField name="shown" defaultChecked={start?.shown ?? false}>
          {t("form.shown")}
        </CheckboxField>
        <CheckboxField name="goalShown" defaultChecked={start?.goalShown ?? false}>
          {t("form.goalShown")}
        </CheckboxField>
        <Typography variant="body2" color="text.secondary">
          {t("form.shownHelp")}
        </Typography>
      </Box>
      <Box>
        <SubmitButton label={t("form.save")} pendingLabel={t("saving")} size="medium">
          <SaveIcon />
        </SubmitButton>
      </Box>
    </Box>
  );
}
