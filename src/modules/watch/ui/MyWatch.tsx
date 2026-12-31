import GavelIcon from "@mui/icons-material/Gavel";
import LinkIcon from "@mui/icons-material/Link";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { getPathname } from "@/i18n/navigation";
import { AskUs, LINK_SX, LinkCard, LinkFacts, type Press, UnlinkFold, type Words } from "@/modules/member-connections/ui/LinkCard";
import CheckboxField from "@/shared/ui/CheckboxField";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import type { WatchLink } from "../service";

/** The person's own calendar on the maker's site; it asks them to sign in there if they are not. */
const CALENDAR_THERE = "https://connect.garmin.com/app/calendar";

/**
 * «Ceasul tău Garmin» (§1175): the way to link one's own watch — what comes from it, what goes to it, how it ends, and the conditions
 * they agree to first — then what its calendar has of theirs. The runs themselves stand on their days (`WatchRunOnDay`) and in «Evidența
 * mea». Nothing here waits for the maker: the page reads only what the site keeps.
 */
export default function MyWatch({ found, mayLink, link, unlink, locale, t }: { found: WatchLink; mayLink: boolean; link: Press; unlink: Press } & Words) {
  if (found.state === "none" && !mayLink) return null;
  return (
    <LinkCard of="watch" t={t}>
      {found.state === "linked" ? (
        <Standing found={found} t={t} />
      ) : (
        <>
          {found.state === "lapsed" && (
            <Alert severity="info" sx={{ mb: 1.5 }} data-testid="watch-lapsed">
              {t("watch.lapsed")}
            </Alert>
          )}
          {mayLink && <Offer link={link} locale={locale} t={t} />}
        </>
      )}
      {found.state === "none" ? <AskUs of="watch" locale={locale} t={t} /> : <UnlinkFold of="watch" unlink={unlink} locale={locale} t={t} />}
    </LinkCard>
  );
}

function Offer({ link, locale, t }: { link: Press } & Words) {
  return (
    <>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {t("watch.offer")}
      </Typography>
      <LinkFacts facts={[t("watch.takes"), t("watch.gives"), t("watch.ends")]} />
      <Box component="form" action={link} sx={{ display: "grid", gap: 1 }}>
        <input type="hidden" name="uiLocale" value={locale} />
        <Box component="details" sx={DISCLOSURE_SX} data-testid="watch-terms">
          <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
            <GavelIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("watch.terms")}
          </Typography>
          <LinkFacts facts={(["term1", "term2", "term3", "term4", "term5"] as const).map((term) => t(`watch.${term}`))} />
        </Box>
        <Typography variant="body2">{t.rich("watch.privacy", { link: (words) => <MuiLink href={getPathname({ locale, href: "/legal/privacy" })}>{words}</MuiLink> })}</Typography>
        <CheckboxField name="agree" required requiredMessage={t("outcome.watchTerms")}>
          {t("watch.agree")}
        </CheckboxField>
        <Box>
          <SubmitButton label={t("watch.link")} pendingLabel={t("watch.linking")} variant="outlined" size="medium">
            <LinkIcon />
          </SubmitButton>
        </Box>
      </Box>
    </>
  );
}

/** What the watch's calendar has of theirs, and which of the two boxes they left unticked on the maker's page. */
function Standing({ found, t }: { found: Extract<WatchLink, { state: "linked" }>; t: Words["t"] }) {
  const { grants, ahead, onTheWay } = found;
  const lines = grants.workouts
    ? [
        ...(ahead > 0 ? [t("watch.ahead", { count: ahead }), t("watch.sync", { short: CLUB_SHORT_NAME })] : []),
        ...(onTheWay > 0 ? [t("watch.onTheWay", { count: onTheWay })] : []),
        ...(ahead + onTheWay === 0 ? [t("watch.nothing")] : []),
      ]
    : [t("watch.noWorkouts")];
  return (
    <Box sx={{ display: "grid", gap: 0.5 }} data-testid="watch-standing">
      {[...lines, ...(grants.runs ? [] : [t("watch.noRuns")])].map((line) => (
        <Typography variant="body2" key={line}>
          {line}
        </Typography>
      ))}
      {grants.workouts && ahead > 0 && (
        <MuiLink href={CALENDAR_THERE} target="_blank" rel="noopener noreferrer" variant="body2" data-testid="watch-calendar" sx={LINK_SX}>
          {t("watch.calendar")}
          <OpenInNewIcon aria-hidden="true" sx={{ fontSize: "1rem" }} />
        </MuiLink>
      )}
    </Box>
  );
}
