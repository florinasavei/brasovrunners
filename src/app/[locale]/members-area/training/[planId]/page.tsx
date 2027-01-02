import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import LogoutIcon from "@mui/icons-material/Logout";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { dayKey } from "@/modules/events/domain/calendar";
import { noticeDescribesOwnWorkoutsSeen } from "@/modules/legal-documents/repository";
import { listOwnRaces } from "@/modules/member-races/repository";
import { raceAtPlan, racesOfPlans } from "@/modules/training/plan-race";
import { askedPlanView, askedPlanWeek, type PlanAt, planHref } from "@/modules/training/plan-views";
import { activePlansOf, coachOf, findPlan, listOwnLogs, listWorkoutsOfPlan } from "@/modules/training/repository";
import OutcomeAlert from "@/modules/training/ui/OutcomeAlert";
import OwnSeenTick from "@/modules/training/ui/OwnSeenTick";
import PlanCalendar from "@/modules/training/ui/PlanCalendar";
import PlanHead from "@/modules/training/ui/PlanHead";
import PlanSeenBy from "@/modules/training/ui/PlanSeenBy";
import PlanTree from "@/modules/training/ui/PlanTree";
import PlanWeek, { weekTotalWords } from "@/modules/training/ui/PlanWeek";
import WeekNav from "@/modules/training/ui/WeekNav";
import { racesOnDays, type WholePlan, writtenOf } from "@/modules/training/ui/whole-plan";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { signInBackOf } from "@/modules/staff-identity/domain/landing";
import { isUuid } from "@/shared/ids";
import CheckboxField from "@/shared/ui/CheckboxField";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { DENSITY } from "@/theme/density";
import { softCard } from "@/theme/surfaces";
import ZoneFrame, { frameParts, openZone } from "../../zone";
import { joinPlanAction, leavePlanAction } from "../actions";

type Props = { params: Promise<{ locale: string; planId: string }>; searchParams?: Promise<{ training?: string | string[]; week?: string | string[]; view?: string | string[] }> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * One plan (§1162), whole on a calendar up to its race with the chosen week under it, or as a tree of weeks (§1190): read by any member before they choose it, from their list or by its link alone (§1182) — its id is
 * one nobody guesses, so whoever asks for it was given it —, written in by whoever is in it. The door in
 * says what the coach reads, with the tick (`joinPlan`); the way out offers to delete what was written, and somebody out
 * already with words left in it still finds the press that deletes them (§1167).
 */
export default async function PlanPage({ params, searchParams }: Props) {
  const { locale: rawLocale, planId } = await params;
  const opened = await openZone(rawLocale, signInBackOf("plan", planId));
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  if (!isUuid(planId)) notFound();
  const now = new Date();
  const db = getDb();
  const [t, tZone, parts, plan, mine, logs, mayShowOwn] = await Promise.all([getTranslations("Training"), getTranslations("Members"), frameParts(account, locale, now), findPlan(db, planId), activePlansOf(db, account.id), listOwnLogs(db, planId, account.id), noticeDescribesOwnWorkoutsSeen(db, now)]);
  const joined = mine.has(planId);
  // Somebody may come in while somebody leads it — the coach the tick names.
  const open = plan !== undefined && plan.coachStaffUserId !== null;
  // One nobody leads stays readable by the people in it and by whoever wrote in it: their own words are on it.
  if (!parts.training || !plan || !(open || joined || logs.size > 0)) notFound();
  const byLink = plan.publishedAt === null;
  const [workouts, ownRaces, led] = await Promise.all([listWorkoutsOfPlan(db, plan.id), joined && parts.races ? listOwnRaces(db, account.id, locale) : [], parts.races ? racesOfPlans(db, [plan], account.id, locale) : null]);
  const today = dayKey(now, CLUB_TIME_ZONE);
  const race = raceAtPlan(led?.get(plan.raceId), ownRaces, { readerId: account.id, today, locale });
  const races = racesOnDays(
    ownRaces.filter((one) => !one.cancelled),
    race,
    { startsOn: plan.startsOn, workouts },
  );
  const query = (await searchParams) ?? {};
  const week = askedPlanWeek(query.week, plan, today);
  const view = askedPlanView(query.view);
  const href = (at: PlanAt) => planHref("/members-area/training/[planId]", plan.id, at, locale);
  const dayHref = (day: number) => href({ week: Math.floor(day / 7), anchor: `day-${day}` });
  const whole: WholePlan = { startsOn: plan.startsOn, weeks: plan.weeks, workouts, logs, races, race, followed: joined || logs.size > 0, today, locale, t };
  const title = locale === "en" ? plan.titleEn : plan.titleRo;
  const coachName = plan.coachName ?? t("coach");
  const description = locale === "en" ? plan.descriptionEn : plan.descriptionRo;
  const total = weekTotalWords(workouts.filter((workout) => Math.floor((workout.day ?? -7) / 7) === week), logs, locale, t);
  return (
    <ZoneFrame t={tZone} locale={locale} account={account} active="training" parts={parts}>
      <OutcomeAlert value={query.training} t={t} />
      <MuiLink href={getPathname({ locale, href: "/members-area/training" })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
        {t("backToPlans")}
      </MuiLink>
      <Typography variant="h2" sx={{ fontSize: "1.375rem" }}>
        {title}
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, rowGap: 0.5, mb: 1, "&:empty": { display: "none" } }}>
        {plan.coachName && (
          <Typography variant="body2" color="text.secondary">
            {t("ledBy", { coach: plan.coachName })}
          </Typography>
        )}
        {open && byLink && <PlanSeenBy published={false} t={t} />}
      </Box>
      {description && (
        <Typography variant="body1" sx={{ mb: 2, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
          {description}
        </Typography>
      )}
      {!joined && open && plan.coachStaffUserId !== null && (
        <Card variant="outlined" sx={{ p: 2, mb: 2 }}>
          <Box component="form" action={joinPlanAction} sx={{ display: "grid", gap: 1 }} data-testid="training-join">
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="planId" value={plan.id} />
            {/* Whom the tick below names. */}
            <input type="hidden" name="coachId" value={plan.coachStaffUserId} />
            <Typography variant="body2">{t("join.seen", { coach: coachName })}</Typography>
            {logs.size > 0 && (
              <Typography variant="body2" data-testid="training-join-already">
                {t("join.already", { coach: coachName })}
              </Typography>
            )}
            <CheckboxField name="consent" required>
              {t("join.consent", { coach: coachName })}
            </CheckboxField>
            {mayShowOwn && (
              <CheckboxField name="ownSeen" help={t("ownSeen.on", { coach: coachName })}>
                {t("ownSeen.label", { coach: coachName })}
              </CheckboxField>
            )}
            <Box>
              <SubmitButton label={t("join.action")} pendingLabel={t("saving")} size="medium">
                <AddIcon />
              </SubmitButton>
            </Box>
          </Box>
        </Card>
      )}
      <PlanHead {...whole} written={writtenOf(plan, workouts)} view={view} viewHref={(one) => href({ week, view: one })} hrefOf={dayHref} />
      <Box sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 } }}>
        {view === "weeks" ? (
          <PlanTree {...whole} week={week} />
        ) : (
          <>
            <PlanCalendar {...whole} label={title} week={week} hrefOf={dayHref} />
            <Box component="section" id="week" aria-label={t("week", { week: week + 1, weeks: plan.weeks })} sx={{ mt: 2, scrollMarginTop: 72 }}>
              <Box sx={{ mb: 1.5 }}>
                <WeekNav startsOn={plan.startsOn} week={week} weeks={plan.weeks} locale={locale} t={t} hrefOf={(to) => href({ week: to, anchor: "week" })} />
                {total && (
                  <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="training-total">
                    {total}
                  </Typography>
                )}
              </Box>
              <PlanWeek startsOn={plan.startsOn} week={week} workouts={workouts} logs={logs} races={races} member={joined ? { planId: plan.id, coach: coachOf(plan) } : null} today={today} locale={locale} t={t} />
            </Box>
          </>
        )}
      </Box>
      {joined && plan.coachName && mayShowOwn && (
        <Card variant="outlined" sx={{ ...softCard, px: 2, py: 1, mb: 2 }}>
          <OwnSeenTick planId={plan.id} coach={plan.coachName} on={mine.get(plan.id)?.ownSeen ?? false} locale={locale} t={t} />
        </Card>
      )}
      {joined && (
        <Box component="details" sx={{ ...DISCLOSURE_SX, mb: 2 }} data-testid="training-leave">
          <Typography component="summary" variant="body2">
            <LogoutIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("leave.fold")}
          </Typography>
          <Box component="form" action={leavePlanAction} sx={{ display: "grid", gap: 1 }}>
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="planId" value={plan.id} />
            <Typography variant="body2">{[...(plan.coachName ? [t("leave.unseen", { coach: plan.coachName })] : []), t(!open ? "leave.noReturn" : byLink ? "leave.againByLink" : "leave.again")].join(" ")}</Typography>
            <CheckboxField name="erase">{t("leave.erase")}</CheckboxField>
            <Box>
              <SubmitButton label={t("leave.action")} pendingLabel={t("saving")} variant="outlined" size="medium">
                <LogoutIcon />
              </SubmitButton>
            </Box>
          </Box>
        </Box>
      )}
      {!joined && logs.size > 0 && (
        <Box component="details" sx={{ ...DISCLOSURE_SX, mb: 2 }} data-testid="training-erase">
          <Typography component="summary" variant="body2">
            <DeleteIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("leave.eraseFold")}
          </Typography>
          <Box component="form" action={leavePlanAction} sx={{ display: "grid", gap: 1 }}>
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="planId" value={plan.id} />
            <input type="hidden" name="erase" value="on" />
            <Typography variant="body2">{t("leave.eraseHelp")}</Typography>
            <Box>
              <SubmitButton label={t("leave.eraseAction")} pendingLabel={t("saving")} variant="outlined" color="error" size="medium">
                <DeleteIcon />
              </SubmitButton>
            </Box>
          </Box>
        </Box>
      )}
    </ZoneFrame>
  );
}
