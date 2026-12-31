import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { saveRaceAction } from "@/app/[locale]/members-area/races/actions";
import type { Locale } from "@/i18n/routing";
import { formatRunTime, RUN_TIME_PATTERN } from "@/modules/member-workouts/domain/run-time";
import { STRAVA_LINK_MAX } from "@/modules/member-workouts/fields";
import { formatPace } from "@/modules/training/domain/workout";
import DayField from "@/modules/training/ui/DayField";
import KeptForm from "@/shared/forms/KeptForm";
import RecallField from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import CheckboxField from "@/shared/ui/CheckboxField";
import { DISCLOSURE_SX, FOLD_GLYPH_SX, REFUSAL_UNFOLDED_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { formatGoalTime } from "../domain/races";
import { RACE_BEST_MAX, RACE_KIND_MAX, RACE_LINK_MAX, RACE_NAME_MAX, RACE_PLACE_MAX } from "../fields";
import type { RaceResult } from "../repository";
import type { RaceWords } from "../words";
import RacePictureField from "./RacePictureField";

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
} & Partial<RaceResult>;

/** «Cum a fost» (§1176), asked only while the privacy notice in force describes it: the race's picture now, or none. Open on a race already run. */
export type RaceResultBoxes = { picture: { assetId: string; webUrl: string } | null; open: boolean };

const PAIR_SX = { display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "1fr 1fr" } } as const;

/**
 * A race's boxes (§1162), with no script needed but for the picture: the browser asks for the name, the day and the shape of a time, the
 * service decides, and a refusal gives back what was typed. A race of the club's shows no such boxes — its facts are the event's.
 * Both ticks start empty (the owner: «dacă vrea»).
 */
export default async function RaceForm({ start, raceId, eventId, result, locale, t }: { start: RaceStart | null; raceId?: string; eventId?: string | null; result: RaceResultBoxes | null; locale: Locale; t: RaceWords }) {
  const km = start?.metres ? new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false }).format(start.metres / 1000) : "";
  const words = await refusalMessages({
    name: t("form.name"),
    raceOn: t("form.day"),
    place: t("form.place"),
    km: t("form.km"),
    link: t("form.link"),
    goalTime: t("form.goalTime"),
    resultTime: t("form.resultTime"),
    elevation: t("form.elevation"),
    kind: t("form.kind"),
    pace: t("form.pace"),
    personalBest: t("form.personalBest"),
    stravaLink: t("form.stravaLink"),
    pictureAssetId: t("form.picture"),
  });
  const errors = { VALIDATION_ERROR: t("outcome.wrong"), CONFLICT: t("outcome.tooMany"), NOT_FOUND: t("outcome.gone"), FORBIDDEN: t("outcome.gone") };
  return (
    <KeptForm action={saveRaceAction} messages={{ errors, fields: words.fields, fieldsIntro: words.fieldsIntro, fieldError: words.fieldError, unsent: t("form.unsent") }} data-testid="race-form">
      <Box sx={{ display: "grid", gap: 2, pt: 1 }}>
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
            <RecallField name="name" label={t("form.name")} required defaultValue={start?.name ?? ""} slotProps={{ htmlInput: { maxLength: RACE_NAME_MAX } }} />
            <DayField name="raceOn" label={t("form.day")} defaultValue={start?.raceOn ?? ""} locale={locale} />
            <RecallField name="place" label={t("form.place")} defaultValue={start?.place ?? ""} slotProps={{ htmlInput: { maxLength: RACE_PLACE_MAX } }} />
            <RecallField name="km" label={t("form.km")} defaultValue={km} slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 7, pattern: "[0-9]{1,3}([.,][0-9]{1,3})?", title: t("form.kmHelp") } }} />
            <RecallField type="url" name="link" label={t("form.link")} placeholder="https://" defaultValue={start?.link ?? ""} slotProps={{ htmlInput: { maxLength: RACE_LINK_MAX, pattern: "https://.+", title: t("form.linkHelp") } }} sx={{ gridColumn: { sm: "1 / -1" } }} />
          </Box>
        )}
        {result && (
          <Box component="details" open={result.open || undefined} sx={{ ...DISCLOSURE_SX, ...REFUSAL_UNFOLDED_SX }} data-testid="race-result">
            <Typography component="summary" sx={{ fontWeight: 600 }}>
              <EmojiEventsIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
              {t("form.result")}
            </Typography>
            <Box sx={{ display: "grid", gap: 2, pt: 0.5 }}>
              <Typography variant="body2" color="text.secondary">
                {t("form.resultHelp")}
              </Typography>
              <Box sx={PAIR_SX}>
                <RecallField name="resultTime" label={t("form.resultTime")} helperText={t("form.resultTimeHelp")} defaultValue={start?.resultSeconds ? formatRunTime(start.resultSeconds) : ""} slotProps={{ htmlInput: { maxLength: 8, pattern: RUN_TIME_PATTERN, title: t("form.resultTimeHelp") } }} />
                <RecallField name="pace" label={t("form.pace")} helperText={t("form.paceHelp")} defaultValue={start?.paceSeconds ? formatPace(start.paceSeconds) : ""} slotProps={{ htmlInput: { maxLength: 5, pattern: "[0-9]{1,2}[:.,][0-5][0-9]", title: t("form.paceHelp") } }} />
                <RecallField name="kind" label={t("form.kind")} helperText={t("form.kindHelp")} defaultValue={start?.kind ?? ""} slotProps={{ htmlInput: { maxLength: RACE_KIND_MAX } }} />
                <RecallField name="elevation" label={t("form.elevation")} defaultValue={start?.elevationMetres ?? ""} slotProps={{ htmlInput: { inputMode: "numeric", maxLength: 5, pattern: "[0-9]{1,5}" } }} />
                <RecallField name="personalBest" label={t("form.personalBest")} helperText={t("form.personalBestHelp")} defaultValue={start?.personalBest ?? ""} slotProps={{ htmlInput: { maxLength: RACE_BEST_MAX } }} />
                <RecallField name="stravaLink" label={t("form.stravaLink")} helperText={t("form.stravaLinkHelp")} defaultValue={start?.stravaLink ?? ""} slotProps={{ htmlInput: { inputMode: "url", maxLength: STRAVA_LINK_MAX } }} />
              </Box>
              <RacePictureField
                picture={result.picture}
                words={{ label: t("form.picture"), choose: t("form.pictureChoose"), change: t("form.pictureChange"), takeOff: t("form.pictureRemove"), busy: t("form.pictureBusy"), kept: t("form.pictureKept"), failed: t("form.pictureFailed"), tooMany: t("form.pictureTooMany"), help: t("form.pictureHelp") }}
              />
            </Box>
          </Box>
        )}
        <Box>
          <RecallField
            name="goalTime"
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
            {t(result ? "form.shownAny" : "form.shown")}
          </CheckboxField>
          <CheckboxField name="goalShown" defaultChecked={start?.goalShown ?? false}>
            {t("form.goalShown")}
          </CheckboxField>
          <Typography variant="body2" color="text.secondary">
            {t(result ? "form.shownAnyHelp" : "form.shownHelp")}
          </Typography>
        </Box>
        <Box>
          <SubmitButton label={t("form.save")} pendingLabel={t("saving")} size="medium">
            <SaveIcon />
          </SubmitButton>
        </Box>
      </Box>
    </KeptForm>
  );
}
