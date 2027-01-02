import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { dayKey } from "@/modules/events/domain/calendar";
import { noticeDescribesOwnWorkoutsSeen } from "@/modules/legal-documents/repository";
import { racesToChoose } from "@/modules/member-races/domain/races";
import { listOwnRaces, listShownRaces } from "@/modules/member-races/repository";
import { listSeenByCoach } from "@/modules/member-workouts/repository";
import { seenOnDays } from "@/modules/member-workouts/seen";
import { picturesOf } from "@/modules/runner-profile/picture";
import { addDays, isDay, mondayOf } from "@/modules/training/domain/week";
import { workoutTotals } from "@/modules/training/domain/workout";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import { type PlanRace, racesOfPlans } from "@/modules/training/plan-race";
import { coachOf, listCoached, listLibrary, listPlansOfCoach, listPlansOfOtherCoaches, type PlanCard } from "@/modules/training/repository";
import CoachedWeek, { coachedDays } from "@/modules/training/ui/CoachedWeek";
import OutcomeAlert from "@/modules/training/ui/OutcomeAlert";
import PlanForm from "@/modules/training/ui/PlanForm";
import PlanRaceLine from "@/modules/training/ui/PlanRaceLine";
import PlanSeenBy from "@/modules/training/ui/PlanSeenBy";
import { totalWords, type TrainingWords } from "@/modules/training/workout-words";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { FOLD_GLYPH_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { DENSITY } from "@/theme/density";
import ZoneFrame, { frameParts, openCoachZone } from "../zone";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<{ training?: string | string[]; from?: string | string[] }> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const SECTION_SX = { mb: { xs: DENSITY.sectionGap, sm: 3 } } as const;
const LIST_SX = { listStyle: "none", p: 0, m: 0, mb: 1.5, display: "grid", gap: 1 } as const;

/** One plan's row: a coach's own to open and change, another's, under its coach's name, to read (§1179). */
function PlanRow({ plan, race, readerId, today, locale, t }: { plan: PlanCard; race: PlanRace | undefined; readerId: string; today: string; locale: Locale; t: TrainingWords }) {
  const coach = coachOf(plan);
  const another = coach !== null && coach.id !== readerId;
  const facts = [...(another ? [t("ledBy", { coach: coach.name })] : []), t("weeksCount", { count: plan.weeks }), t("group.count", { count: plan.members }), ...(coach === null ? [t("noCoach")] : [])];
  const Glyph = another ? VisibilityIcon : EditIcon;
  return (
    <Card component="li" variant="outlined" sx={{ p: 1.5, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }} data-testid={another ? "coach-other-plan" : "coach-plan"}>
      <Box sx={{ flex: "1 1 220px", minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{locale === "en" ? plan.titleEn : plan.titleRo}</Typography>
        <Typography variant="body2" color="text.secondary">
          {facts.join(" · ")}
        </Typography>
        <PlanRaceLine race={race} today={today} locale={locale} t={t} />
      </Box>
      <PlanSeenBy published={plan.publishedAt !== null} t={t} />
      <ButtonLink href={{ pathname: "/members-area/coach/[planId]", params: { planId: plan.id } }} variant="outlined" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
        <Glyph aria-hidden="true" sx={glyphSx("medium")} />
        {t(another ? "see" : "open")}
      </ButtonLink>
    </Card>
  );
}

/**
 * «Antrenor» (§1162), the coaches' own tab, drawn for nobody else (`openCoachZone`): first the people they coach and how each one's week goes
 * (§1194), then their plans, a new one, the other coaches' to read and copy (§1179), and the library every coach shares. It works before the privacy notice describes the plans, so the plans are ready on the day it does;
 * until then no member sees one and this page says so.
 */
export default async function CoachPage({ params, searchParams }: Props) {
  const opened = await openCoachZone((await params).locale);
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  const now = new Date();
  const db = getDb();
  const query = (await searchParams) ?? {};
  const today = dayKey(now, CLUB_TIME_ZONE);
  const monday = mondayOf(typeof query.from === "string" && isDay(query.from) ? query.from : today);
  const [t, tZone, parts, plans, others, library] = await Promise.all([getTranslations("Training"), getTranslations("Members"), frameParts(account, locale, now), listPlansOfCoach(db, account.id), listPlansOfOtherCoaches(db, account.id), listLibrary(db)]);
  const nextMonday = addDays(mondayOf(today), 7);
  // Nobody's name or words before the notice in force describes the plans (BR-REQ-053-01).
  const people = parts.training && plans.length > 0 ? await listCoached(db, account.id, coachedDays(monday)) : null;
  const seen = people && people.length > 0 && (await noticeDescribesOwnWorkoutsSeen(db, now)) ? seenOnDays(await listSeenByCoach(db, account.id, { from: monday, to: addDays(monday, 6) }), today, locale, t) : [];
  const pictures = people && (await picturesOf(db, people.map(({ id }) => id), now));
  const [own, shown, led] = parts.races ? await Promise.all([listOwnRaces(db, account.id, locale), listShownRaces(db, locale, today), racesOfPlans(db, [...plans, ...others], account.id, locale)]) : [[], [], null];
  return (
    <ZoneFrame t={tZone} locale={locale} account={account} active="coach" parts={parts}>
      <OutcomeAlert value={query.training} t={t} />
      {!parts.training && (
        <Alert severity="info" sx={{ mb: 2 }} data-testid="training-not-open">
          {t("notOpen")}
        </Alert>
      )}
      {people && <CoachedWeek people={people} pictures={pictures} seen={seen} monday={monday} today={today} readerId={account.id} locale={locale} t={t} />}
      <Box component="section" aria-labelledby="coach-plans" sx={SECTION_SX}>
        <Typography id="coach-plans" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>
          {t("myPlans")}
        </Typography>
        {plans.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t("myPlansEmpty")}
          </Typography>
        )}
        <Box component="ul" sx={LIST_SX}>
          {plans.map((plan) => (
            <PlanRow key={plan.id} plan={plan} race={led?.get(plan.raceId)} readerId={account.id} today={today} locale={locale} t={t} />
          ))}
        </Box>
        <Box component="details" open={plans.length === 0} sx={PUBLIC_FOLD_SX} data-testid="coach-new-plan">
          <Typography component="summary" sx={{ fontWeight: 600 }}>
            <AddIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("newPlan")}
          </Typography>
          <PlanForm plan={null} startsOn={nextMonday} races={led && racesToChoose({ own, shown, today, chosen: null })} locale={locale} t={t} />
        </Box>
      </Box>
      {others.length > 0 && (
        <Box component="section" aria-labelledby="coach-others" sx={SECTION_SX}>
          <Typography id="coach-others" variant="h2" sx={{ fontSize: "1.25rem", mb: 0.5 }}>
            {t("otherCoaches.title")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t("otherCoaches.help")}
          </Typography>
          <Box component="ul" sx={LIST_SX}>
            {others.map((plan) => (
              <PlanRow key={plan.id} plan={plan} race={led?.get(plan.raceId)} readerId={account.id} today={today} locale={locale} t={t} />
            ))}
          </Box>
        </Box>
      )}
      <Box component="section" aria-labelledby="coach-library" sx={SECTION_SX}>
        <Typography id="coach-library" variant="h2" sx={{ fontSize: "1.25rem", mb: 0.5 }}>
          {t("library.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t("library.help")}
        </Typography>
        <Box component="ul" sx={LIST_SX}>
          {library.map((workout) => (
            <Card key={workout.id} component="li" variant="outlined" sx={{ p: 1.5, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }} data-testid="library-workout">
              <Box sx={{ flex: "1 1 220px", minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{locale === "en" ? workout.titleEn : workout.titleRo}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {[t(`kind.${workout.kind}`), totalWords(workout, workoutTotals(readWorkoutSteps(workout.steps)), locale, t)].filter(Boolean).join(" · ")}
                </Typography>
              </Box>
              <ButtonLink href={{ pathname: "/members-area/coach/workout", query: { id: workout.id } }} variant="outlined" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
                <EditIcon aria-hidden="true" sx={glyphSx("medium")} />
                {t("open")}
              </ButtonLink>
            </Card>
          ))}
        </Box>
        <ButtonLink href="/members-area/coach/workout" variant="outlined" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
          <AddIcon aria-hidden="true" sx={glyphSx("medium")} />
          {t("library.add")}
        </ButtonLink>
      </Box>
    </ZoneFrame>
  );
}
