import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import LinkIcon from "@mui/icons-material/Link";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { formatCalendarDay } from "@/i18n/dates";
import { STRAVA_APPS_URL, type StravaRun } from "@/infrastructure/strava/strava-client";
import { AskUs, LINK_SX, LinkCard, LinkFacts, type Press, UnlinkFold, type Words } from "@/modules/member-connections/ui/LinkCard";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import { FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import type { StravaRuns } from "../service";

/**
 * «Alergările tale din Strava» (§1172): the way to link one's own account, then the latest runs, as Strava gives them now. What
 * Strava's policy asks is said before the button — what is read, how, how it ends — and each run leads back to it by its own words.
 */
export default async function MyStrava({ reading, mayLink, link, unlink, locale, t }: { reading: Promise<StravaRuns>; mayLink: boolean; link: Press; unlink: Press } & Words) {
  const found = await reading;
  const over = found.state === "none" || found.state === "ended";
  if (over && !mayLink) return null;
  return (
    <LinkCard of="strava" t={t}>
      {found.state === "ended" && (
        <Alert severity="info" sx={{ mb: 1.5 }} data-testid="strava-ended">
          {t("strava.ended")}
        </Alert>
      )}
      {over ? <Offer link={link} locale={locale} t={t} /> : <Linked found={found} unlink={unlink} locale={locale} t={t} />}
    </LinkCard>
  );
}

/** The card while Strava is asked. */
export function StravaWaiting({ t }: { t: TrainingWords }) {
  return (
    <LinkCard of="strava" t={t}>
      <Typography variant="body2" color="text.secondary">
        {t("strava.waiting")}
      </Typography>
    </LinkCard>
  );
}

function Offer({ link, locale, t }: { link: Press } & Words) {
  return (
    <>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {t("strava.offer")}
      </Typography>
      <LinkFacts facts={[t("strava.reads"), t("strava.how"), t("strava.ends")]} />
      <Box component="form" action={link}>
        <input type="hidden" name="uiLocale" value={locale} />
        <SubmitButton label={t("strava.link")} pendingLabel={t("strava.linking")} variant="outlined" size="medium">
          <LinkIcon />
        </SubmitButton>
      </Box>
      <AskUs of="strava" locale={locale} t={t} />
    </>
  );
}

function Linked({ found, unlink, locale, t }: { found: Extract<StravaRuns, { state: "runs" | "away" }>; unlink: Press } & Words) {
  return (
    <>
      {found.state === "away" ? (
        <Typography variant="body2" data-testid="strava-away">
          {t("strava.away")}
        </Typography>
      ) : found.runs.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("strava.empty")}
        </Typography>
      ) : (
        <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0 }}>
          {found.runs.map((run) => (
            <RunRow key={run.url} run={run} locale={locale} t={t} />
          ))}
        </Box>
      )}
      <MuiLink href={STRAVA_APPS_URL} target="_blank" rel="noopener noreferrer" variant="body2" sx={LINK_SX}>
        {t("strava.account")}
        <OpenInNewIcon aria-hidden="true" sx={{ fontSize: "1rem" }} />
      </MuiLink>
      <UnlinkFold of="strava" unlink={unlink} locale={locale} t={t} />
    </>
  );
}

function RunRow({ run, locale, t }: { run: StravaRun } & Words) {
  const facts = [ranWords({ metres: run.metres, seconds: run.seconds, effort: null }, locale, t), run.device].filter(Boolean).join(" · ");
  return (
    <Box component="li" sx={{ display: "flex", gap: 1, py: 0.75, "&:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } }} data-testid="strava-run">
      <DirectionsRunIcon aria-hidden="true" sx={{ ...FOLD_GLYPH_SX, mt: 0.25 }} />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
          {formatCalendarDay(run.day, { locale, position: "start" })}
          {run.name && ` · ${run.name}`}
        </Typography>
        {facts && <Typography variant="body2">{facts}</Typography>}
        {/* The words and the look its brand guidelines ask of a link to a run, the same in every language. */}
        <MuiLink href={run.url} target="_blank" rel="noopener noreferrer" variant="body2" lang="en" underline="always" sx={{ ...LINK_SX, fontWeight: 700 }}>
          View on Strava
        </MuiLink>
      </Box>
    </Box>
  );
}
