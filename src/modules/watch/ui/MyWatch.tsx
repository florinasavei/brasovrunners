import ChecklistIcon from "@mui/icons-material/Checklist";
import GavelIcon from "@mui/icons-material/Gavel";
import LinkIcon from "@mui/icons-material/Link";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { getPathname } from "@/i18n/navigation";
import { dayName } from "@/modules/training/ui/WeekNav";
import { AskUs, LINK_SX, LinkCard, LinkFacts, type Press, ToSettings, UnlinkFold, type Words } from "@/modules/member-connections/ui/LinkCard";
import CheckboxField from "@/shared/ui/CheckboxField";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { workoutSign } from "../domain/sign";
import type { WatchLink } from "../service";
import { CALENDAR_THERE, WatchTick } from "./SendToWatch";

/**
 * «Ceasul tău Garmin» (§1175) on «Antrenamente»: what its calendar has of theirs, the coming fortnight with a tick at each run (§1188), and
 * the way to where the account is linked. The runs themselves stand on their days (`WatchRunOnDay`) and in «Evidența mea». Nothing here
 * waits for the maker: the page reads only what the site keeps.
 */
export default function MyWatch({ found, mayLink, choose, today, locale, t }: { found: WatchLink; mayLink: boolean; choose: Press; today: string } & Words) {
  if (found.state === "none" && !mayLink) return null;
  return (
    <LinkCard of="watch" t={t}>
      {found.state === "linked" && <Standing found={found} choose={choose} today={today} locale={locale} t={t} />}
      {found.state === "lapsed" && <Lapsed t={t} />}
      {found.state === "none" && (
        <Typography variant="body2" sx={{ mb: 1 }}>
          {t("watch.offer")}
        </Typography>
      )}
      <ToSettings of="watch" linked={found.state === "linked" || !mayLink} locale={locale} t={t} />
    </LinkCard>
  );
}

const Lapsed = ({ t }: { t: Words["t"] }) => (
  <Alert severity="info" sx={{ mb: 1.5 }} data-testid="watch-lapsed">
    {t("watch.lapsed")}
  </Alert>
);

/** The same watch on «Setări» (§1191): linked there — what comes from it, what goes to it, how it ends, and the conditions they agree to first — and unlinked there. */
export function WatchAccount({ found, mayLink, link, unlink, locale, t }: { found: WatchLink; mayLink: boolean; link: Press; unlink: Press } & Words) {
  if (found.state === "none" && !mayLink) return null;
  return (
    <LinkCard of="watch" linked={found.state === "linked"} t={t}>
      {found.state === "lapsed" && <Lapsed t={t} />}
      {found.state === "linked"
        ? [found.grants.workouts ? "watch.sends" as const : "watch.noWorkouts" as const, found.grants.runs ? "watch.receives" as const : "watch.noRuns" as const].map((line) => (
            <Typography variant="body2" key={line}>
              {t(line)}
            </Typography>
          ))
        : mayLink && <Offer link={link} locale={locale} t={t} />}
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
function Standing({ found, choose, today, locale, t }: { found: Extract<WatchLink, { state: "linked" }>; choose: Press; today: string } & Words) {
  const { grants } = found;
  const [ahead, onTheWay] = [found.there.length, found.onTheWay.length];
  const off = new Set(found.off);
  const lines = grants.workouts
    ? [
        ...(ahead > 0 ? [t("watch.ahead", { count: ahead }), t("watch.sync", { sign: workoutSign(today) })] : []),
        ...(onTheWay > 0 ? [t("watch.onTheWay", { count: onTheWay })] : []),
        ...(ahead + onTheWay === 0 ? [t(found.ahead.length > 0 ? "watch.allOff" : "watch.nothing")] : []),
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
      {grants.workouts && found.ahead.length > 0 && (
        <Box component="details" sx={DISCLOSURE_SX} data-testid="watch-choose">
          <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
            <ChecklistIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("watch.choose")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("watch.chooseHelp")}
          </Typography>
          <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0 }}>
            {found.ahead.map(({ source, day, title }) => (
              <li key={source}>
                <WatchTick source={source} goes={!off.has(source)} choose={choose} locale={locale} t={t}>
                  {`${dayName(day, locale)}: ${title}`}
                </WatchTick>
              </li>
            ))}
          </Box>
        </Box>
      )}
    </Box>
  );
}
