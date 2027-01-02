import EditIcon from "@mui/icons-material/Edit";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import FlagIcon from "@mui/icons-material/Flag";
import LockIcon from "@mui/icons-material/Lock";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { formatCalendarDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { RacePageLink } from "@/modules/runner-profile/ui/RaceLinks";
import type { ProfileWords } from "@/modules/runner-profile/words";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import { daysBetween } from "@/modules/training/domain/week";
import type { PlanToRace } from "@/modules/training/plan-race";
import PlansTo from "@/modules/training/ui/PlansTo";
import { WhenLine, type Written } from "@/modules/training/ui/When";
import { howFarOff, type TrainingWords } from "@/modules/training/workout-words";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { ownAnchor } from "../domain/common";
import type { OwnRace, RaceResult } from "../repository";
import { goalWords, kilometreWords, metreWords, paceOf, type RaceWords, resultClock } from "../words";
import RaceGoal, { wantedFacts } from "./RaceGoal";
import RaceRow from "./RaceRow";
import { GoalTick, RaceTick, type Readers, seenBy } from "./RaceSeen";

type Words = { t: RaceWords; tTraining: TrainingWords; tProfile: ProfileWords };

/**
 * One of their own races as a line (§1193): ahead, how far off it is and the time wanted under a flag; run, its time. Open, all that was written of
 * it, `before` — the last year they were at it —, the `plans` that lead to it and when it last changed (§1199), who sees it (§1188) and the way to change it. `ofYear`: its year stands over the list.
 */
export default function OwnRaceRow({ race, today, before, plans, ofYear = false, readers, locale, t, tTraining, tProfile }: { race: OwnRace & RaceResult & Written; today: string; before: string | null; plans: readonly PlanToRace[]; ofYear?: boolean; readers: Readers; locale: Locale } & Words) {
  const ahead = race.raceOn >= today;
  const time = ahead ? race.goalSeconds : race.resultSeconds;
  const pace = ahead ? time !== null && race.metres && (time * 1000) / race.metres : race.paceSeconds;
  const said = [ahead ? howFarOff(daysBetween(today, race.raceOn), tTraining) : !ofYear && race.raceOn.slice(0, 4), race.metres !== null && kilometreWords(race.metres, locale)].filter((one) => typeof one === "string");
  const seen = t(race.shown ? seenBy(readers, ahead) : "sees.you");
  const Seen = race.shown ? VisibilityIcon : LockIcon;
  const facts = ahead ? wantedFacts(race, locale, t) : [];
  const goal = goalWords(race, t);
  const about = [formatCalendarDay(race.raceOn, { locale, year: true }), race.place, race.kind, !ahead && race.elevationMetres !== null && t("elevation", { metres: metreWords(race.elevationMetres, locale) })].filter(Boolean).join(" · ");
  const Mark = ahead ? FlagIcon : race.personalBest ? EmojiEventsIcon : null;
  return (
    <RaceRow
      at={ownAnchor(race)}
      day={race.raceOn}
      look={ahead ? "mine" : "ran"}
      under="month"
      heading={ofYear ? "h4" : "h3"}
      name={race.name}
      said={
        <>
          {said.slice(0, -1).map((one) => `${one} · `)}
          {/* The last word and its glyph on one line: a glyph alone under the words says nothing. */}
          <Box component="span" sx={{ whiteSpace: "nowrap" }}>
            {said.at(-1)}{" "}
            <Box component="span" title={seen}>
              <Seen aria-hidden="true" sx={{ fontSize: 14, verticalAlign: "-2px" }} />
              <Box component="span" sx={SR_ONLY_SX}>
                {seen}
              </Box>
            </Box>
          </Box>
        </>
      }
      beside={
        time !== null && (
          <>
            <Box component="b" title={ahead ? t("fact.time") : (race.personalBest ?? undefined)} sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 0.5, color: ahead ? "text.primary" : "primary.main" }}>
              {Mark && <Mark aria-hidden="true" sx={{ fontSize: 16, color: "secondary.main" }} />}
              {resultClock(time)}
              {ahead && (
                <Box component="span" sx={SR_ONLY_SX}>
                  {` (${t("fact.time")})`}
                </Box>
              )}
            </Box>
            {pace ? <small>{paceOf(pace)}</small> : null}
          </>
        )
      }
      locale={locale}
      data-testid="own-race"
    >
      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }} data-testid="race-about">
        {about}
      </Typography>
      {facts.length > 0 && <RaceGoal race={race} facts={facts} locale={locale} t={t} />}
      {before && (
        <Typography variant="body2" data-testid="race-before">
          {before}
        </Typography>
      )}
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, "&:empty": { display: "none" } }}>
        {race.cancelled && <GlyphChip glyph="cancelled" color="error" label={t("cancelled")} />}
        {race.personalBest && <GlyphChip glyph="tier:medal" color="success" label={race.personalBest} />}
        {goal && (race.goalSeconds === null || !ahead) && <GlyphChip glyph="results" label={goal} />}
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2, "&:empty": { display: "none" } }}>
        <RacePageLink race={race} locale={locale} t={tProfile} />
        {race.stravaLink && <ViewOnStrava href={race.stravaLink} of={race.name} />}
        <PlansTo plans={plans} of={[race]} t={tTraining} />
      </Box>
      <WhoSees race={race} ahead={ahead} goal={goal !== null} readers={readers} locale={locale} t={t} />
      <WhenLine of={race} locale={locale} t={tTraining} />
      <Box>
        <ButtonLink href={{ pathname: "/members-area/races", query: { edit: race.id } }} variant="outlined" aria-label={t("changeNamed", { race: race.name })} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
          <EditIcon aria-hidden="true" sx={glyphSx("medium")} />
          {t("change")}
        </ButtonLink>
      </Box>
    </RaceRow>
  );
}

/** «Publică» on each of their own, and beside it, of one ahead, the tick of its goal (§1188). */
function WhoSees({ race, ahead, goal, readers, locale, t }: { race: OwnRace; ahead: boolean; goal: boolean; readers: Readers; locale: Locale; t: RaceWords }) {
  const of = <Box component="span" sx={SR_ONLY_SX}>{`: ${race.name}`}</Box>;
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", columnGap: 2 }} data-testid="race-seen">
      <RaceTick race={race} seen={{ ahead, readers }} locale={locale} t={t}>
        {t("tick.public")}
        {of}
      </RaceTick>
      {ahead && goal && race.shown && (
        <GoalTick race={race} locale={locale} t={t}>
          {t("tick.goal")}
          {of}
        </GoalTick>
      )}
    </Box>
  );
}
