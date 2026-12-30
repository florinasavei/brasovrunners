import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import LinkIcon from "@mui/icons-material/Link";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { getPathname } from "@/i18n/navigation";
import { formatCalendarDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { STRAVA_APPS_URL, type StravaRun } from "@/infrastructure/strava/strava-client";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import type { StravaRuns } from "../service";

type Press = (form: FormData) => Promise<void>;
type Words = { locale: Locale; t: TrainingWords };

const LINK_SX = { display: "inline-flex", alignItems: "center", gap: 0.5, minHeight: 44 } as const;

/**
 * «Alergările tale din Strava» (§1172): the way to link one's own account, then the latest runs, as Strava gives them now. What
 * Strava's policy asks is said before the button — what is read, how, how it ends — and each run leads back to it by its own words.
 */
export default async function MyStrava({ reading, mayLink, link, unlink, locale, t }: { reading: Promise<StravaRuns>; mayLink: boolean; link: Press; unlink: Press } & Words) {
  const found = await reading;
  const over = found.state === "none" || found.state === "ended";
  if (over && !mayLink) return null;
  return (
    <Frame t={t}>
      {found.state === "ended" && (
        <Alert severity="info" sx={{ mb: 1.5 }} data-testid="strava-ended">
          {t("strava.ended")}
        </Alert>
      )}
      {over ? <Offer link={link} locale={locale} t={t} /> : <Linked found={found} unlink={unlink} locale={locale} t={t} />}
    </Frame>
  );
}

/** The card while Strava is asked. */
export function StravaWaiting({ t }: { t: TrainingWords }) {
  return (
    <Frame t={t}>
      <Typography variant="body2" color="text.secondary">
        {t("strava.waiting")}
      </Typography>
    </Frame>
  );
}

function Frame({ t, children }: { t: TrainingWords; children: ReactNode }) {
  return (
    <Card component="section" aria-labelledby="my-strava" variant="outlined" sx={{ p: 2 }} data-testid="my-strava">
      <Typography id="my-strava" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>
        {t("strava.title")}
      </Typography>
      {children}
    </Card>
  );
}

function Offer({ link, locale, t }: { link: Press } & Words) {
  return (
    <>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {t("strava.offer")}
      </Typography>
      <Box component="ul" sx={{ m: 0, mb: 1, pl: 2.5 }}>
        {(["reads", "how", "ends"] as const).map((line) => (
          <Typography component="li" variant="body2" key={line}>
            {t(`strava.${line}`)}
          </Typography>
        ))}
      </Box>
      <Box component="form" action={link}>
        <input type="hidden" name="uiLocale" value={locale} />
        <SubmitButton label={t("strava.link")} pendingLabel={t("strava.linking")} variant="outlined" size="medium">
          <LinkIcon />
        </SubmitButton>
      </Box>
      <Ask locale={locale} t={t} />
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
      <Box component="details" sx={DISCLOSURE_SX} data-testid="strava-unlink">
        <Typography component="summary" variant="body2">
          <LinkOffIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
          {t("strava.unlink")}
        </Typography>
        <Box component="form" action={unlink} sx={{ display: "grid", gap: 1 }}>
          <input type="hidden" name="uiLocale" value={locale} />
          <Typography variant="body2">{t("strava.unlinkBody")}</Typography>
          <Box>
            <SubmitButton label={t("strava.unlinkYes")} pendingLabel={t("strava.unlinking")} variant="outlined" color="error" size="medium">
              <LinkOffIcon />
            </SubmitButton>
          </Box>
        </Box>
        <Ask locale={locale} t={t} />
      </Box>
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

/** Where to write about it: Strava asks for a contact that is easy to find. */
function Ask({ locale, t }: Words) {
  return (
    <MuiLink href={getPathname({ locale, href: "/contact" })} variant="body2" sx={LINK_SX}>
      {t("strava.ask")}
    </MuiLink>
  );
}
