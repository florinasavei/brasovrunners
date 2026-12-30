import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { writeLogAction } from "@/app/[locale]/members-area/training/actions";
import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { distanceWords, ranWords, type TrainingWords } from "../workout-words";
import LogForm from "./LogForm";
import WorkoutCard from "./WorkoutCard";

/** What stands on a day, drawn the same on a plan's week and on «Săptămâna mea» (§1162, §1171). */

/** A race the member wrote in «Curse», on its day: theirs, read by nobody else here. */
export type DayRace = { id: string; name: string; raceOn: string; metres: number | null };

export function RaceOnDay({ race, locale, t }: { race: DayRace; locale: Locale; t: TrainingWords }) {
  return (
    <Card variant="outlined" sx={{ px: { xs: 1.5, sm: 2 }, py: 0.5, borderColor: "primary.main", display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1 }} data-testid="training-race">
      <EmojiEventsIcon aria-hidden="true" color="primary" sx={{ fontSize: 20 }} />
      <Typography variant="body2">{t("yourRace")}</Typography>
      <MuiLink href={getPathname({ locale, href: "/members-area/races" })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontWeight: 700, overflowWrap: "anywhere" }}>
        {[race.name, ...(race.metres ? [distanceWords(race.metres, locale)] : [])].join(" · ")}
      </MuiLink>
    </Card>
  );
}

export type PlanMember = { planId: string; coach: { id: string; name: string } | null };

/**
 * A plan's workout as somebody reads it: the card, what they wrote, the coach's line back and — `member`, whoever is in the plan —
 * the boxes to write in. `mine` is the Monday of «Săptămâna mea» when the press came from there, and brings them back to it.
 */
export function PlanWorkout({ workout, log, member, plan, mine, locale, t }: { workout: TrainingWorkout; log: TrainingLog | undefined; member: PlanMember | null; plan?: string; mine?: string; locale: Locale; t: TrainingWords }) {
  const coach = member?.coach ?? null;
  const ran = log ? ranWords(log, locale, t) : null;
  return (
    <WorkoutCard workout={workout} locale={locale} t={t} outcome={log?.outcome}>
      {plan && (
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
          {t("onRun.fromPlan", { plan })}
        </Typography>
      )}
      {ran && (
        <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="training-ran">
          {ran}
        </Typography>
      )}
      {log?.note && (
        <Typography variant="body2" sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}>
          <b>{t("log.you")}</b> {log.note}
        </Typography>
      )}
      {log?.reply && (
        <Typography variant="body2" sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }} data-testid="training-reply">
          {/* Signed by whoever wrote it: an answer from before the plan changed hands never gets the new coach's name. */}
          <b>{coach && coach.id === log.repliedByStaffUserId ? coach.name : t("coach")}:</b> {log.reply}
        </Typography>
      )}
      {member && workout.kind !== "rest" && (
        <LogForm
          workoutId={workout.id}
          action={writeLogAction}
          hidden={{ planId: member.planId, week: Math.floor((workout.day ?? 0) / 7), ...(mine ? { mine } : {}) }}
          start={log}
          noteLabel={coach ? t("log.note", { coach: coach.name }) : t("log.noteOwn")}
          locale={locale}
          t={t}
        />
      )}
    </WorkoutCard>
  );
}
