import MuiLink from "@mui/material/Link";

/** A link to a run on Strava: the words and the look its brand guidelines ask, the same in every language. `of` names the run where a page has several. */
export default function ViewOnStrava({ href, of }: { href: string; of?: string }) {
  return (
    <MuiLink href={href} target="_blank" rel="noopener noreferrer nofollow" variant="body2" lang="en" underline="always" {...(of ? { "aria-label": `View on Strava: ${of}` } : {})} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minHeight: 44, fontWeight: 700 }}>
      View on Strava
    </MuiLink>
  );
}
