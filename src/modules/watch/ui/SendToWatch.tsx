import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import SyncIcon from "@mui/icons-material/Sync";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import type { Press, Words } from "@/modules/member-connections/ui/LinkCard";
import SavedTick from "@/shared/ui/SavedTick";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import SubmitButton from "@/shared/ui/SubmitButton";
import { WATCH_DAYS } from "../domain/differences";

/** The person's own calendar on the maker's site; it asks them to sign in there if they are not. */
export const CALENDAR_THERE = "https://connect.garmin.com/app/calendar";

/** Which of their coming runs the watch's calendar has, by `source`, which they unticked, and the two presses: one sends one now, one chooses. */
export type Sending = { there: ReadonlySet<string>; onTheWay: ReadonlySet<string>; off: ReadonlySet<string>; leaving: ReadonlySet<string>; send: Press; choose: Press };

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
 * wait, or deleted it over there. One not `ahead` any more has nothing to choose; one `far` ahead says when it goes. `back` is what the press
 * needs to come back to this day.
 */
export default function SendToWatch({ source, title, ahead, far, sending, back, locale, t }: { source: string; title: string; ahead: boolean; far: boolean; sending: Sending; back: Readonly<Record<string, string>> } & Words) {
  const [there, off] = [sending.there.has(source), sending.off.has(source)];
  const sendable = there || (ahead && sending.onTheWay.has(source));
  if (!sendable && !(ahead && (off || far))) return null;
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5 }} data-testid="on-the-watch">
      {ahead && (
        <WatchTick source={source} goes={!off} choose={sending.choose} locale={locale} t={t}>
          {t("watch.tick")}
          <Box component="span" sx={SR_ONLY_SX}>{`: ${title}`}</Box>
        </WatchTick>
      )}
      {there && (
        <MuiLink href={CALENDAR_THERE} target="_blank" rel="noopener noreferrer" variant="body2" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, minHeight: 44, fontWeight: 600 }}>
          {!ahead && <CheckCircleIcon aria-hidden="true" color="success" sx={{ fontSize: 20 }} />}
          {t(ahead ? "watch.seeThere" : "watch.there")}
          {ahead && <OpenInNewIcon aria-hidden="true" sx={{ fontSize: "1rem" }} />}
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
      {ahead && !sendable && (!off || sending.leaving.has(source)) && (
        <Typography variant="body2" color="text.secondary">
          {off ? t("watch.leaving") : t("watch.soon", { count: WATCH_DAYS })}
        </Typography>
      )}
    </Box>
  );
}
