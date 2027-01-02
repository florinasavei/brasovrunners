import ReplyIcon from "@mui/icons-material/Reply";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { replyToLogAction } from "@/app/[locale]/members-area/training/actions";
import type { TrainingLog } from "@/db/schema/training";
import type { Locale } from "@/i18n/routing";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { LOG_NOTE_MAX } from "../fields";
import type { TrainingWords } from "../workout-words";
import { SaidAt } from "./When";

/**
 * The coach's one line back (§1162), in a fold that says what they already answered. An answer another coach gave before them is shown as that
 * coach's, never as theirs to send again (§1167). `back` is where the press came from, so the page comes back to it.
 */
export default function ReplyBox({ log, name, readerId, back, locale, t }: { log: TrainingLog; name: string; readerId: string; back: Readonly<Record<string, string>>; locale: Locale; t: TrainingWords }) {
  const own = log.repliedByStaffUserId === readerId ? log.reply : null;
  const answered = log.repliedAt && <SaidAt at={log.repliedAt} locale={locale} />;
  return (
    <>
      {log.reply && !own && (
        <Typography variant="body2" sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }} data-testid="training-earlier-reply">
          <b>{t("coach")}:</b> {log.reply}
          {answered}
        </Typography>
      )}
      <Box component="details" sx={DISCLOSURE_SX} data-testid="training-answer">
        <Typography component="summary" variant="body2">
          <ReplyIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
          <span>
            {own ? t("group.replied", { reply: own }) : t("group.reply")}
            {own && answered}
          </span>
        </Typography>
        <Box component="form" action={replyToLogAction} sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "flex-start", pb: 1 }}>
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="logId" value={log.id} />
          {Object.entries(back).map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
          <TextField name="reply" id={`reply-${log.id}`} size="small" label={t("group.replyLabel", { name })} defaultValue={own ?? ""} slotProps={{ htmlInput: { maxLength: LOG_NOTE_MAX } }} sx={{ flex: "1 1 220px" }} />
          <SubmitButton label={t("group.send")} pendingLabel={t("saving")} variant="outlined" size="medium">
            <ReplyIcon />
          </SubmitButton>
        </Box>
      </Box>
    </>
  );
}
