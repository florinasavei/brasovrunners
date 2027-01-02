import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import SyncIcon from "@mui/icons-material/Sync";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import type { Press, Words } from "@/modules/member-connections/ui/LinkCard";
import { UnderLine } from "@/modules/training/ui/When";
import { whenWords } from "@/modules/training/workout-words";
import SavedTick from "@/shared/ui/SavedTick";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import SubmitButton from "@/shared/ui/SubmitButton";
import { WATCH_DAYS } from "../domain/differences";

/** The person's own calendar on the maker's site; it asks them to sign in there if they are not. */
export const CALENDAR_THERE = "https://connect.garmin.com/app/calendar";

/** Which of their coming runs the watch's calendar has, by `source`, and since when (§1199), which they unticked, and the two presses: one sends one now, one chooses. */
export type Sending = { there: ReadonlyMap<string, Date>; onTheWay: ReadonlySet<string>; off: ReadonlySet<string>; leaving: ReadonlySet<string>; send: Press; choose: Press };

/** The tick that says whether one of their runs goes to the watch's calendar (§1188), the same on its day and in the watch's own card. */
export function WatchTick({ source, goes, choose, locale, t, children }: { source: string; goes: boolean; choose: Press; children: ReactNode } & Words) {
  return (
    <SavedTick action={choose} fields={{ uiLocale: locale, source }} name="goes" on={goes} words={{ saving: t("saving"), unsent: t("watch.unsent"), save: t("watch.save") }} data-testid="watch-tick">
      {children}
    </SavedTick>
  );
}

/**
 * Whether this run goes to the watch's calendar, as its person ticks it (§1188), whether it is there, and the press that sends it now (§1178;
 * the owner: «vreau un buton de sync să trimit în garmin connect»). They go by themselves after a save; the press is for whoever will not
 * wait, or deleted it over there. One `far` ahead says when it goes; of one already run nothing is said (§1189). `back` is what the press
 * needs to come back to this day.
 */
export default function SendToWatch({ source, title, far, sending, back, locale, t }: { source: string; title: string; far: boolean; sending: Sending; back: Readonly<Record<string, string>> } & Words) {
  const [there, off] = [sending.there.get(source), sending.off.has(source)];
  const sendable = there !== undefined || sending.onTheWay.has(source);
  if (!sendable && !off && !far) return null;
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5 }} data-testid="on-the-watch">
      <WatchTick source={source} goes={!off} choose={sending.choose} locale={locale} t={t}>
        {t("watch.tick")}
        <Box component="span" sx={SR_ONLY_SX}>{`: ${title}`}</Box>
      </WatchTick>
      {there && (
        <MuiLink href={CALENDAR_THERE} target="_blank" rel="noopener noreferrer" variant="body2" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, minHeight: 44, fontWeight: 600 }}>
          {t("watch.seeThere")}
          <OpenInNewIcon aria-hidden="true" sx={{ fontSize: "1rem" }} />
        </MuiLink>
      )}
      {sendable && (
        <Box component="form" action={sending.send} data-testid="send-to-watch">
          {Object.entries({ uiLocale: locale, source, ...back }).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <SubmitButton label={t(there ? "watch.sendAgain" : "watch.send")} pendingLabel={t("watch.sending")} variant={there ? "text" : "outlined"} size="medium">
            <SyncIcon />
          </SubmitButton>
        </Box>
      )}
      {!sendable && (!off || sending.leaving.has(source)) && (
        <Typography variant="body2" color="text.secondary">
          {off ? t("watch.leaving") : t("watch.soon", { count: WATCH_DAYS })}
        </Typography>
      )}
      {there && (
        <Box sx={{ flexBasis: "100%" }}>
          <UnderLine>{t("when.sent", { when: whenWords(there, locale) })}</UnderLine>
        </Box>
      )}
    </Box>
  );
}
