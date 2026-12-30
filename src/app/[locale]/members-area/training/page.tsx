import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, unstable_rethrow } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { dayKey } from "@/modules/events/domain/calendar";
import { listOwnRaces } from "@/modules/member-races/repository";
import { isDatabaseAwayError } from "@/modules/resilience/domain/database-away";
import { planPhase, weekOfPlan } from "@/modules/training/domain/week";
import { activePlanIdsOf, coachOf, listOwnLogs, listPlansForMember, listWorkoutsOfPlan, type PlanCard } from "@/modules/training/repository";
import OutcomeAlert from "@/modules/training/ui/OutcomeAlert";
import PlanWeek, { weekTotalWords } from "@/modules/training/ui/PlanWeek";
import { formatCalendarDay } from "@/i18n/dates";
import { weekDates } from "@/modules/training/ui/WeekNav";
import type { TrainingWords } from "@/modules/training/workout-words";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { DENSITY } from "@/theme/density";
import ZoneFrame, { frameParts, openZone } from "../zone";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<{ training?: string | string[] }> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

async function plansOrAway(personId: string, locale: Locale, today: string) {
  try {
    const db = getDb();
    const [plans, mine, races] = await Promise.all([listPlansForMember(db, personId), activePlanIdsOf(db, personId), listOwnRaces(db, personId, locale)]);
    const own = await Promise.all(
      plans
        .filter((plan) => mine.has(plan.id))
        .map(async (plan) => {
          const [workouts, logs] = await Promise.all([listWorkoutsOfPlan(db, plan.id), listOwnLogs(db, plan.id, personId)]);
          return { plan, workouts, logs, week: weekOfPlan(plan.startsOn, plan.weeks, today) };
        }),
    );
    return { own, races: races.filter((race) => !race.cancelled), others: plans.filter((plan) => !mine.has(plan.id) && (plan.wrote || planPhase(plan.startsOn, plan.weeks, today) !== "ended")) };
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return "away" as const;
  }
}

/**
 * «Antrenamente» in the members' zone (§1162): the plans this member is in, each opened on the current week, then the ones
 * they can take — and the ones they left with words in them, ended or hidden since: only there can they delete them (§1167).
 * Drawn only while the privacy notice in force describes the plans (`parts.training`, BR-REQ-053-01).
 */
export default async function TrainingPage({ params, searchParams }: Props) {
  const opened = await openZone((await params).locale);
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  const now = new Date();
  const today = dayKey(now, CLUB_TIME_ZONE);
  const [t, tZone, parts, found] = await Promise.all([getTranslations("Training"), getTranslations("Members"), frameParts(account, locale, now), plansOrAway(account.id, locale, today)]);
  if (!parts.training) notFound();
  const said = (await searchParams)?.training;
  return (
    <ZoneFrame t={tZone} locale={locale} account={account} active="training" parts={parts}>
      <OutcomeAlert value={said} t={t} />
      {found === "away" ? (
        <Alert severity="info" sx={{ mb: 3 }}>
          {tZone("zoneAway")}
        </Alert>
      ) : (
        <>
          {found.own.map(({ plan, workouts, logs, week }) => (
            <Box key={plan.id} component="section" aria-labelledby={`plan-${plan.id}`} sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 } }} data-testid="training-own-plan">
              <Typography id={`plan-${plan.id}`} variant="h2" sx={{ fontSize: "1.25rem", mb: 0.5 }}>
                {locale === "en" ? plan.titleEn : plan.titleRo}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {[t("week", { week: week + 1, weeks: plan.weeks }), weekDates(plan.startsOn, week, locale), weekTotalWords(workouts.filter((workout) => Math.floor((workout.day ?? -7) / 7) === week), logs, locale, t)].filter(Boolean).join(" · ")}
              </Typography>
              <PlanWeek startsOn={plan.startsOn} week={week} workouts={workouts} logs={logs} races={parts.races ? found.races : []} member={{ planId: plan.id, coach: coachOf(plan) }} today={today} locale={locale} t={t} />
              <PlanLink plan={plan} label={t("wholePlan")} />
            </Box>
          ))}
          <Box component="section" aria-labelledby="training-others" sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 } }}>
            <Typography id="training-others" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>
              {t(found.own.length > 0 ? "others" : "title")}
            </Typography>
            {found.others.length === 0 ? (
              <Typography variant="body2" color="text.secondary" data-testid="training-empty">
                {t(found.own.length > 0 ? "othersEmpty" : "empty")}
              </Typography>
            ) : (
              <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" } }}>
                {found.others.map((plan) => (
                  <PlanChoice key={plan.id} plan={plan} locale={locale} t={t} today={today} />
                ))}
              </Box>
            )}
          </Box>
        </>
      )}
    </ZoneFrame>
  );
}

function PlanLink({ plan, label }: { plan: PlanCard; label: string }) {
  return (
    <ButtonLink href={{ pathname: "/members-area/training/[planId]", params: { planId: plan.id } }} variant="outlined" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, mt: 1.5 }}>
      <ArrowForwardIcon aria-hidden="true" sx={glyphSx("medium")} />
      {label}
    </ButtonLink>
  );
}

function PlanChoice({ plan, locale, t, today }: { plan: PlanCard; locale: Locale; t: TrainingWords; today: string }) {
  const description = locale === "en" ? plan.descriptionEn : plan.descriptionRo;
  return (
    <Card component="li" variant="outlined" sx={{ p: 2 }} data-testid="training-plan">
      <Typography variant="h3" sx={{ fontSize: "1.0625rem", fontWeight: 700 }}>
        <Box component="a" href={getPathname({ locale, href: { pathname: "/members-area/training/[planId]", params: { planId: plan.id } } })} sx={{ color: "inherit", textDecoration: "none", "&:hover": { textDecoration: "underline" } }}>
          {locale === "en" ? plan.titleEn : plan.titleRo}
        </Box>
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {planLine(plan, locale, t, today)}
      </Typography>
      {description && (
        <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: "pre-line", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {description}
        </Typography>
      )}
      <PlanLink plan={plan} label={t("seePlan")} />
    </Card>
  );
}

/** A plan already under way says which week it is in, not the day it began. */
function planLine(plan: PlanCard, locale: Locale, t: TrainingWords, today: string): string {
  const when =
    plan.startsOn <= today
      ? t("week", { week: weekOfPlan(plan.startsOn, plan.weeks, today) + 1, weeks: plan.weeks })
      : [t("weeksCount", { count: plan.weeks }), t("starts", { day: formatCalendarDay(plan.startsOn, { locale, position: "inline" }) })].join(" · ");
  return [...(plan.coachName ? [t("ledBy", { coach: plan.coachName })] : []), when].join(" · ");
}
