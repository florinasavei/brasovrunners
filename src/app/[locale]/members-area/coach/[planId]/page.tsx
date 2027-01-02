import AddIcon from "@mui/icons-material/Add";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE, formatCalendarDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import { dayKey } from "@/modules/events/domain/calendar";
import { noticeDescribesOwnWorkoutsSeen } from "@/modules/legal-documents/repository";
import { whyAWordNow } from "@/modules/training/domain/attention";
import { addDays, toRepeat } from "@/modules/training/domain/week";
import { racesToChoose } from "@/modules/member-races/domain/races";
import { listOwnRaces, listShownRaces } from "@/modules/member-races/repository";
import { goalWords } from "@/modules/member-races/words";
import { listSeenByCoach } from "@/modules/member-workouts/repository";
import { seenOnDays } from "@/modules/member-workouts/seen";
import { picturesOf } from "@/modules/runner-profile/picture";
import { raceAtPlan, racesOfPlans } from "@/modules/training/plan-race";
import { askedPlanView, askedPlanWeek, type PlanAt, planHref } from "@/modules/training/plan-views";
import { coachOf, findPlan, listGroup, listWorkoutsOfPlan } from "@/modules/training/repository";
import CoachedOne from "@/modules/training/ui/CoachedOne";
import DayField from "@/modules/training/ui/DayField";
import DayLine from "@/modules/training/ui/DayLine";
import GroupWeek from "@/modules/training/ui/GroupWeek";
import { RaceOnDay } from "@/modules/training/ui/OnTheDay";
import OutcomeAlert from "@/modules/training/ui/OutcomeAlert";
import PlanAudience from "@/modules/training/ui/PlanAudience";
import PlanCalendar from "@/modules/training/ui/PlanCalendar";
import PlanForm from "@/modules/training/ui/PlanForm";
import PlanHead from "@/modules/training/ui/PlanHead";
import PlanSeenBy from "@/modules/training/ui/PlanSeenBy";
import PlanTree from "@/modules/training/ui/PlanTree";
import { weekTotalWords } from "@/modules/training/ui/PlanWeek";
import RunnersWord from "@/modules/training/ui/RunnersWord";
import WeekNav, { dayName } from "@/modules/training/ui/WeekNav";
import { WhenLine } from "@/modules/training/ui/When";
import { racesOnDays, type WholePlan, writtenOf } from "@/modules/training/ui/whole-plan";
import WorkoutCard from "@/modules/training/ui/WorkoutCard";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { FOLD_GLYPH_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import { isUuid } from "@/shared/ids";
import SubmitButton from "@/shared/ui/SubmitButton";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { DENSITY } from "@/theme/density";
import ZoneFrame, { frameParts, openCoachZone } from "../../zone";
import { copyPlanAction, deletePlanAction, deleteWorkoutAction, repeatWeekAction } from "../../training/actions";

type Props = { params: Promise<{ locale: string; planId: string }>; searchParams?: Promise<{ training?: string | string[]; week?: string | string[]; view?: string | string[]; who?: string | string[] }> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const SECTION_SX = { mb: { xs: DENSITY.sectionGap, sm: 3 } } as const;

/**
 * One of the coach's own plans (§1162): the whole of it on a calendar up to its race, under it the chosen week's seven days to fill and the
 * group on that week; or as a tree of weeks (§1190); then the plan's own boxes in folds. Chosen by name (`?who=`), or the only one in it, a person
 * is followed through all of it: what they did is on the calendar, what they wrote on each day, with the box to answer in (§1194). Another coach's is the same plan to read, and to copy
 * (§1179): nothing in it can be pressed but the copy, and its group stays its coach's.
 */
export default async function CoachPlanPage({ params, searchParams }: Props) {
  const { locale: rawLocale, planId } = await params;
  const opened = await openCoachZone(rawLocale);
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  if (!isUuid(planId)) notFound();
  const now = new Date();
  const db = getDb();
  const [t, tZone, parts, plan] = await Promise.all([getTranslations("Training"), getTranslations("Members"), frameParts(account, locale, now), findPlan(db, planId)]);
  if (!plan) notFound();
  const coach = coachOf(plan);
  // Another coach's: its group's words are read by nobody else. One left without a coach is there to be taken over, and says nothing of the
  // people in it: they agreed to somebody else (§1167). Nor does one's own while the notice in force does not describe the plans.
  const leads = plan.coachStaffUserId === account.id;
  const another = coach !== null && !leads ? coach : null;
  const [workouts, group] = await Promise.all([listWorkoutsOfPlan(db, plan.id), leads && parts.training ? listGroup(db, plan.id) : []]);
  const today = dayKey(now, CLUB_TIME_ZONE);
  // What they put in alone on the plan's days, of whoever ticked it (§1195): the gym counts when a week is written.
  const seen = group.length > 0 && (await noticeDescribesOwnWorkoutsSeen(db, now)) ? seenOnDays(await listSeenByCoach(db, account.id, { from: plan.startsOn, to: addDays(plan.startsOn, plan.weeks * 7 - 1) }), today, locale, t) : [];
  const [tRaces, shown, own, led] = await Promise.all([
    getTranslations("Races"),
    parts.races && !another ? listShownRaces(db, locale, today) : [],
    parts.races ? listOwnRaces(db, account.id, locale) : [],
    parts.races ? racesOfPlans(db, [plan], account.id, locale) : null,
  ]);
  // The next race each of them ticked to show to everybody in the zone (§1162) — a coach reads no other.
  const races = new Map<string, string>();
  for (const race of shown) {
    if (race.cancelled || races.has(race.personId) || !group.some(({ id }) => id === race.personId)) continue;
    races.set(race.personId, [race.name, formatCalendarDay(race.raceOn, { locale, position: "inline" }), goalWords(race, tRaces)].filter(Boolean).join(" · "));
  }
  const query = (await searchParams) ?? {};
  const week = askedPlanWeek(query.week, plan, today);
  const view = askedPlanView(query.view);
  // Somebody in the plan now, or nobody: `group` is read for its coach alone. One person's plan is that person's without being asked.
  const followed = group.length === 1 ? group[0] : (group.find(({ id }) => id === query.who) ?? null);
  const who = group.length > 1 ? followed?.id : undefined;
  const picture = followed ? (await picturesOf(db, [followed.id], now))?.get(followed.id) : undefined;
  const href = (at: PlanAt) => planHref("/members-area/coach/[planId]", plan.id, { who, ...at }, locale);
  const dayHref = (day: number) => href({ week: Math.floor(day / 7), anchor: `day-${day}` });
  const alone = seen.filter((one) => one.personId === followed?.id);
  const race = raceAtPlan(led?.get(plan.raceId), own, { readerId: account.id, today, locale });
  const onDays = racesOnDays([], race, { startsOn: plan.startsOn, workouts });
  const whole: WholePlan = { startsOn: plan.startsOn, weeks: plan.weeks, workouts, logs: followed?.logs ?? new Map(), races: onDays, race, seen: alone, followed: followed !== null, today, locale, t };
  const addHref = another ? undefined : (day: number) => getPathname({ locale, href: { pathname: "/members-area/coach/workout", query: { plan: plan.id, day: String(day) } } });
  const changeHref = another ? undefined : (workoutId: string) => getPathname({ locale, href: { pathname: "/members-area/coach/workout", query: { id: workoutId } } });
  const title = locale === "en" ? plan.titleEn : plan.titleRo;
  const description = locale === "en" ? plan.descriptionEn : plan.descriptionRo;
  const hidden = (
    <>
      <input type="hidden" name="uiLocale" value={locale} />
      <input type="hidden" name="planId" value={plan.id} />
    </>
  );
  return (
    <ZoneFrame t={tZone} locale={locale} account={account} active="coach" parts={parts}>
      <OutcomeAlert value={query.training} t={t} />
      <MuiLink href={getPathname({ locale, href: "/members-area/coach" })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
        {t("backToMine")}
      </MuiLink>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mb: 1.5 }}>
        <Typography variant="h2" sx={{ fontSize: "1.375rem", overflowWrap: "anywhere" }}>
          {title}
        </Typography>
        {another && <PlanSeenBy published={plan.publishedAt !== null} t={t} />}
      </Box>
      {!another && <PlanAudience plan={plan} today={today} locale={locale} t={t} />}
      {another && (
        <Box sx={{ mb: 1.5 }} data-testid="coach-reading">
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t("ledBy", { coach: another.name })}
          </Typography>
          {description && (
            <Typography variant="body2" sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
              {description}
            </Typography>
          )}
        </Box>
      )}
      {group.length > 0 && (
        <CoachedOne
          group={group}
          followed={followed}
          picture={picture}
          why={followed && whyAWordNow(workouts.filter(({ kind }) => kind !== "rest").map((workout) => ({ day: addDays(plan.startsOn, workout.day ?? 0), log: followed.logs.get(workout.id) })), today)}
          race={followed ? races.get(followed.id) : undefined}
          hrefOf={(one) => href({ week, view, who: one })}
          t={t}
        />
      )}
      <PlanHead {...whole} written={writtenOf(plan, workouts)} view={view} viewHref={(one) => href({ week, view: one })} hrefOf={dayHref} />
      {view === "weeks" ? (
        <Box sx={SECTION_SX}>
          <PlanTree {...whole} week={week} changeHref={changeHref} addHref={addHref} />
        </Box>
      ) : (
        <>
          <PlanCalendar {...whole} label={title} week={week} hrefOf={dayHref} addHref={addHref} />
          <Box component="section" id="week" aria-label={t("week", { week: week + 1, weeks: plan.weeks })} sx={{ mt: 2, scrollMarginTop: 72 }}>
            <WeekNav startsOn={plan.startsOn} week={week} weeks={plan.weeks} locale={locale} t={t} hrefOf={(to) => href({ week: to, anchor: "week" })} />
            <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
              {weekTotalWords(workouts.filter((workout) => Math.floor((workout.day ?? -7) / 7) === week), whole.logs, locale, t)}
            </Typography>
            {!another && week + 1 < plan.weeks && toRepeat(workouts, week).length > 0 && (
              <Box component="form" action={repeatWeekAction} sx={{ display: "flex", mb: 1.5 }} data-testid="repeat-week">
                {hidden}
                <input type="hidden" name="week" value={week} />
                {who && <input type="hidden" name="who" value={who} />}
                <SubmitButton label={t("repeatWeek", { week: week + 2 })} pendingLabel={t("saving")} variant="outlined" size="medium">
                  <ContentCopyIcon />
                </SubmitButton>
              </Box>
            )}
          </Box>
          <Box sx={{ ...SECTION_SX, display: "grid", gap: 1.5 }}>
            {Array.from({ length: 7 }, (_, index) => week * 7 + index).map((day) => {
              const name = dayName(addDays(plan.startsOn, day), locale);
              return (
                <Box key={day} component="section" id={`day-${day}`} sx={{ borderTop: 1, borderColor: "divider", pt: 1, scrollMarginTop: 72 }} data-testid="coach-day">
                  <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                    <Typography variant="h3" sx={{ fontSize: "0.9375rem", fontWeight: 700 }}>
                      {name}
                    </Typography>
                    {!another && (
                      <ButtonLink href={{ pathname: "/members-area/coach/workout", query: { plan: plan.id, day: String(day) } }} size="small" aria-label={t("addOn", { day: name })} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
                        <AddIcon aria-hidden="true" sx={glyphSx("small")} />
                        {t("add")}
                      </ButtonLink>
                    )}
                  </Box>
                  <Box sx={{ display: "grid", gap: 1 }}>
                    {onDays
                      .filter(({ raceOn }) => raceOn === addDays(plan.startsOn, day))
                      .map((one) => (
                        <RaceOnDay key={one.id} race={one} locale={locale} t={t} />
                      ))}
                    {workouts
                      .filter((workout) => workout.day === day)
                      .map((workout) => (
                        <WorkoutCard key={workout.id} workout={workout} outcome={followed?.logs.get(workout.id)?.outcome} locale={locale} t={t}>
                          <WhenLine of={workout} locale={locale} t={t} />
                          {followed && workout.kind !== "rest" && (
                            <RunnersWord kind={workout.kind} log={followed.logs.get(workout.id)} past={addDays(plan.startsOn, day) < today} name={followed.name} readerId={account.id} back={{ planId: plan.id, week: String(week), who: followed.id }} locale={locale} t={t} />
                          )}
                          {!another && (
                            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                              <ButtonLink href={{ pathname: "/members-area/coach/workout", query: { id: workout.id } }} size="small" variant="outlined" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
                                <EditIcon aria-hidden="true" sx={glyphSx("small")} />
                                {t("change")}
                              </ButtonLink>
                              <Box component="form" action={deleteWorkoutAction}>
                                {hidden}
                                <input type="hidden" name="workoutId" value={workout.id} />
                                <input type="hidden" name="week" value={week} />
                                <SubmitButton label={t("remove")} pendingLabel={t("saving")} variant="text" color="error" size="medium">
                                  <DeleteIcon />
                                </SubmitButton>
                              </Box>
                            </Box>
                          )}
                        </WorkoutCard>
                      ))}
                    {alone
                      .filter((one) => one.day === addDays(plan.startsOn, day))
                      .map((one) => (
                        <DayLine key={one.id} kind={one.kind} title={one.title} by="own" put={t("by.ownOfRunner")} facts={one.facts} state={one.state} testId="coach-own" />
                      ))}
                  </Box>
                </Box>
              );
            })}
          </Box>
          {!followed && (
            <Box component="section" id="group" aria-labelledby="group-title" sx={{ ...SECTION_SX, scrollMarginTop: 16 }}>
              <Typography id="group-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>
                {t("group.title", { count: plan.members })}
              </Typography>
              {leads ? (
                <GroupWeek planId={plan.id} readerId={account.id} startsOn={plan.startsOn} week={week} workouts={workouts} group={group} seen={seen} races={races} today={today} whoHref={(one) => href({ week, who: one })} locale={locale} t={t} />
              ) : (
                <Typography variant="body2" data-testid={another ? "training-not-yours" : "training-no-coach"}>
                  {another ? t("group.notYours", { coach: another.name }) : t("group.noCoach")}
                </Typography>
              )}
            </Box>
          )}
        </>
      )}
      <Box sx={{ ...SECTION_SX, display: "grid", gap: 1 }}>
        {!another && (
          <Box component="details" sx={PUBLIC_FOLD_SX}>
            <Typography component="summary" sx={{ fontWeight: 600 }}>
              <EditIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
              {t("form.fold")}
            </Typography>
            <PlanForm plan={plan} startsOn={plan.startsOn} races={led && racesToChoose({ own, shown, today, chosen: plan.raceId })} race={led?.get(plan.raceId)} locale={locale} t={t} />
          </Box>
        )}
        <Box component="details" sx={PUBLIC_FOLD_SX}>
          <Typography component="summary" sx={{ fontWeight: 600 }}>
            <ContentCopyIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("copy.fold")}
          </Typography>
          <Box component="form" action={copyPlanAction} sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "flex-start", py: 1 }}>
            {hidden}
            <Box sx={{ flex: "1 1 220px", maxWidth: { sm: 340 } }}>
              <DayField name="startsOn" id="copy-starts" size="small" label={t("form.startsOn")} help={t("copy.help")} defaultValue={addDays(plan.startsOn, plan.weeks * 7)} locale={locale} />
            </Box>
            <SubmitButton label={t("copy.action")} pendingLabel={t("saving")} variant="outlined" size="medium">
              <ContentCopyIcon />
            </SubmitButton>
          </Box>
        </Box>
        {!another && (
          <Box component="details" sx={PUBLIC_FOLD_SX}>
            <Typography component="summary" sx={{ fontWeight: 600 }}>
              <DeleteIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
              {t("delete.fold")}
            </Typography>
            <Box component="form" action={deletePlanAction} sx={{ display: "grid", gap: 1, py: 1 }}>
              {hidden}
              <Typography variant="body2">{t(plan.members > 0 ? "delete.hasPeople" : "delete.help")}</Typography>
              {plan.members === 0 && (
                <Box>
                  <SubmitButton label={t("delete.action")} pendingLabel={t("saving")} variant="outlined" color="error" size="medium">
                    <DeleteIcon />
                  </SubmitButton>
                </Box>
              )}
            </Box>
          </Box>
        )}
      </Box>
    </ZoneFrame>
  );
}
