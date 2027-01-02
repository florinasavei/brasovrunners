import EditNoteIcon from "@mui/icons-material/EditNote";
import LockOpenIcon from "@mui/icons-material/LockOpen";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Words } from "@/modules/member-connections/ui/LinkCard";
import FactLine from "@/modules/training/ui/FactLine";
import { FOLD_GLYPH_SX, PILL_FOLD_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { SEEN_GLYPH } from "./sports";
import { runThere, type StravaDays } from "./StravaOnDay";

/**
 * «Scrie și pe Strava» (§1199; the owner, 2027-01-02: «I also need timestamps and comments on Strava»), on a workout whose run Strava has: the very
 * words that go under that run, who sees them there, and the press that puts them. Nothing goes by itself. Whoever linked their account before the
 * site could write is asked by Strava first, once. `typed` is the link they put on the workout themselves.
 */
export default async function WriteOnStrava({ strava, id, typed, words, back, locale, t }: { strava: StravaDays; id: string; typed: string | null; words: string; back: Readonly<Record<string, string>> } & Words) {
  const found = await runThere(strava, id, typed);
  if (!strava.writing || !found) return null;
  const { id: activity, seenBy } = found.run;
  const press = found.writes ? strava.writing.write : strava.writing.allow;
  return (
    <Box component="details" sx={PILL_FOLD_SX} data-testid="strava-write">
      <Typography component="summary" variant="body2" title={t("strava.write.tip")} sx={{ fontWeight: 600 }}>
        <EditNoteIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        {t("strava.write.title")}
      </Typography>
      <Box component="form" action={press} sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1, pb: 1 }}>
        {Object.entries({ uiLocale: locale, ...(found.writes ? { activity, words, ...back } : {}) }).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Typography variant="body2">{t("strava.write.what")}</Typography>
        <Typography variant="body2" component="blockquote" sx={{ m: 0, pl: 1.5, borderLeft: 3, borderColor: "primary.main", whiteSpace: "pre-line", overflowWrap: "anywhere" }} data-testid="strava-words">
          {words}
        </Typography>
        <FactLine glyph={SEEN_GLYPH[seenBy ?? "everyone"]} quiet testId="strava-words-seen">
          {t(`strava.write.seen.${seenBy ?? "unsaid"}`)}
        </FactLine>
        {!found.writes && <Typography variant="body2">{t("strava.write.first")}</Typography>}
        <Box>
          <SubmitButton label={t(found.writes ? "strava.write.yes" : "strava.write.allow")} pendingLabel={t(found.writes ? "strava.write.pending" : "strava.linking")} variant="outlined" size="medium">
            {found.writes ? <EditNoteIcon /> : <LockOpenIcon />}
          </SubmitButton>
        </Box>
      </Box>
    </Box>
  );
}
