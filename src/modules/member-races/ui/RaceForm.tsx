import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import { saveRaceAction } from "@/app/[locale]/members-area/races/actions";
import type { Locale } from "@/i18n/routing";
import RunTimeBoxes from "@/modules/member-workouts/ui/RunTimeBoxes";
import { STRAVA_LINK_MAX } from "@/modules/member-workouts/fields";
import { formatPace } from "@/modules/training/domain/workout";
import DayField from "@/modules/training/ui/DayField";
import KeptForm from "@/shared/forms/KeptForm";
import RecallField from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import CheckboxField from "@/shared/ui/CheckboxField";
import Panel from "@/shared/ui/Panel";
import SubmitButton from "@/shared/ui/SubmitButton";
import { ROAD_DISTANCE_NAMES } from "../domain/goal";
import { RACE_BEST_MAX, RACE_KIND_MAX, RACE_LINK_MAX, RACE_NAME_MAX, RACE_PLACE_MAX } from "../fields";
import type { RaceResult } from "../repository";
import type { RaceWords } from "../words";
import GoalBoxes from "./GoalBoxes";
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

/** What the notice in force must describe before it is asked (§1176): the climb, the kind and «Cum a fost», with the race's picture now, or none. */
export type RaceResultBoxes = { picture: { assetId: string; webUrl: string } | null };

const PAIR_SX = { display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "1fr 1fr" } } as const;
/** «Cursa»: whole rows on a phone, but for the two figures side by side; from a tablet up, six columns shared out. */
const FACTS_SX = { display: "grid", gap: 2, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(6, minmax(0, 1fr))" } } as const;
const wide = (columns: number) => ({ gridColumn: { xs: "1 / -1", sm: `span ${columns}` } }) as const;
const FIGURE = { gridColumn: { sm: "span 2" } } as const;

/**
 * A race's boxes (§1162), in named parts (§1180; the owner: «la cursă și km, și elevație, și pace dorit, și timp dorit… și secțiuni»): the
 * race, what its runner wants of it, how it went, who sees it. Before the race «Cum a fost» waits in a fold, after it «Ce vreau» does
 * (`ran`). No script is needed but for the picture: the browser asks for the shape of each box, the service decides, and a refusal gives
 * back what was typed. A race of the club's is the event's: no boxes for its name, day, place or length. Both ticks start empty (the
 * owner: «dacă vrea»).
 */
export default async function RaceForm({ start, raceId, eventId, metres, ran, result, locale, t }: { start: RaceStart | null; raceId?: string; eventId?: string | null; /** A club race's length, whose box is not asked. */ metres: number | null; ran: boolean; result: RaceResultBoxes | null; locale: Locale; t: RaceWords }) {
  const km = start?.metres ? new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false }).format(start.metres / 1000) : "";
  const words = await refusalMessages({
    name: t("form.name"),
    raceOn: t("form.day"),
    place: t("form.place"),
    km: t("form.km"),
    link: t("form.link"),
    goalTime: t("form.goalTime"),
    goalOver: t("form.goalOver"),
    goalPace: t("form.goalPace"),
    resultTime: t("form.resultTime"),
    elevation: t("form.elevation"),
    kind: t("form.kind"),
    pace: t("form.pace"),
    personalBest: t("form.personalBest"),
    stravaLink: t("form.stravaLink"),
    pictureAssetId: t("form.picture"),
  });
  const errors = { VALIDATION_ERROR: t("outcome.wrong"), CONFLICT: t("outcome.tooMany"), NOT_FOUND: t("outcome.gone"), FORBIDDEN: t("outcome.gone") };
  const goal = (
    <Panel key="goal" {...(ran ? { collapsible: true } : { variant: "section" as const })} level={3} glyph="timing" title={t("form.partGoal")} intro={t("form.partGoalHelp")} data-testid="race-wanted">
      <GoalBoxes
        seconds={start?.goalSeconds ?? null}
        metres={eventId ? metres : (start?.metres ?? null)}
        ofEvent={Boolean(eventId)}
        locale={locale}
        words={{
          time: t("form.goalTime"),
          hours: t("form.hours"),
          minutes: t("form.minutes"),
          seconds: t("form.seconds"),
          over: t("form.goalOver"),
          whole: t("form.goalWhole"),
          road: Object.fromEntries(ROAD_DISTANCE_NAMES.map((name) => [name, t(`road.${name}`)])) as Record<(typeof ROAD_DISTANCE_NAMES)[number], string>,
          pace: t("form.goalPace"),
          paceHelp: t("form.paceShape"),
          is: t.raw("form.goalIs") as string,
          needsKm: t("form.goalNeedsKm"),
        }}
      />
      <CheckboxField name="goalFinish" defaultChecked={start?.goalFinish ?? false}>
        {t("form.goalFinish")}
      </CheckboxField>
    </Panel>
  );
  const went = result && (
    <Panel key="went" {...(ran ? { variant: "section" as const } : { collapsible: true })} level={3} glyph="raceDay" title={t("form.result")} intro={t("form.resultHelp")} data-testid="race-result">
      <Box sx={{ display: "grid", gap: 2 }}>
        <RunTimeBoxes name="resultTime" legend={t("form.resultTime")} words={{ hours: t("form.hours"), minutes: t("form.minutes"), seconds: t("form.seconds") }} total={start?.resultSeconds} />
        <Box sx={PAIR_SX}>
          <RecallField name="pace" label={t("form.pace")} helperText={t("form.paceHelp")} defaultValue={start?.paceSeconds ? formatPace(start.paceSeconds) : ""} slotProps={{ htmlInput: { maxLength: 5, pattern: "[0-9]{1,2}[:.,][0-5][0-9]", title: t("form.paceShape") } }} />
          <RecallField name="personalBest" label={t("form.personalBest")} helperText={t("form.personalBestHelp")} defaultValue={start?.personalBest ?? ""} slotProps={{ htmlInput: { maxLength: RACE_BEST_MAX } }} />
          <RecallField name="stravaLink" label={t("form.stravaLink")} helperText={t("form.stravaLinkHelp")} defaultValue={start?.stravaLink ?? ""} slotProps={{ htmlInput: { inputMode: "url", maxLength: STRAVA_LINK_MAX } }} sx={{ gridColumn: { sm: "1 / -1" } }} />
        </Box>
        <RacePictureField
          picture={result.picture}
          words={{ label: t("form.picture"), choose: t("form.pictureChoose"), change: t("form.pictureChange"), takeOff: t("form.pictureRemove"), busy: t("form.pictureBusy"), kept: t("form.pictureKept"), failed: t("form.pictureFailed"), tooMany: t("form.pictureTooMany"), help: t("form.pictureHelp") }}
        />
      </Box>
    </Panel>
  );
  return (
    <KeptForm action={saveRaceAction} messages={{ errors, fields: words.fields, fieldsIntro: words.fieldsIntro, fieldError: words.fieldError, unsent: t("form.unsent") }} data-testid="race-form">
      <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 3, pt: 1 }}>
        <input type="hidden" name="uiLocale" value={locale} />
        {raceId && <input type="hidden" name="raceId" value={raceId} />}
        {eventId && <input type="hidden" name="eventId" value={eventId} />}
        <Panel variant="section" level={3} glyph="finishLine" title={t("form.partRace")} intro={t(eventId ? "form.clubRace" : "form.partRaceHelp")}>
          <Box sx={FACTS_SX}>
            {!eventId && (
              <>
                <RecallField name="name" label={t("form.name")} required defaultValue={start?.name ?? ""} slotProps={{ htmlInput: { maxLength: RACE_NAME_MAX } }} sx={wide(4)} />
                <Box sx={wide(2)}>
                  <DayField name="raceOn" label={t("form.day")} defaultValue={start?.raceOn ?? ""} locale={locale} />
                </Box>
                <RecallField name="km" label={t("form.km")} defaultValue={km} slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 7, pattern: "[0-9]{1,3}([.,][0-9]{1,3})?", title: t("form.kmHelp") } }} sx={FIGURE} />
              </>
            )}
            {result && <RecallField name="elevation" label={t("form.elevation")} defaultValue={start?.elevationMetres ?? ""} slotProps={{ htmlInput: { inputMode: "numeric", maxLength: 5, pattern: "[0-9]{1,5}" } }} sx={FIGURE} />}
            {!eventId && <RecallField name="place" label={t("form.place")} defaultValue={start?.place ?? ""} slotProps={{ htmlInput: { maxLength: RACE_PLACE_MAX } }} sx={wide(2)} />}
            {result && <RecallField name="kind" label={t("form.kind")} helperText={t("form.kindHelp")} defaultValue={start?.kind ?? ""} slotProps={{ htmlInput: { maxLength: RACE_KIND_MAX } }} sx={wide(eventId ? 4 : 3)} />}
            {!eventId && <RecallField type="url" name="link" label={t("form.link")} placeholder="https://" defaultValue={start?.link ?? ""} slotProps={{ htmlInput: { maxLength: RACE_LINK_MAX, pattern: "https://.+", title: t("form.linkHelp") } }} sx={wide(result ? 3 : 6)} />}
          </Box>
        </Panel>
        {ran ? [went, goal] : [goal, went]}
        <Panel variant="section" level={3} glyph="preview" title={t("form.partSeen")} intro={t(result ? "form.shownAnyHelp" : "form.shownHelp")}>
          <CheckboxField name="shown" defaultChecked={start?.shown ?? false}>
            {t(result ? "form.shownAny" : "form.shown")}
          </CheckboxField>
          <CheckboxField name="goalShown" defaultChecked={start?.goalShown ?? false}>
            {t("form.goalShown")}
          </CheckboxField>
        </Panel>
        <Box>
          <SubmitButton label={t("form.save")} pendingLabel={t("saving")} size="medium">
            <SaveIcon />
          </SubmitButton>
        </Box>
      </Box>
    </KeptForm>
  );
}
