import DeleteIcon from "@mui/icons-material/Delete";
import WatchIcon from "@mui/icons-material/Watch";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import { formatCalendarDay } from "@/i18n/dates";
import type { Press, Words } from "@/modules/member-connections/ui/LinkCard";
import KindMark from "@/modules/training/ui/KindMark";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import { FOLD_GLYPH_SX, PILL_FOLD_SX, PILL_ROW_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { softCard } from "@/theme/surfaces";
import type { WatchRunRow } from "../repository";

/** A run their watch sent, with the press that takes it out. */
export type RunTold = WatchRunRow & { takeOut: Press };

/** «8,3 km · 45:45 min · 5:30/km · Garmin Forerunner 265»: what was measured, the watch named beside it. */
const told = (run: WatchRunRow, locale: string, t: TrainingWords) => [ranWords({ metres: run.metres, seconds: run.seconds, effort: null }, locale, t), run.device ?? "Garmin"].filter(Boolean).join(" · ");

/**
 * A run as the member's watch sent it, on its day (§1175), the watch named beside it. It is a copy: one deleted over there stays here
 * until its owner takes it out.
 */
export default function WatchRunOnDay({ run, takeOut, back, locale, t }: { run: WatchRunRow; takeOut: Press; back?: Readonly<Record<string, string>> } & Words) {
  return (
    <Card variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 }, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.25 }} data-testid="watch-run">
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <KindMark kind="watch" />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: "1.0625rem", fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>{run.name ?? t("watch.run")}</Typography>
          <Typography variant="body2">{told(run, locale, t)}</Typography>
        </Box>
      </Box>
      <Box sx={PILL_ROW_SX}>
        <TakeOutRun runId={run.id} takeOut={takeOut} back={back} locale={locale} t={t} />
      </Box>
    </Card>
  );
}

/** The same run, said on the workout it did (§1177); with its own day when that is not the workout's, `on` (§1178). */
export function RunLine({ run, on, locale, t }: { run: WatchRunRow; on?: string } & Words) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }} data-testid="workout-run">
      <WatchIcon aria-hidden="true" color="primary" sx={{ fontSize: 20 }} />
      <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0 }}>
        {[...(on && on !== run.day ? [formatCalendarDay(run.day, { locale, year: false, position: "start" })] : []), told(run, locale, t)].join(" · ")}
      </Typography>
    </Box>
  );
}

export function TakeOutRun({ runId, takeOut, back = {}, locale, t }: { runId: string; takeOut: Press; back?: Readonly<Record<string, string>> } & Words) {
  return (
    <Box component="details" sx={PILL_FOLD_SX}>
      <Typography component="summary" variant="body2">
        <DeleteIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        {t("watch.remove")}
      </Typography>
      <Box component="form" action={takeOut} sx={{ display: "grid", gap: 1 }}>
        <input type="hidden" name="uiLocale" value={locale} />
        <input type="hidden" name="runId" value={runId} />
        {Object.entries(back).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Typography variant="body2">{t("watch.removeBody")}</Typography>
        <Box>
          <SubmitButton label={t("watch.removeYes")} pendingLabel={t("saving")} variant="outlined" color="error" size="medium">
            <DeleteIcon />
          </SubmitButton>
        </Box>
      </Box>
    </Box>
  );
}
