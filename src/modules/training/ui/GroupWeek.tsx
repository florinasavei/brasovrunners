import ReplyIcon from "@mui/icons-material/Reply";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { replyToLogAction } from "@/app/[locale]/members-area/training/actions";
import type { TrainingWorkout } from "@/db/schema/training";
import type { Locale } from "@/i18n/routing";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { wantsAWord } from "../domain/attention";
import { addDays } from "../domain/week";
import { LOG_NOTE_MAX } from "../fields";
import type { GroupMember } from "../repository";
import { distanceWords, effortWord, type TrainingWords } from "../workout-words";
import { weekTotalWords } from "./PlanWeek";
import { dayName } from "./WeekNav";
import { LOG_LOOK } from "./WorkoutCard";

/**
 * «Grupa» (§1162): everybody in the plan, a card each, on the week shown — the kilometres, what they ticked, what they
 * wrote, the next race they chose to show (`races`, by person: its words), and one line back. Whoever is worth a word stands first (`wantsAWord`). Read by the plan's coach alone:
 * `readerId` — an answer another coach gave before them is shown as that coach's, never as theirs to send again (§1167).
 */
export default function GroupWeek({ planId, readerId, startsOn, week, workouts, group, races, today, locale, t }: { planId: string; readerId: string; startsOn: string; week: number; workouts: readonly TrainingWorkout[]; group: readonly GroupMember[]; races: ReadonlyMap<string, string>; today: string; locale: Locale; t: TrainingWords }) {
  const ofWeek = workouts.filter((workout) => workout.day !== null && workout.kind !== "rest" && Math.floor(workout.day / 7) === week);
  const rows = group
    .map((member) => ({ member, attention: wantsAWord(ofWeek.map((workout) => ({ past: addDays(startsOn, workout.day ?? 0) < today, log: member.logs.get(workout.id) }))) }))
    .sort((a, b) => Number(b.attention) - Number(a.attention));
  if (rows.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" data-testid="training-group-empty">
        {t("group.empty")}
      </Typography>
    );
  }
  return (
    <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1 }}>
      {rows.map(({ member, attention }) => {
        const written = ofWeek.filter((workout) => member.logs.has(workout.id));
        return (
          <Card key={member.id} component="li" variant="outlined" sx={{ p: 1.5 }} data-testid="training-group-member">
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5, rowGap: 0.5 }}>
              <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{member.name}</Typography>
              {attention && <GlyphChip glyph="person" color="warning" label={t("group.attention")} testId="training-attention" />}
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
                  const ownReply = log.repliedByStaffUserId === readerId ? log.reply : null;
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
                        </Typography>
                      )}
                      {log.reply && !ownReply && (
                        <Typography variant="body2" sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }} data-testid="training-earlier-reply">
                          <b>{t("coach")}:</b> {log.reply}
                        </Typography>
                      )}
                      <Box component="details" sx={DISCLOSURE_SX}>
                        <Typography component="summary" variant="body2">
                          <ReplyIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                          {ownReply ? t("group.replied", { reply: ownReply }) : t("group.reply")}
                        </Typography>
                        <Box component="form" action={replyToLogAction} sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "flex-start", pb: 1 }}>
                          <input type="hidden" name="uiLocale" value={locale} />
                          <input type="hidden" name="planId" value={planId} />
                          <input type="hidden" name="logId" value={log.id} />
                          <input type="hidden" name="week" value={week} />
                          <TextField name="reply" id={`reply-${log.id}`} size="small" label={t("group.replyLabel", { name: member.name })} defaultValue={ownReply ?? ""} slotProps={{ htmlInput: { maxLength: LOG_NOTE_MAX } }} sx={{ flex: "1 1 220px" }} />
                          <SubmitButton label={t("group.send")} pendingLabel={t("saving")} variant="outlined" size="medium">
                            <ReplyIcon />
                          </SubmitButton>
                        </Box>
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            )}
          </Card>
        );
      })}
    </Box>
  );
}
