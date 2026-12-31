import DeleteIcon from "@mui/icons-material/Delete";
import WatchIcon from "@mui/icons-material/Watch";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import type { Press, Words } from "@/modules/member-connections/ui/LinkCard";
import { ranWords } from "@/modules/training/workout-words";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import type { WatchRunRow } from "../repository";

/**
 * A run as the member's watch sent it, on its day (§1175), the watch named beside it. It is a copy: one deleted over there stays here
 * until its owner takes it out.
 */
export default function WatchRunOnDay({ run, takeOut, locale, t }: { run: WatchRunRow; takeOut: Press } & Words) {
  const facts = [ranWords({ metres: run.metres, seconds: run.seconds, effort: null }, locale, t), run.device ?? "Garmin"].filter(Boolean).join(" · ");
  return (
    <Card variant="outlined" sx={{ px: { xs: 1.5, sm: 2 }, py: 1 }} data-testid="watch-run">
      <Box sx={{ display: "flex", gap: 1 }}>
        <WatchIcon aria-hidden="true" color="primary" sx={{ fontSize: 20, mt: 0.125 }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
            {run.name ?? t("watch.run")}
          </Typography>
          <Typography variant="body2">{facts}</Typography>
        </Box>
      </Box>
      <Box component="details" sx={DISCLOSURE_SX}>
        <Typography component="summary" variant="body2">
          <DeleteIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
          {t("watch.remove")}
        </Typography>
        <Box component="form" action={takeOut} sx={{ display: "grid", gap: 1 }}>
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="runId" value={run.id} />
          <Typography variant="body2">{t("watch.removeBody")}</Typography>
          <Box>
            <SubmitButton label={t("watch.removeYes")} pendingLabel={t("saving")} variant="outlined" color="error" size="medium">
              <DeleteIcon />
            </SubmitButton>
          </Box>
        </Box>
      </Box>
    </Card>
  );
}
