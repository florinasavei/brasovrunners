import LinkIcon from "@mui/icons-material/Link";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import SettingsIcon from "@mui/icons-material/Settings";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import KindMark from "@/modules/training/ui/KindMark";
import type { TrainingWords } from "@/modules/training/workout-words";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { softCard } from "@/theme/surfaces";

/**
 * The pieces every linked account's card is made of (§1172, §1175): «Activitățile tale din Strava» and «Ceasul tău Garmin». What an account
 * brings stands on «Antrenamente»; it is linked and unlinked on «Setări» alone (§1191), its conditions beside the press.
 */
export type Press = (form: FormData) => Promise<void>;
export type Words = { locale: Locale; t: TrainingWords };
export type Linked = "strava" | "watch";

export const LINK_SX = { display: "inline-flex", alignItems: "center", gap: 0.5, minHeight: 44 } as const;

export function LinkCard({ of, linked = false, t, children }: { of: Linked; linked?: boolean; t: TrainingWords; children: ReactNode }) {
  return (
    <Card component="section" aria-labelledby={`my-${of}`} variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 } }} data-testid={`my-${of}`}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 1.5 }}>
        <KindMark kind={of === "watch" ? "watch" : "easy"} />
        <Typography id={`my-${of}`} variant="h2" sx={{ fontSize: "1.125rem", fontWeight: 700, flexGrow: 1, scrollMarginTop: 72 }}>
          {t(`${of}.title`)}
        </Typography>
        {linked && <GlyphChip glyph="done" color="success" label={t("links.linked")} testId={`${of}-linked`} />}
      </Box>
      {children}
    </Card>
  );
}

/** On «Antrenamente», the way to the account's own card on «Setări»: where it is linked, or where the link is ended. */
export function ToSettings({ of, linked, locale, t }: { of: Linked; linked: boolean } & Words) {
  const Glyph = linked ? SettingsIcon : LinkIcon;
  return (
    <MuiLink href={`${getPathname({ locale, href: "/members-area/settings" })}#my-${of}`} variant="body2" sx={{ ...LINK_SX, fontWeight: 600 }} data-testid={`${of}-settings`}>
      <Glyph aria-hidden="true" sx={{ fontSize: 18 }} />
      {t(linked ? "links.settings" : `${of}.link`)}
    </MuiLink>
  );
}

/** What is said before somebody links an account: a line each. */
export function LinkFacts({ facts }: { facts: readonly string[] }) {
  return (
    <Box component="ul" sx={{ m: 0, mb: 1, pl: 2.5 }}>
      {facts.map((fact) => (
        <Typography component="li" variant="body2" key={fact}>
          {fact}
        </Typography>
      ))}
    </Box>
  );
}

/** The end of the link, in a fold: what it does is said beside the button that does it. */
export function UnlinkFold({ of, unlink, locale, t }: { of: Linked; unlink: Press } & Words) {
  return (
    <Box component="details" sx={DISCLOSURE_SX} data-testid={`${of}-unlink`}>
      <Typography component="summary" variant="body2">
        <LinkOffIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        {t(`${of}.unlink`)}
      </Typography>
      <Box component="form" action={unlink} sx={{ display: "grid", gap: 1 }}>
        <input type="hidden" name="uiLocale" value={locale} />
        <Typography variant="body2">{t(`${of}.unlinkBody`)}</Typography>
        <Box>
          <SubmitButton label={t(`${of}.unlinkYes`)} pendingLabel={t(`${of}.unlinking`)} variant="outlined" color="error" size="medium">
            <LinkOffIcon />
          </SubmitButton>
        </Box>
      </Box>
      <AskUs of={of} locale={locale} t={t} />
    </Box>
  );
}

/** Where to write about it, on every linked account's card. */
export function AskUs({ of, locale, t }: { of: Linked } & Words) {
  return (
    <MuiLink href={getPathname({ locale, href: "/contact" })} variant="body2" sx={LINK_SX}>
      {t(`${of}.ask`)}
    </MuiLink>
  );
}
