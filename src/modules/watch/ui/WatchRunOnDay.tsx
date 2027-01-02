import DeleteIcon from "@mui/icons-material/Delete";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import WatchIcon from "@mui/icons-material/Watch";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { formatCalendarDay } from "@/i18n/dates";
import { LINK_SX, type Press, type Words } from "@/modules/member-connections/ui/LinkCard";
import KindMark from "@/modules/training/ui/KindMark";
import PutByMark from "@/modules/training/ui/PutBy";
import FactLine from "@/modules/training/ui/FactLine";
import { UnderLine } from "@/modules/training/ui/When";
import { ranWords, type TrainingWords, whenWords } from "@/modules/training/workout-words";
import { FOLD_GLYPH_SX, PILL_FOLD_SX, PILL_ROW_SX } from "@/shared/ui/disclosure";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import SubmitButton from "@/shared/ui/SubmitButton";
import { softCard } from "@/theme/surfaces";
import type { WatchRunRow } from "../repository";

/** A run their watch sent, with the press that takes it out. */
export type RunTold = WatchRunRow & { takeOut: Press };

/** «8,3 km · 45:45 min · 5:30/km · Garmin Forerunner 265»: what was measured, the watch named beside it. */
const told = (run: WatchRunRow, locale: string) => [ranWords(run, locale), run.device ?? "Garmin"].filter(Boolean).join(" · ");

/** When it reached the site (§1199), the last time where its maker told it again. */
const came = (run: WatchRunRow, locale: string, t: TrainingWords) => <UnderLine>{t("when.came", { when: whenWords(run.receivedAt, locale) })}</UnderLine>;

/** The run's page on the maker's site, where its person sees it signed in; null for one the maker names otherwise. */
export const activityThere = (ref: string): string | null => (/^\d+$/.test(ref) ? `https://connect.garmin.com/app/activity/${ref}` : null);

/** The way to the run itself (§1189; the owner: «și vreau și link către Garmin Connect, către activitate»), `of` naming it for whoever does not see it. */
export function SeeActivity({ run, of, t }: { run: Pick<WatchRunRow, "providerRef">; of: string; t: TrainingWords }) {
  const href = activityThere(run.providerRef);
  return (
    href && (
      <MuiLink href={href} target="_blank" rel="noopener noreferrer" variant="body2" sx={{ ...LINK_SX, fontWeight: 700 }} data-testid="activity-there">
        {t("watch.activity")}
        <Box component="span" sx={SR_ONLY_SX}>{`: ${of}`}</Box>
        <OpenInNewIcon aria-hidden="true" sx={{ fontSize: "1rem" }} />
      </MuiLink>
    )
  );
}

/**
 * A run as the member's watch sent it, on its day (§1175), the watch named beside it. It is a copy: one deleted over there stays here
 * until its owner takes it out. `links` are the ways to it elsewhere, `comment` the box for a word on it (§1189).
 */
export default function WatchRunOnDay({ run, takeOut, back, links, comment, locale, t }: { run: WatchRunRow; takeOut: Press; back?: Readonly<Record<string, string>>; links?: ReactNode; comment?: ReactNode } & Words) {
  return (
    <Card variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 }, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.25 }} data-testid="watch-run">
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <KindMark kind="watch" />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: "1.0625rem", fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>{run.name ?? t("watch.run")}</Typography>
          <Typography variant="body2">{told(run, locale)}</Typography>
          {came(run, locale, t)}
          <Box sx={{ mt: 0.75 }}>
            <PutByMark by="watch">{t("by.watch")}</PutByMark>
          </Box>
        </Box>
      </Box>
      {links}
      <Box sx={PILL_ROW_SX}>
        {comment}
        <TakeOutRun runId={run.id} takeOut={takeOut} back={back} locale={locale} t={t} />
      </Box>
    </Card>
  );
}

/** The same run, said on the workout it did (§1177); with its own day when that is not the workout's, `on` (§1178). */
export function RunLine({ run, on, locale, t }: { run: WatchRunRow; on?: string } & Words) {
  return (
    <FactLine glyph={WatchIcon} strong testId="workout-run">
      {[...(on && on !== run.day ? [formatCalendarDay(run.day, { locale, year: false, position: "start" })] : []), told(run, locale)].join(" · ")}
      {came(run, locale, t)}
    </FactLine>
  );
}

export function TakeOutRun({ runId, takeOut, back = {}, locale, t }: { runId: string; takeOut: Press; back?: Readonly<Record<string, string>> } & Words) {
  return (
    <Box component="details" sx={PILL_FOLD_SX}>
      <Typography component="summary" variant="body2" title={t("watch.removeBody")}>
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
