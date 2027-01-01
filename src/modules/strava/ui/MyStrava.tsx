import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import GroupIcon from "@mui/icons-material/Group";
import LinkIcon from "@mui/icons-material/Link";
import LockIcon from "@mui/icons-material/Lock";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PublicIcon from "@mui/icons-material/Public";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { formatCalendarDay } from "@/i18n/dates";
import { STRAVA_APPS_URL, type StravaRun } from "@/infrastructure/strava/strava-client";
import { AskUs, LINK_SX, LinkCard, LinkFacts, type Press, ToSettings, UnlinkFold, type Words } from "@/modules/member-connections/ui/LinkCard";
import { sameRuns } from "@/modules/member-workouts/domain/pairs";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { SeeActivity } from "@/modules/watch/ui/WatchRunOnDay";
import { FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import type { StravaRuns } from "../service";
import ViewOnStrava from "./ViewOnStrava";

/** How many of what Strava gives stand on the card; a workout finds its own among all (`StravaOnDay`, §1178). */
const RUNS_SHOWN = 5;

/**
 * «Alergările tale din Strava» (§1172) on «Antrenamente»: the latest runs, as Strava gives them now, and the way to where the account is
 * linked. Each run leads back to Strava by its own words, and to the maker of the `watch` that sent the same one (§1189).
 */
export default async function MyStrava({ reading, watch, mayLink, locale, t }: { reading: Promise<StravaRuns>; watch: readonly WatchRunRow[]; mayLink: boolean } & Words) {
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
      {over ? (
        <Typography variant="body2" sx={{ mb: 1 }}>
          {t("strava.offer")}
        </Typography>
      ) : (
        <Linked found={found} watch={watch} locale={locale} t={t} />
      )}
      <ToSettings of="strava" linked={!over} locale={locale} t={t} />
    </LinkCard>
  );
}

/**
 * The same account on «Setări» (§1191): linked there and unlinked there. What Strava's policy asks is said before the button — what is read,
 * how, how it ends. Strava itself is asked nothing: whether the account is linked is the site's own word.
 */
export function StravaAccount({ linked, mayLink, link, unlink, locale, t }: { linked: boolean; mayLink: boolean; link: Press; unlink: Press } & Words) {
  if (!linked && !mayLink) return null;
  return (
    <LinkCard of="strava" linked={linked} t={t}>
      {linked ? (
        <>
          <Typography variant="body2">{t("strava.standing")}</Typography>
          <MuiLink href={STRAVA_APPS_URL} target="_blank" rel="noopener noreferrer" variant="body2" sx={LINK_SX}>
            {t("strava.account")}
            <OpenInNewIcon aria-hidden="true" sx={{ fontSize: "1rem" }} />
          </MuiLink>
          <UnlinkFold of="strava" unlink={unlink} locale={locale} t={t} />
        </>
      ) : (
        <Offer link={link} locale={locale} t={t} />
      )}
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

function Linked({ found, watch, locale, t }: { found: Extract<StravaRuns, { state: "runs" | "away" }>; watch: readonly WatchRunRow[] } & Words) {
  const same = found.state === "away" ? null : sameRuns(
    found.runs.map(({ url, day, metres }) => ({ id: url, day, metres })),
    watch,
  );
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
        <>
          <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0 }}>
            {found.runs.slice(0, RUNS_SHOWN).map((run) => (
              <RunRow key={run.url} run={run} there={watch.find(({ id }) => id === same?.get(run.url))} locale={locale} t={t} />
            ))}
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
            {t("strava.hidden")}
          </Typography>
        </>
      )}
    </>
  );
}

/** Who sees a run on Strava (§1189; the owner: «și aici trebuie să văd dacă sunt private sau nu»); the word is always there, the glyph beside it. */
const SEEN_GLYPH = { everyone: PublicIcon, followers_only: GroupIcon, only_me: LockIcon } as const;

function RunRow({ run, there, locale, t }: { run: StravaRun; there: WatchRunRow | undefined } & Words) {
  const facts = [ranWords(run, locale), run.device].filter(Boolean).join(" · ");
  const SeenGlyph = run.seenBy && SEEN_GLYPH[run.seenBy];
  return (
    <Box component="li" sx={{ display: "flex", gap: 1, py: 0.75, "&:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } }} data-testid="strava-run">
      <DirectionsRunIcon aria-hidden="true" sx={{ ...FOLD_GLYPH_SX, mt: 0.25 }} />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
          {formatCalendarDay(run.day, { locale, position: "start" })}
          {run.name && ` · ${run.name}`}
        </Typography>
        {facts && <Typography variant="body2">{facts}</Typography>}
        {run.seenBy && SeenGlyph && (
          <Typography variant="body2" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 0.5 }} data-testid="strava-seen">
            <SeenGlyph aria-hidden="true" sx={{ fontSize: "1rem" }} />
            {t(`strava.seen.${run.seenBy}`)}
          </Typography>
        )}
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2.5 }}>
          <ViewOnStrava href={run.url} of={run.name || undefined} />
          {there && <SeeActivity run={there} of={run.name} t={t} />}
        </Box>
      </Box>
    </Box>
  );
}
