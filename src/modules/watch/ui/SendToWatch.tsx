import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import SyncIcon from "@mui/icons-material/Sync";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import type { Press, Words } from "@/modules/member-connections/ui/LinkCard";
import SubmitButton from "@/shared/ui/SubmitButton";

/** The person's own calendar on the maker's site; it asks them to sign in there if they are not. */
export const CALENDAR_THERE = "https://connect.garmin.com/app/calendar";

/** Which of their coming workouts the watch's calendar has, by `source`, and the press that sends one now. */
export type Sending = { there: ReadonlySet<string>; onTheWay: ReadonlySet<string>; send: Press };

/**
 * Whether this workout is in the watch's calendar, and the press that sends it now (§1178; the owner: «vreau un buton de sync să trimit în
 * garmin connect»). They go by themselves after a save; the press is for whoever will not wait, or deleted it over there. `back` is what
 * the press needs to come back to this day.
 */
export default function SendToWatch({ source, sending, back, locale, t }: { source: string; sending: Sending; back: Readonly<Record<string, string>> } & Words) {
  const there = sending.there.has(source);
  if (!there && !sending.onTheWay.has(source)) return null;
  return (
    <Box component="form" action={sending.send} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1 }} data-testid="send-to-watch">
      {Object.entries({ uiLocale: locale, source, ...back }).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {there && (
        <MuiLink href={CALENDAR_THERE} target="_blank" rel="noopener noreferrer" variant="body2" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, minHeight: 44, fontWeight: 600 }}>
          <CheckCircleIcon aria-hidden="true" color="success" sx={{ fontSize: 20 }} />
          {t("watch.there")}
        </MuiLink>
      )}
      <SubmitButton label={t(there ? "watch.sendAgain" : "watch.send")} pendingLabel={t("watch.sending")} variant={there ? "text" : "outlined"} size="medium">
        <SyncIcon />
      </SubmitButton>
    </Box>
  );
}
