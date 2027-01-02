import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { TrainingWorkout } from "@/db/schema/training";
import type { Locale } from "@/i18n/routing";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import type { SeenOnDay } from "@/modules/member-workouts/seen";
import { whyAWord } from "../domain/attention";
import { addDays } from "../domain/week";
import type { GroupMember } from "../repository";
import { distanceWords, effortWord, type TrainingWords } from "../workout-words";
import DayLine from "./DayLine";
import { weekTotalWords } from "./PlanWeek";
import ReplyBox from "./ReplyBox";
import { dayName } from "./WeekNav";
import { SaidAt } from "./When";
import WhyAWord from "./WhyAWord";
import { LOG_LOOK } from "./WorkoutCard";

/**
 * «Grupa» (§1162): everybody in the plan, a card each, on the week shown — the kilometres, what they ticked, what they
 * wrote, the next race they chose to show (`races`, by person: its words), and one line back. Whoever is worth a word stands first, and says why (`whyAWord`). Read by the plan's coach alone,
 * `readerId`; a name leads to the plan as that person has it (`whoHref`, §1194), and `seen` is what they put in alone and let their coach see.
 */
export default function GroupWeek({ planId, readerId, startsOn, week, workouts, group, seen, races, today, whoHref, locale, t }: { planId: string; readerId: string; startsOn: string; week: number; workouts: readonly TrainingWorkout[]; group: readonly GroupMember[]; seen: readonly SeenOnDay[]; races: ReadonlyMap<string, string>; today: string; whoHref: (who: string) => string; locale: Locale; t: TrainingWords }) {
  const ofWeek = workouts.filter((workout) => workout.day !== null && workout.kind !== "rest" && Math.floor(workout.day / 7) === week);
  const rows = group
    .map((member) => ({ member, why: whyAWord(ofWeek.map((workout) => ({ past: addDays(startsOn, workout.day ?? 0) < today, log: member.logs.get(workout.id) }))) }))
    .sort((a, b) => Number(b.why !== null) - Number(a.why !== null));
  if (rows.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" data-testid="training-group-empty">
        {t("group.empty")}
      </Typography>
    );
  }
  return (
    <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1 }}>
      {rows.map(({ member, why }) => {
        const written = ofWeek.filter((workout) => member.logs.has(workout.id));
        const alone = seen.filter((one) => one.personId === member.id && one.day >= addDays(startsOn, week * 7) && one.day < addDays(startsOn, week * 7 + 7));
        return (
          <Card key={member.id} component="li" variant="outlined" sx={{ p: 1.5 }} data-testid="training-group-member">
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5, rowGap: 0.5 }}>
              <MuiLink href={whoHref(member.id)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, my: -1, fontWeight: 700, overflowWrap: "anywhere" }}>
                {member.name}
              </MuiLink>
              <WhyAWord why={why} t={t} />
              <Typography variant="body2" color="text.secondary">
                {weekTotalWords(ofWeek, member.logs, locale, t)}
              </Typography>
            </Box>
            {races.has(member.id) && (
              <Typography variant="body2" sx={{ overflowWrap: "anywhere" }} data-testid="training-next-race">
                {t("group.race", { race: races.get(member.id) ?? "" })}
              </Typography>
            )}
            {written.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t("group.nothing")}
              </Typography>
            ) : (
              <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, mt: 0.5, display: "grid", gap: 1 }}>
                {written.map((workout) => {
                  const log = member.logs.get(workout.id);
                  if (!log) return null;
                  return (
                    <Box key={workout.id} component="li">
                      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, rowGap: 0.25 }}>
                        <GlyphChip {...LOG_LOOK[log.outcome]} label={t(`log.${log.outcome}`)} />
                        <Typography variant="body2">
                          {[dayName(addDays(startsOn, workout.day ?? 0), locale), locale === "en" ? workout.titleEn : workout.titleRo, ...(log.metres ? [distanceWords(log.metres, locale)] : []), ...(log.effort ? [t("group.felt", { effort: effortWord(log.effort, t), level: log.effort })] : [])].join(" · ")}
                        </Typography>
                      </Box>
                      {log.note && (
                        <Typography variant="body2" sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
                          „{log.note}”
                          <SaidAt at={log.updatedAt} locale={locale} />
                        </Typography>
                      )}
                      <ReplyBox log={log} name={member.name} readerId={readerId} back={{ planId, week: String(week) }} locale={locale} t={t} />
                    </Box>
                  );
                })}
              </Box>
            )}
            {alone.length > 0 && (
              <Box sx={{ display: "grid", gap: 1, mt: 1 }}>
                {alone.map((one) => (
                  <DayLine key={one.id} kind={one.kind} title={one.title} by="own" put={t("by.ownOfRunner")} facts={[dayName(one.day, locale), one.facts].filter(Boolean).join(" · ")} state={one.state} testId="coach-own" />
                ))}
              </Box>
            )}
          </Card>
        );
      })}
    </Box>
  );
}
