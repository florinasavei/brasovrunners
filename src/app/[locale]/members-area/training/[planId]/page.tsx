import AddIcon from "@mui/icons-material/Add";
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
import { listOwnRaces } from "@/modules/member-races/repository";
import { weekOfPlan } from "@/modules/training/domain/week";
import { activePlanIdsOf, findPlan, listOwnLogs, listWorkoutsOfPlan } from "@/modules/training/repository";
import OutcomeAlert from "@/modules/training/ui/OutcomeAlert";
import PlanWeek, { weekTotalWords } from "@/modules/training/ui/PlanWeek";
import WeekNav from "@/modules/training/ui/WeekNav";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { isUuid } from "@/shared/ids";
import CheckboxField from "@/shared/ui/CheckboxField";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { DENSITY } from "@/theme/density";
import ZoneFrame, { frameParts, openZone } from "../../zone";
import { joinPlanAction, leavePlanAction } from "../actions";

type Props = { params: Promise<{ locale: string; planId: string }>; searchParams?: Promise<{ training?: string | string[]; week?: string | string[] }> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * One plan (§1162), a week at a time: read by any member before they choose it, written in by whoever is in it. The door in
 * says what the coach reads, with the tick (`joinPlan`); the way out offers to delete what was written.
 */
export default async function PlanPage({ params, searchParams }: Props) {
  const { locale: rawLocale, planId } = await params;
  const opened = await openZone(rawLocale);
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  if (!isUuid(planId)) notFound();
  const now = new Date();
  const db = getDb();
  const [t, tZone, parts, plan, mine] = await Promise.all([getTranslations("Training"), getTranslations("Members"), frameParts(account, locale, now), findPlan(db, planId), activePlanIdsOf(db, account.id)]);
  const joined = mine.has(planId);
  // A hidden plan stays readable by the people already in it: their own words are on it.
  if (!parts.training || !plan || (plan.publishedAt === null && !joined)) notFound();
  const [workouts, logs, races] = await Promise.all([listWorkoutsOfPlan(db, plan.id), listOwnLogs(db, plan.id, account.id), joined && parts.races ? listOwnRaces(db, account.id, locale) : []]);
  const today = dayKey(now, CLUB_TIME_ZONE);
  const query = (await searchParams) ?? {};
  const asked = typeof query.week === "string" && /^\d{1,2}$/.test(query.week) ? Number(query.week) - 1 : null;
  const week = asked !== null && asked >= 0 && asked < plan.weeks ? asked : weekOfPlan(plan.startsOn, plan.weeks, today);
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
        {locale === "en" ? plan.titleEn : plan.titleRo}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {[...(plan.coachName ? [t("ledBy", { coach: plan.coachName })] : []), t("weeksCount", { count: plan.weeks })].join(" · ")}
      </Typography>
      {description && (
        <Typography variant="body1" sx={{ mb: 2, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
          {description}
        </Typography>
      )}
      {!joined && (
        <Card variant="outlined" sx={{ p: 2, mb: 2 }}>
          <Box component="form" action={joinPlanAction} sx={{ display: "grid", gap: 1 }} data-testid="training-join">
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="planId" value={plan.id} />
            <Typography variant="body2">{t("join.seen", { coach: coachName })}</Typography>
            <CheckboxField name="consent" required>
              {t("join.consent", { coach: coachName })}
            </CheckboxField>
            <Box>
              <SubmitButton label={t("join.action")} pendingLabel={t("saving")} size="medium">
                <AddIcon />
              </SubmitButton>
            </Box>
          </Box>
        </Card>
      )}
      <Box sx={{ mb: 1.5 }}>
        <WeekNav
          startsOn={plan.startsOn}
          week={week}
          weeks={plan.weeks}
          locale={locale}
          t={t}
          hrefOf={(to) => getPathname({ locale, href: { pathname: "/members-area/training/[planId]", params: { planId: plan.id }, query: { week: String(to + 1) } } })}
        />
        {total && (
          <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="training-total">
            {total}
          </Typography>
        )}
      </Box>
      <Box sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 } }}>
        <PlanWeek startsOn={plan.startsOn} week={week} workouts={workouts} logs={logs} races={races.filter((race) => !race.cancelled)} member={joined ? { planId: plan.id, coachName } : null} today={today} locale={locale} t={t} />
      </Box>
      {joined && (
        <Box component="details" sx={{ ...DISCLOSURE_SX, mb: 2 }} data-testid="training-leave">
          <Typography component="summary" variant="body2">
            <LogoutIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("leave.fold")}
          </Typography>
          <Box component="form" action={leavePlanAction} sx={{ display: "grid", gap: 1 }}>
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="planId" value={plan.id} />
            <Typography variant="body2">{t("leave.help", { coach: coachName })}</Typography>
            <CheckboxField name="erase">{t("leave.erase")}</CheckboxField>
            <Box>
              <SubmitButton label={t("leave.action")} pendingLabel={t("saving")} variant="outlined" size="medium">
                <LogoutIcon />
              </SubmitButton>
            </Box>
          </Box>
        </Box>
      )}
    </ZoneFrame>
  );
}
