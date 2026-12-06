import MailOutlinedIcon from "@mui/icons-material/MailOutlined";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { getPathname, Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { standingRuns } from "@/modules/events/domain/standing-runs";
import type { PublicEvent } from "@/modules/events/repository";
import { recurrenceSentence } from "@/modules/events/ui/series-sentence";
import type { ClubSocialLink } from "@/shared/ui/club-socials";
import SocialIcon from "@/shared/ui/SocialIcon";
import { INLINE_TAP_TARGET } from "@/shared/ui/tap-target";
import { DENSITY } from "@/theme/density";

/** A section's title on «Despre noi», the page's own and the club's sections' alike. */
export const ABOUT_HEADING_SX = { fontSize: { xs: "1.375rem", sm: "1.625rem" }, fontWeight: 700, mb: 1.5 } as const;

/** The gap over every section of «Despre noi» but its first. */
export const ABOUT_SECTION_GAP_SX = { mt: { xs: DENSITY.sectionGapLg, sm: 4 } } as const;

/**
 * A way to reach the club, as a pill: its mark and its name, 44 pixels tall (BR-REQ-041-01 criterion 6). A plain link, drawn on
 * the server like the start list's marks (`StartListSocials`): no MUI button (§694) and no element handed across as a prop (§370).
 */
const PILL_SX = {
  display: "inline-flex",
  alignItems: "center",
  gap: 1,
  minHeight: 44,
  px: 2,
  border: 1,
  borderColor: "divider",
  borderRadius: 999,
  bgcolor: "background.paper",
  color: "text.primary",
  typography: "body1",
  fontWeight: 500,
  textDecoration: "none",
  "&:hover": { bgcolor: "action.hover" },
} as const;

/**
 * What a visitor of «Despre noi» can use at once, over the club's story (§1078; the owner, 2026-12-06: «vrem să arate și
 * informații utile», choosing «Când și unde alergăm» and «Contact și rețele», at the top, before the history). Read from the
 * site, never written twice: the standing group runs from the calendar's own upcoming dates (`standingRuns`) — each its title,
 * linked to its next date, how it recurs as the listing's card says it («În fiecare miercuri, la 19:00», `recurrenceSentence`)
 * and its usual place — and the club's profiles from the environment (`clubSocialLinks`), the footer's, with the contact form
 * after them. No runs, no first section; the second always has the contact form. Not a section the club edits or orders.
 */
export default async function AboutUseful({
  locale,
  upcoming,
  socials,
}: {
  locale: Locale;
  /** The listing's upcoming dates (`cachedUpcomingEvents`); empty while the database is away. */
  upcoming: readonly PublicEvent[];
  socials: readonly ClubSocialLink[];
}) {
  const t = await getTranslations("About");
  const runs = standingRuns(upcoming);
  const sentences = await Promise.all(runs.map((run) => recurrenceSentence(run.members, run.next.timezone, locale)));

  return (
    <>
      {runs.length > 0 && (
        <Box component="section" aria-labelledby="about-runs" data-testid="about-runs">
          <Typography variant="h2" id="about-runs" sx={ABOUT_HEADING_SX}>
            {t("runsTitle")}
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5, "& li + li": { mt: 1.5 } }}>
            {runs.map((run, index) => (
              <li key={run.next.id} data-testid="about-run">
                <Typography variant="body1" sx={{ fontWeight: 600 }}>
                  <Link href={{ pathname: "/events/[slug]", params: { slug: run.next.slug } }} style={INLINE_TAP_TARGET}>
                    {run.next.title}
                  </Link>
                </Typography>
                <Typography variant="body1">{run.place?.locationName ? `${sentences[index]} · ${run.place.locationName}` : sentences[index]}</Typography>
              </li>
            ))}
          </Box>
          <Typography variant="body1" sx={{ mt: 1.5 }}>
            <Link href="/events" style={INLINE_TAP_TARGET}>
              {t("runsAll")}
            </Link>
          </Typography>
        </Box>
      )}
      <Box component="section" aria-labelledby="about-contact" data-testid="about-contact" sx={runs.length > 0 ? ABOUT_SECTION_GAP_SX : undefined}>
        <Typography variant="h2" id="about-contact" sx={ABOUT_HEADING_SX}>
          {t("contactTitle")}
        </Typography>
        <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }}>
          {/* Off-site, so each opens in a new tab with its own `rel`, as the footer's marks do; the name is on the link. */}
          {socials.map((entry) => (
            <Box key={entry.href} component="a" href={entry.href} target="_blank" rel="noopener noreferrer" sx={PILL_SX} data-network={entry.network}>
              <SocialIcon network={entry.network} size={20} />
              {entry.label}
            </Box>
          ))}
          {/* The contact form is rendered per request (§549): a plain link, never prefetched from this static page. */}
          <Box component="a" href={getPathname({ locale, href: "/contact" })} sx={PILL_SX} data-testid="about-contact-form">
            <MailOutlinedIcon sx={{ fontSize: 20, color: "primary.main" }} />
            {t("contactForm")}
          </Box>
        </Stack>
      </Box>
    </>
  );
}
