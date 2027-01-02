import EventNoteIcon from "@mui/icons-material/EventNote";
import NotesIcon from "@mui/icons-material/Notes";
import ReplyIcon from "@mui/icons-material/Reply";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { writeLogAction } from "@/app/[locale]/members-area/training/actions";
import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import GoalLine from "@/modules/member-races/ui/GoalLine";
import { RunLine, type RunTold, TakeOutRun } from "@/modules/watch/ui/WatchRunOnDay";
import { softCard } from "@/theme/surfaces";
import { distanceWords, type TrainingWords } from "../workout-words";
import FactLine, { DoneLine, EffortLine } from "./FactLine";
import KindMark from "./KindMark";
import LogForm from "./LogForm";
import { SaidAt, WhenLine } from "./When";
import WorkoutCard from "./WorkoutCard";

/** What stands on a day, drawn the same on a plan's week and on «Săptămâna mea» (§1162, §1171). */

/** A race the member wrote in «Curse», on its day: theirs, read by nobody else here. Or, `ofPlan`, the one the plan leads to (§1199), and where it stands at «Curse» for them. */
export type DayRace = { id: string; name: string; raceOn: string; metres: number | null; goalFinish: boolean; goalSeconds: number | null; resultSeconds: number | null; ofPlan?: { href: string | null } };

/** With what they want of it (§1188), and under it what their watch's calendar says of it. */
export function RaceOnDay({ race, locale, t, children }: { race: DayRace; locale: Locale; t: TrainingWords; children?: ReactNode }) {
  const href = race.ofPlan ? race.ofPlan.href : getPathname({ locale, href: "/members-area/races" });
  const words = [race.name, ...(race.metres ? [distanceWords(race.metres, locale)] : [])].join(" · ");
  return (
    <Card variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 }, borderColor: "secondary.main", display: "flex", alignItems: "flex-start", gap: 1.5 }} data-testid="training-race">
      <KindMark kind="race" />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" color="text.secondary">
          {t(race.ofPlan ? "race.ofPlan" : "yourRace")}
        </Typography>
        {/* A finger's height by its padding, so that a name of two rows keeps the room both take. */}
        {href ? (
          <MuiLink href={href} sx={{ display: "block", width: "fit-content", py: 1.25, my: -1, fontWeight: 700, overflowWrap: "anywhere" }}>
            {words}
          </MuiLink>
        ) : (
          <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{words}</Typography>
        )}
        <GoalLine race={race} locale={locale} />
        {children}
      </Box>
    </Card>
  );
}

export type PlanMember = { planId: string; coach: { id: string; name: string } | null };

/**
 * A plan's workout as somebody reads it: the card, what they wrote, the coach's line back and — `member`, whoever is in the plan —
 * the boxes to write in. `back` is the day chosen on «Antrenamente», and how it was seen, when the press came from there, and brings them
 * back to it; `run` the run their watch sent for it; `told` what Strava and the watch's calendar say of it (§1178); `send` the press that
 * sends it to somebody, `put` who put it there and `stepsOpen` that its steps stand unfolded (§1190). One still `ahead` is not asked how it
 * was (§1189).
 */
export function PlanWorkout({ workout, log, run = null, ahead, member, plan, put, back, told, send, stepsOpen, locale, t }: { workout: TrainingWorkout; log: TrainingLog | undefined; run?: RunTold | null; ahead: boolean; member: PlanMember | null; plan?: string; put?: ReactNode; back?: Readonly<Record<string, string>>; told?: ReactNode; send?: ReactNode; stepsOpen?: boolean; locale: Locale; t: TrainingWords }) {
  const coach = member?.coach ?? null;
  return (
    <WorkoutCard
      workout={workout}
      locale={locale}
      t={t}
      outcome={log?.outcome ?? (run ? "done" : undefined)}
      stepsOpen={stepsOpen}
      put={put}
      actions={
        <>
          {member && workout.kind !== "rest" && (!ahead || log || run) && (
            <LogForm
              workoutId={workout.id}
              action={writeLogAction}
              hidden={{ planId: member.planId, week: Math.floor((workout.day ?? 0) / 7), ...back }}
              start={log}
              noteLabel={coach ? t("log.note", { coach: coach.name }) : t("log.commentOwn")}
              measured={run !== null}
              readBy={coach?.name}
              locale={locale}
              t={t}
            />
          )}
          {send}
          {run && <TakeOutRun runId={run.id} takeOut={run.takeOut} back={back} locale={locale} t={t} />}
        </>
      }
    >
      <WhenLine of={workout} locale={locale} t={t} />
      {plan && (
        <FactLine glyph={EventNoteIcon} quiet>
          {t("onRun.fromPlan", { plan })}
        </FactLine>
      )}
      {run && <RunLine run={run} on={back?.mine} locale={locale} t={t} />}
      {told}
      {log && <DoneLine kind={workout.kind} done={log} locale={locale} />}
      <EffortLine effort={log?.effort ?? null} t={t} />
      {log?.note && (
        <FactLine glyph={NotesIcon}>
          <b>{t("log.you")}</b> {log.note}
          <SaidAt at={log.updatedAt} locale={locale} />
        </FactLine>
      )}
      {log?.reply && (
        <FactLine glyph={ReplyIcon} testId="training-reply">
          {/* Signed by whoever wrote it: an answer from before the plan changed hands never gets the new coach's name. */}
          <b>{coach && coach.id === log.repliedByStaffUserId ? coach.name : t("coach")}:</b> {log.reply}
          {log.repliedAt && <SaidAt at={log.repliedAt} locale={locale} />}
        </FactLine>
      )}
    </WorkoutCard>
  );
}
