import Alert from "@mui/material/Alert";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { dayKey } from "@/modules/events/domain/calendar";
import { noticeDescribesMemberWorkouts, noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { findOwnWorkout } from "@/modules/member-workouts/repository";
import { readSentCode } from "@/modules/member-workouts/sent-workout";
import OwnWorkoutForm from "@/modules/member-workouts/ui/OwnWorkoutForm";
import { askedView, dayHref } from "@/modules/member-workouts/views";
import { signInBackOf } from "@/modules/staff-identity/domain/landing";
import { asWorkout, readSport } from "@/modules/strava/ui/sports";
import { isDay } from "@/modules/training/domain/week";
import { isUuid } from "@/shared/ids";
import ZoneFrame, { frameParts, openZone } from "../../zone";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<Partial<Record<"id" | "day" | "sport" | "view" | "w", string | string[]>>> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * A workout a member puts in for themselves (§1171): `?day=` a new one, `?sport=` what it is when it comes from their Strava card (§1195), `?w=` one somebody sent them (§1181), `?id=` one of theirs —
 * anybody else's is a 404, as one that never was; on the calendar it is changed in its place. 404 while the privacy notice in force does
 * not describe them (BR-REQ-053-01), but for one already kept, which can still be deleted. `?view=` is how the calendar was looked at, and
 * will be again (§1178).
 */
export default async function OwnWorkoutPage({ params, searchParams }: Props) {
  const query = (await searchParams) ?? {};
  const opened = await openZone((await params).locale, signInBackOf("workout", query.w));
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  const db = getDb();
  const now = new Date();
  const today = dayKey(now, CLUB_TIME_ZONE);
  const [described, linkDescribed, existing] = await Promise.all([noticeDescribesMemberWorkouts(db, now), noticeDescribesRunnerProfile(db, now), typeof query.id === "string" && isUuid(query.id) ? findOwnWorkout(db, account.id, query.id) : undefined]);
  if (query.id !== undefined ? !existing : !described) notFound();
  const sent = existing ? null : readSentCode(query.w);
  // One sent yesterday is for today at the earliest: its day is the first box.
  const asked = sent ? (sent.day < today ? undefined : sent.day) : query.day;
  const day = existing?.day ?? (typeof asked === "string" && isDay(asked) ? asked : today);
  const view = askedView(query.view);
  const sport = existing || sent ? null : readSport(query.sport);
  const [t, tZone, parts] = await Promise.all([getTranslations("Training"), getTranslations("Members"), frameParts(account, locale, now)]);
  return (
    <ZoneFrame t={tZone} locale={locale} account={account} active="training" parts={parts}>
      <MuiLink href={dayHref(day, today, locale, view)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
        {t("mine.back")}
      </MuiLink>
      <Typography variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>
        {t(existing ? "workout.change" : sent ? "send.forYou" : "workout.new")}
      </Typography>
      {!existing && query.w !== undefined && (
        <Alert severity={sent ? "info" : "warning"} sx={{ mb: 2, maxWidth: 640 }} data-testid="workout-sent">
          {t(sent ? "send.how" : "send.broken")}
        </Alert>
      )}
      <OwnWorkoutForm existing={existing} sent={sent} begun={sport && asWorkout(sport, locale, t)} day={day} today={today} view={view} described={described} linkDescribed={linkDescribed} locale={locale} t={t} />
    </ZoneFrame>
  );
}
